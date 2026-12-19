import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyEventV2WithLambdaAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';

export interface AuthorizerLambdaContext {
  readonly plannerId: string;
  readonly jti: string;
}

export type AuthorizedHttpEvent =
  APIGatewayProxyEventV2WithLambdaAuthorizer<AuthorizerLambdaContext>;

export function jsonResponse(
  statusCode: number,
  payload: unknown,
  extraHeaders?: Readonly<Record<string, string>>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

export function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
  extraHeaders?: Readonly<Record<string, string>>,
): APIGatewayProxyStructuredResultV2 {
  return jsonResponse(
    statusCode,
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    extraHeaders,
  );
}

export function getHeaderInsensitive(
  headers: Readonly<Record<string, string | undefined>> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

/**
 * Extracts server-verified plannerId strictly from the HTTP API Lambda Authorizer context.
 * Never reads ownerId/plannerId from client-controlled headers, query params, or request body.
 */
export function getAuthorizedPlannerId(event: AuthorizedHttpEvent): string | null {
  const plannerId = event.requestContext.authorizer?.lambda?.plannerId;
  if (typeof plannerId !== 'string' || !/^pln_[a-f0-9]{32}$/.test(plannerId)) {
    return null;
  }
  return plannerId;
}

export function parseJsonBody<T>(
  event: Pick<APIGatewayProxyEventV2, 'body' | 'isBase64Encoded'>,
): { ok: true; data: T } | { ok: false; error: string } {
  if (!event.body) {
    return { ok: false, error: 'Request body is required.' };
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;

  if (Buffer.byteLength(raw, 'utf8') > 350 * 1024) {
    return { ok: false, error: 'Request payload exceeds 350 KiB limit.' };
  }

  try {
    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return { ok: false, error: 'Request body must be valid JSON.' };
  }
}
