import { describe, expect, it, vi } from 'vitest';
import type { Guest, HallZone, SeatingTable } from '../../shared/domain/types';
import { createApiClient } from '../api/client';
import {
  createAwsExecutionService,
  createExecutionService,
  createLocalExecutionService,
} from '../api/executionService';

const TABLES: SeatingTable[] = [
  { id: 'T1', label: 'Table 1', x: 305, y: 330, capacity: 4, accessible: true },
  { id: 'T2', label: 'Table 2', x: 1095, y: 330, capacity: 4, accessible: false },
];

const ZONES: HallZone[] = [
  { id: 'h1', kind: 'heater', point: { x: 305, y: 330 }, radius: 260, strength: 1.0 },
];

const GUESTS: Guest[] = [
  { id: 'g1', name: 'Kamla Dadi', familyId: 'f1', needs: ['elder'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'g2', name: 'Farah', familyId: 'f2', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'g3', name: 'Balbir Uncle', familyId: 'f3', needs: [], rsvp: 'confirmed', keepApart: ['g4'], keepClose: [] },
  { id: 'g4', name: 'Prakash Uncle', familyId: 'f4', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
];

describe('Dual execution service (local preview vs authoritative AWS API)', () => {
  it('selects local preview mode automatically when VITE_API_BASE_URL is unset', async () => {
    const unconfiguredClient = createApiClient({
      apiBaseUrl: null,
      isApiConfigured: false,
    });
    const service = createExecutionService(unconfiguredClient);
    expect(service.mode).toBe('local-preview');

    const res = await service.runAutoSeat({
      weddingId: 'local-1',
      guests: GUESTS,
      tables: TABLES,
      zones: ZONES,
      seed: 42,
    });

    expect(res.mode).toBe('local-preview');
    expect(res.feasible).toBe(true);
    expect(res.evaluation?.valid).toBe(true);
  });

  it('orchestrates POST /sessions, POST /auto-seat (with Idempotency-Key), and polls GET /executions in AWS mode', async () => {
    const localPlan = await createLocalExecutionService().runAutoSeat({
      weddingId: 'w1',
      guests: GUESTS,
      tables: TABLES,
      zones: ZONES,
      seed: 42,
    });

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/sessions') && init?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            token: 'mock-jwt-token',
            expiresAt: new Date(Date.now() + 7_200_000).toISOString(),
            expiresInSeconds: 7200,
          }),
        };
      }
      if (url.endsWith('/weddings/w1/auto-seat') && init?.method === 'POST') {
        const headers = init.headers as Record<string, string>;
        expect(headers.Authorization).toBe('Bearer mock-jwt-token');
        expect(headers['Idempotency-Key']).toBe('key-auto-001');
        return {
          ok: true,
          status: 202,
          json: async () => ({
            executionId: 'exec_1234',
            executionArn: 'arn:aws:states:ap-south-1:000:execution:AutoSeat:exec_1234',
            workflowType: 'AUTO_SEAT',
            status: 'RUNNING',
          }),
        };
      }
      if (url.endsWith('/weddings/w1/executions/exec_1234')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            executionId: 'exec_1234',
            executionArn: 'arn:aws:states:ap-south-1:000:execution:AutoSeat:exec_1234',
            weddingId: 'w1',
            workflowType: 'AUTO_SEAT',
            status: 'SUCCEEDED',
            currentStep: 'COMPLETED',
            expectedBaseVersion: 0,
            expectedWeddingRevision: 1,
            resultPlanVersion: 1,
            startedAt: new Date().toISOString(),
            plan: localPlan.plan,
            evaluation: localPlan.evaluation,
          }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const configuredClient = createApiClient(
      { apiBaseUrl: 'https://api.example.com/prod', isApiConfigured: true },
      mockFetch as unknown as typeof fetch,
    );
    configuredClient.clearSession();

    const service = createAwsExecutionService(configuredClient, 1);
    expect(service.mode).toBe('aws-authoritative');

    const result = await service.runAutoSeat({
      weddingId: 'w1',
      guests: GUESTS,
      tables: TABLES,
      zones: ZONES,
      seed: 42,
      idempotencyKey: 'key-auto-001',
    });

    expect(result.mode).toBe('aws-authoritative');
    expect(result.feasible).toBe(true);
    expect(result.plan).toEqual(localPlan.plan);
    expect(result.executionId).toBe('exec_1234');
  });
});
