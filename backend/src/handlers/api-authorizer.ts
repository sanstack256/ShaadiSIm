import { SSMClient } from '@aws-sdk/client-ssm';
import type {
  APIGatewayRequestAuthorizerEventV2,
  APIGatewaySimpleAuthorizerWithContextResult,
} from 'aws-lambda';
import { loadSigningKeys, verifySessionToken } from '../lib/auth';
import { getHeaderInsensitive, type AuthorizerLambdaContext } from '../lib/http';

export interface ApiAuthorizerDependencies {
  readonly getSigningKeys: () => Promise<readonly string[]>;
  readonly nowSec?: () => number;
}

export function createApiAuthorizerHandler(deps: ApiAuthorizerDependencies) {
  return async (
    event: APIGatewayRequestAuthorizerEventV2,
  ): Promise<APIGatewaySimpleAuthorizerWithContextResult<AuthorizerLambdaContext>> => {
    const authHeader = getHeaderInsensitive(event.headers, 'authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return {
        isAuthorized: false,
        context: { plannerId: '', jti: '' },
      };
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return {
        isAuthorized: false,
        context: { plannerId: '', jti: '' },
      };
    }

    try {
      const keys = await deps.getSigningKeys();
      const verified = verifySessionToken(
        token,
        keys,
        deps.nowSec ? deps.nowSec() : undefined,
      );

      if (!verified.valid || !verified.claims) {
        return {
          isAuthorized: false,
          context: { plannerId: '', jti: '' },
        };
      }

      return {
        isAuthorized: true,
        context: {
          plannerId: verified.claims.sub,
          jti: verified.claims.jti,
        },
      };
    } catch (error) {
      console.error('Authorizer failed to verify session token:', error);
      return {
        isAuthorized: false,
        context: { plannerId: '', jti: '' },
      };
    }
  };
}

let defaultSsmClient: SSMClient | null = null;

export const handler = createApiAuthorizerHandler({
  getSigningKeys: async () => {
    const primaryParam = process.env.SESSION_SIGNING_KEY_PARAM;
    if (!primaryParam) {
      throw new Error('SESSION_SIGNING_KEY_PARAM environment variable is not set.');
    }
    const previousParam = process.env.SESSION_SIGNING_KEY_PREVIOUS_PARAM;
    defaultSsmClient ??= new SSMClient({});
    return loadSigningKeys(defaultSsmClient, primaryParam, previousParam);
  },
});
