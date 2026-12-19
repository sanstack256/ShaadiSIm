import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, createApiClient } from '../api/client';
import { resolveAppEnvironment } from '../config/env';

describe('Environment configuration and API client boundary', () => {
  it('handles unset VITE_API_BASE_URL cleanly without hardcoding a fake endpoint', () => {
    const env = resolveAppEnvironment({
      VITE_API_BASE_URL: '',
      MODE: 'production',
      PROD: true,
      DEV: false,
    });

    expect(env.apiBaseUrl).toBeNull();
    expect(env.isApiConfigured).toBe(false);
    expect(env.isProd).toBe(true);
  });

  it('normalizes valid VITE_API_BASE_URL by trimming trailing slashes', () => {
    const env = resolveAppEnvironment({
      VITE_API_BASE_URL: 'https://abc123.execute-api.ap-south-1.amazonaws.com/prod///',
      MODE: 'production',
      PROD: true,
      DEV: false,
    });

    expect(env.apiBaseUrl).toBe(
      'https://abc123.execute-api.ap-south-1.amazonaws.com/prod',
    );
    expect(env.isApiConfigured).toBe(true);
  });

  it('rejects malformed or unsupported API URLs', () => {
    expect(() =>
      resolveAppEnvironment({ VITE_API_BASE_URL: 'not-a-valid-url' }),
    ).toThrow(/Invalid VITE_API_BASE_URL/i);

    expect(() =>
      resolveAppEnvironment({ VITE_API_BASE_URL: 'ftp://example.com/api' }),
    ).toThrow(/protocol/i);
  });

  it('throws API_NOT_CONFIGURED rather than fabricating backend responses when unconfigured', async () => {
    const client = createApiClient({ apiBaseUrl: null, isApiConfigured: false });

    await expect(client.request('/plans')).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'API_NOT_CONFIGURED',
    });
  });

  it('forwards JSON requests cleanly when VITE_API_BASE_URL is configured', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok' }),
    });

    const client = createApiClient(
      {
        apiBaseUrl: 'https://api.example.com',
        isApiConfigured: true,
      },
      mockFetch as unknown as typeof fetch,
    );

    const result = await client.request<{ status: string }>('/health');
    expect(result).toEqual({ status: 'ok' });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.example.com/health',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('surfaces HTTP failures as typed ApiClientError instances', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({}),
    });

    const client = createApiClient(
      {
        apiBaseUrl: 'https://api.example.com',
        isApiConfigured: true,
      },
      mockFetch as unknown as typeof fetch,
    );

    await expect(client.request('/solve')).rejects.toBeInstanceOf(ApiClientError);
    await expect(client.request('/solve')).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      status: 503,
    });
  });
});
