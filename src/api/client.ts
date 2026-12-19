import { appEnv, type AppEnvironment } from '../config/env';

export type ApiErrorCode =
  | 'API_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;

  constructor(code: ApiErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

export interface ApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
}

export interface ApiClient {
  readonly baseUrl: string | null;
  readonly isConfigured: boolean;
  request<TResponse>(
    path: string,
    options?: ApiRequestOptions,
  ): Promise<TResponse>;
}

/**
 * Clean HTTP boundary for future AWS API Gateway + Lambda integration.
 * No endpoints are hardcoded and no responses are faked in Stage 1.
 */
export function createApiClient(
  env: Pick<AppEnvironment, 'apiBaseUrl' | 'isApiConfigured'> = appEnv,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): ApiClient {
  return {
    baseUrl: env.apiBaseUrl,
    isConfigured: env.isApiConfigured,
    async request<TResponse>(
      path: string,
      options: ApiRequestOptions = {},
    ): Promise<TResponse> {
      if (!env.apiBaseUrl) {
        throw new ApiClientError(
          'API_NOT_CONFIGURED',
          'Backend API is not configured yet. Supply VITE_API_BASE_URL once AWS API Gateway is deployed.',
        );
      }

      const normalizedPath = path.startsWith('/') ? path : `/${path}`;
      const url = `${env.apiBaseUrl}${normalizedPath}`;
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...options.headers,
      };

      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: options.method ?? 'GET',
          headers,
          body:
            options.body !== undefined
              ? JSON.stringify(options.body)
              : undefined,
          signal: options.signal,
        });
      } catch (error) {
        throw new ApiClientError(
          'NETWORK_ERROR',
          error instanceof Error
            ? `Network request failed: ${error.message}`
            : 'Network request failed.',
        );
      }

      if (!response.ok) {
        throw new ApiClientError(
          'HTTP_ERROR',
          `API request to ${normalizedPath} failed with status ${response.status}.`,
          response.status,
        );
      }

      try {
        return (await response.json()) as TResponse;
      } catch {
        throw new ApiClientError(
          'INVALID_RESPONSE',
          `API response from ${normalizedPath} was not valid JSON.`,
          response.status,
        );
      }
    },
  };
}

export const apiClient: ApiClient = createApiClient();
