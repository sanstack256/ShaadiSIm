export interface AppEnvironment {
  readonly apiBaseUrl: string | null;
  readonly isApiConfigured: boolean;
  readonly mode: string;
  readonly isDev: boolean;
  readonly isProd: boolean;
}

export interface RawEnvInput {
  readonly VITE_API_BASE_URL?: string;
  readonly MODE?: string;
  readonly DEV?: boolean;
  readonly PROD?: boolean;
}

function normalizeBaseUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Invalid VITE_API_BASE_URL "${trimmed}". Expected an absolute http:// or https:// URL.`,
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Invalid VITE_API_BASE_URL protocol "${parsed.protocol}". Expected http: or https:.`,
    );
  }

  return trimmed.replace(/\/+$/, '');
}

export function resolveAppEnvironment(input: RawEnvInput): AppEnvironment {
  const apiBaseUrl = normalizeBaseUrl(input.VITE_API_BASE_URL);
  const mode = input.MODE ?? 'development';

  return {
    apiBaseUrl,
    isApiConfigured: apiBaseUrl !== null,
    mode,
    isDev: Boolean(input.DEV),
    isProd: Boolean(input.PROD),
  };
}

export const appEnv: AppEnvironment = resolveAppEnvironment({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  MODE: import.meta.env.MODE,
  DEV: import.meta.env.DEV,
  PROD: import.meta.env.PROD,
});
