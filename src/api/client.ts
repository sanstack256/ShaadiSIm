import { appEnv, type AppEnvironment } from '../config/env';
import type {
  Guest,
  HallZone,
  LateRsvpCommitMode,
  PersistedPlanRecord,
  RepairStrategyAuditEntry,
  RepairStrategyKind,
  SeatingTable,
  WeddingRecord,
  WorkflowExecutionRecord,
} from '../domain/types';

export type ApiErrorCode =
  | 'API_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;
  readonly serverCode?: string;

  constructor(
    code: ApiErrorCode,
    message: string,
    status?: number,
    serverCode?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.serverCode = serverCode;
  }
}

export interface ApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
  readonly auth?: boolean;
}

export interface SessionTokenResponse {
  readonly token: string;
  readonly expiresAt: string;
  readonly expiresInSeconds: number;
}

export interface SaveWeddingInput {
  readonly name: string;
  readonly expectedRevision: number;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly guests: readonly Guest[];
}

export interface SaveWeddingResponse {
  readonly weddingId: string;
  readonly weddingRevision: number;
  readonly activePlanVersion: number;
  readonly guestCount: number;
  readonly tableCount: number;
  readonly updatedAt: string;
}

export interface WorkflowStartResponse {
  readonly executionId: string;
  readonly executionArn?: string;
  readonly workflowType: 'AUTO_SEAT' | 'LATE_RSVP';
  readonly status:
    | 'RUNNING'
    | 'AWAITING_SELECTION'
    | 'SUCCEEDED'
    | 'FAILED'
    | 'CONFLICT';
  readonly resultPlanVersion?: number;
  readonly idempotentReplay?: boolean;
}

export interface ExecutionStatusResponse extends WorkflowExecutionRecord {
  readonly plan?: PersistedPlanRecord['plan'];
  readonly evaluation?: PersistedPlanRecord['evaluation'];
  readonly diff?: PersistedPlanRecord['diff'];
  readonly existingMovedCount?: number;
  readonly options?: PersistedPlanRecord['options'];
  readonly strategyAudit?: readonly RepairStrategyAuditEntry[];
}

export interface CommitRepairResponse {
  readonly committed: boolean;
  readonly executionId: string;
  readonly optionId: string;
  readonly strategy?: RepairStrategyKind;
  readonly planVersion: number;
  readonly idempotentReplay?: boolean;
}

export interface RestorePlanResponse {
  readonly restored: boolean;
  readonly planVersion: number;
  readonly weddingRevision?: number;
  readonly restoredFromVersion: number;
  readonly idempotentReplay?: boolean;
}

export interface ApiClient {
  readonly baseUrl: string | null;
  readonly isConfigured: boolean;
  request<TResponse>(
    path: string,
    options?: ApiRequestOptions,
  ): Promise<TResponse>;
  ensureSession(): Promise<SessionTokenResponse>;
  clearSession(): void;
  getHealth(): Promise<{ status: string; region: string; service: string }>;
  getWedding(weddingId: string): Promise<WeddingRecord>;
  saveWedding(
    weddingId: string,
    payload: SaveWeddingInput,
  ): Promise<SaveWeddingResponse>;
  startAutoSeat(
    weddingId: string,
    payload: { seed: number; atHour?: number },
    idempotencyKey: string,
  ): Promise<WorkflowStartResponse>;
  startLateRsvp(
    weddingId: string,
    payload: {
      baseVersion: number;
      addGuests: readonly Guest[];
      removeGuestIds?: readonly string[];
      seed: number;
      atHour?: number;
      commitMode?: LateRsvpCommitMode;
    },
    idempotencyKey: string,
  ): Promise<WorkflowStartResponse>;
  commitRepairOption(
    weddingId: string,
    executionId: string,
    payload: {
      optionId: string;
      expectedBaseVersion: number;
      expectedWeddingRevision: number;
    },
    idempotencyKey: string,
  ): Promise<CommitRepairResponse>;
  getExecution(
    weddingId: string,
    executionId: string,
  ): Promise<ExecutionStatusResponse>;
  getLatestPlan(weddingId: string): Promise<PersistedPlanRecord>;
  getPlanVersion(
    weddingId: string,
    version: number,
  ): Promise<PersistedPlanRecord>;
  restorePlanVersion(
    weddingId: string,
    sourceVersion: number,
    payload: {
      expectedBaseVersion: number;
      expectedWeddingRevision: number;
    },
    idempotencyKey: string,
  ): Promise<RestorePlanResponse>;
}

const SESSION_STORAGE_KEY = 'shaadisim.plannerSession.v1';

function readStoredSession(): SessionTokenResponse | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionTokenResponse;
    if (!parsed.token || !parsed.expiresAt) return null;
    if (Date.parse(parsed.expiresAt) - 60_000 <= Date.now()) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSession(session: SessionTokenResponse | null): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!session) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota or privacy-mode errors; in-memory session remains active
  }
}

/**
 * Clean HTTP boundary for AWS API Gateway HTTP API v2.
 * Never hardcodes endpoints or returns fabricated responses when VITE_API_BASE_URL is unset.
 */
export function createApiClient(
  env: Pick<AppEnvironment, 'apiBaseUrl' | 'isApiConfigured'> = appEnv,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): ApiClient {
  let activeSession: SessionTokenResponse | null = readStoredSession();

  const rawRequest = async <TResponse>(
    path: string,
    options: ApiRequestOptions = {},
  ): Promise<TResponse> => {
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

    if (options.auth) {
      const session = await ensureSession();
      headers.Authorization = `Bearer ${session.token}`;
    }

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
      let serverCode: string | undefined;
      let serverMessage = `API request to ${normalizedPath} failed with status ${response.status}.`;
      try {
        const errBody = (await response.json()) as {
          error?: { code?: string; message?: string };
        };
        if (errBody?.error?.code) serverCode = errBody.error.code;
        if (errBody?.error?.message) serverMessage = errBody.error.message;
      } catch {
        // Non-JSON error body
      }
      if (response.status === 401) {
        activeSession = null;
        writeStoredSession(null);
      }
      throw new ApiClientError(
        'HTTP_ERROR',
        serverMessage,
        response.status,
        serverCode,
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
  };

  const ensureSession = async (): Promise<SessionTokenResponse> => {
    if (
      activeSession &&
      Date.parse(activeSession.expiresAt) - 60_000 > Date.now()
    ) {
      return activeSession;
    }
    const created = await rawRequest<SessionTokenResponse>('/sessions', {
      method: 'POST',
    });
    activeSession = created;
    writeStoredSession(created);
    return created;
  };

  const clearSession = () => {
    activeSession = null;
    writeStoredSession(null);
  };

  return {
    baseUrl: env.apiBaseUrl,
    isConfigured: env.isApiConfigured,
    request: rawRequest,
    ensureSession,
    clearSession,
    getHealth: () =>
      rawRequest<{ status: string; region: string; service: string }>('/health'),
    getWedding: (weddingId) =>
      rawRequest<WeddingRecord>(`/weddings/${encodeURIComponent(weddingId)}`, {
        auth: true,
      }),
    saveWedding: (weddingId, payload) =>
      rawRequest<SaveWeddingResponse>(
        `/weddings/${encodeURIComponent(weddingId)}`,
        {
          method: 'PUT',
          body: payload,
          auth: true,
        },
      ),
    startAutoSeat: (weddingId, payload, idempotencyKey) =>
      rawRequest<WorkflowStartResponse>(
        `/weddings/${encodeURIComponent(weddingId)}/auto-seat`,
        {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': idempotencyKey },
          auth: true,
        },
      ),
    startLateRsvp: (weddingId, payload, idempotencyKey) =>
      rawRequest<WorkflowStartResponse>(
        `/weddings/${encodeURIComponent(weddingId)}/late-rsvp`,
        {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': idempotencyKey },
          auth: true,
        },
      ),
    commitRepairOption: (weddingId, executionId, payload, idempotencyKey) =>
      rawRequest<CommitRepairResponse>(
        `/weddings/${encodeURIComponent(weddingId)}/executions/${encodeURIComponent(executionId)}/commit`,
        {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': idempotencyKey },
          auth: true,
        },
      ),
    getExecution: (weddingId, executionId) =>
      rawRequest<ExecutionStatusResponse>(
        `/weddings/${encodeURIComponent(weddingId)}/executions/${encodeURIComponent(executionId)}`,
        { auth: true },
      ),
    getLatestPlan: (weddingId) =>
      rawRequest<PersistedPlanRecord>(
        `/weddings/${encodeURIComponent(weddingId)}/plans/latest`,
        { auth: true },
      ),
    getPlanVersion: (weddingId, version) =>
      rawRequest<PersistedPlanRecord>(
        `/weddings/${encodeURIComponent(weddingId)}/plans/${version}`,
        { auth: true },
      ),
    restorePlanVersion: (weddingId, sourceVersion, payload, idempotencyKey) =>
      rawRequest<RestorePlanResponse>(
        `/weddings/${encodeURIComponent(weddingId)}/plans/${sourceVersion}/restore`,
        {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': idempotencyKey },
          auth: true,
        },
      ),
  };
}

export const apiClient: ApiClient = createApiClient();
