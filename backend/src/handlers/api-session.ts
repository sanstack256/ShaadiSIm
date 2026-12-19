import { SSMClient } from '@aws-sdk/client-ssm';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import {
  generatePlannerId,
  loadSigningKeys,
  signSessionToken,
} from '../lib/auth';
import { errorResponse, jsonResponse } from '../lib/http';

export interface ApiSessionDependencies {
  readonly getSigningKey: () => Promise<string>;
  readonly nowSec?: () => number;
}

export function createApiSessionHandler(deps: ApiSessionDependencies) {
  return async (
    event: APIGatewayProxyEventV2,
  ): Promise<APIGatewayProxyStructuredResultV2> => {
    // Reject any attempt to supply a client-chosen plannerId or ownerId
    if (event.body) {
      try {
        const parsed = JSON.parse(
          event.isBase64Encoded
            ? Buffer.from(event.body, 'base64').toString('utf8')
            : event.body,
        ) as Record<string, unknown>;
        if (parsed && ('plannerId' in parsed || 'ownerId' in parsed)) {
          return errorResponse(
            400,
            'CLIENT_IDENTITY_FORBIDDEN',
            'Session identities are generated server-side and cannot be supplied by the client.',
          );
        }
      } catch {
        return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON or empty.');
      }
    }

    try {
      const signingKey = await deps.getSigningKey();
      const plannerId = generatePlannerId();
      const signed = signSessionToken(
        plannerId,
        signingKey,
        deps.nowSec ? deps.nowSec() : undefined,
      );

      return jsonResponse(201, {
        token: signed.token,
        expiresAt: signed.expiresAt,
        expiresInSeconds: signed.expiresInSeconds,
      });
    } catch (error) {
      console.error('Failed to issue planner session token:', error);
      return errorResponse(
        500,
        'SESSION_ISSUE_FAILED',
        'Unable to issue a planner session token.',
      );
    }
  };
}

let defaultSsmClient: SSMClient | null = null;

export const handler = createApiSessionHandler({
  getSigningKey: async () => {
    const paramName = process.env.SESSION_SIGNING_KEY_PARAM;
    if (!paramName) {
      throw new Error('SESSION_SIGNING_KEY_PARAM environment variable is not set.');
    }
    defaultSsmClient ??= new SSMClient({});
    const keys = await loadSigningKeys(defaultSsmClient, paramName);
    const primary = keys[0];
    if (!primary) {
      throw new Error('Primary signing key not available.');
    }
    return primary;
  },
});
