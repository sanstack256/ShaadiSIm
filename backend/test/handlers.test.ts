import fs from 'node:fs';
import path from 'node:path';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { SFNClient } from '@aws-sdk/client-sfn';
import type {
  APIGatewayProxyEventV2,
  APIGatewayRequestAuthorizerEventV2,
} from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import type { Guest, HallZone, SeatingTable } from '../../shared/domain/types';
import { solveMultiSeed, solveSeating } from '../../shared/solver';
import { createApiAuthorizerHandler } from '../src/handlers/api-authorizer';
import { createApiHealthHandler } from '../src/handlers/api-health';
import { createApiPlansHandler } from '../src/handlers/api-plans';
import { createApiSessionHandler } from '../src/handlers/api-session';
import { createApiWeddingHandler } from '../src/handlers/api-wedding';
import { createApiWorkflowsHandler } from '../src/handlers/api-workflows';
import { createWfEvaluatePlanHandler } from '../src/handlers/wf-evaluate-plan';
import { createWfPersistResultHandler } from '../src/handlers/wf-persist-result';
import { createWfRepairRsvpHandler } from '../src/handlers/wf-repair-rsvp';
import { createWfSolveSeatingHandler } from '../src/handlers/wf-solve-seating';
import { createWfValidateInputHandler } from '../src/handlers/wf-validate-input';
import {
  generatePlannerId,
  signSessionToken,
  verifySessionToken,
} from '../src/lib/auth';
import { ShaadiSimRepository } from '../src/lib/dynamodb';
import type { AuthorizedHttpEvent } from '../src/lib/http';

const TEST_SIGNING_KEY = 'a'.repeat(48);
const TEST_PREVIOUS_KEY = 'b'.repeat(48);

function makeMiniWedding(): {
  tables: SeatingTable[];
  zones: HallZone[];
  guests: Guest[];
} {
  const tables: SeatingTable[] = [
    { id: 'T1', label: 'Table 1', x: 305, y: 330, capacity: 4, accessible: true },
    { id: 'T2', label: 'Table 2', x: 1095, y: 330, capacity: 4, accessible: false },
    { id: 'T3', label: 'Table 3', x: 200, y: 800, capacity: 4, accessible: false },
  ];
  const zones: HallZone[] = [
    { id: 'h1', kind: 'heater', point: { x: 305, y: 330 }, radius: 260, strength: 1.0 },
    {
      id: 'd1',
      kind: 'draught',
      polygon: [
        { x: 40, y: 960 },
        { x: 40, y: 620 },
        { x: 460, y: 640 },
        { x: 460, y: 960 },
      ],
      strength: 0.9,
    },
  ];
  const guests: Guest[] = [
    { id: 'dadi', name: 'Kamla Dadi', familyId: 'f1', needs: ['elder', 'warm'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    { id: 'farah', name: 'Farah', familyId: 'f2', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    { id: 'balbir', name: 'Balbir Uncle', familyId: 'f3', needs: [], rsvp: 'confirmed', keepApart: ['prakash'], keepClose: [] },
    { id: 'prakash', name: 'Prakash Uncle', familyId: 'f4', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
    { id: 'guest-5', name: 'Asha', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  ];
  return { tables, zones, guests };
}

/**
 * In-memory DynamoDBDocumentClient emulator supporting Get, Put, Update, Query,
 * and atomic TransactWrite with ConditionExpression checks for realistic tests.
 */
function createInMemoryDocClient(): {
  client: DynamoDBDocumentClient;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>();
  const seenTokens = new Set<string>();

  const keyOf = (key: Record<string, unknown>) => `${String(key.PK)}||${String(key.SK)}`;

  const checkCondition = (
    item: Record<string, unknown> | undefined,
    condition: string | undefined,
    values: Record<string, unknown> | undefined,
  ): boolean => {
    if (!condition) return true;
    if (condition === 'attribute_not_exists(PK)') {
      return item === undefined;
    }
    if (condition === 'ownerId = :ownerId AND weddingRevision = :expectedRevision') {
      return (
        item !== undefined &&
        item.ownerId === values?.[':ownerId'] &&
        item.weddingRevision === values?.[':expectedRevision']
      );
    }
    if (
      condition ===
      'ownerId = :ownerId AND activePlanVersion = :expectedBaseVersion AND weddingRevision = :expectedRevision'
    ) {
      return (
        item !== undefined &&
        item.ownerId === values?.[':ownerId'] &&
        item.activePlanVersion === values?.[':expectedBaseVersion'] &&
        item.weddingRevision === values?.[':expectedRevision']
      );
    }
    if (condition === '#status = :starting') {
      return item !== undefined && item.status === values?.[':starting'];
    }
    if (condition === '#status IN (:starting, :running)') {
      return (
        item !== undefined &&
        (item.status === values?.[':starting'] || item.status === values?.[':running'])
      );
    }
    if (condition === '#status IN (:starting, :running, :awaiting)') {
      return (
        item !== undefined &&
        (item.status === values?.[':starting'] ||
          item.status === values?.[':running'] ||
          item.status === values?.[':awaiting'])
      );
    }
    if (condition === 'executionId = :execId') {
      return item !== undefined && item.executionId === values?.[':execId'];
    }
    return true;
  };

  const applyUpdate = (
    item: Record<string, unknown>,
    updateExpr: string,
    names: Record<string, string> | undefined,
    values: Record<string, unknown> | undefined,
  ): Record<string, unknown> => {
    const updated = { ...item };
    const body = updateExpr.replace(/^SET\s+/i, '');
    for (const part of body.split(',')) {
      const [lhsRaw, rhsRaw] = part.split('=').map((s) => s.trim());
      if (!lhsRaw || !rhsRaw) continue;
      const attrName = names?.[lhsRaw] ?? lhsRaw;
      updated[attrName] = values?.[rhsRaw];
    }
    return updated;
  };

  const send = vi.fn(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
    const cmdName = command.constructor.name;
    const input = command.input;

    if (cmdName === 'GetCommand') {
      const key = keyOf(input.Key as Record<string, unknown>);
      const item = store.get(key);
      return { Item: item ? structuredClone(item) : undefined };
    }

    if (cmdName === 'PutCommand') {
      const item = input.Item as Record<string, unknown>;
      const k = keyOf(item);
      if (
        !checkCondition(
          store.get(k),
          input.ConditionExpression as string | undefined,
          input.ExpressionAttributeValues as Record<string, unknown> | undefined,
        )
      ) {
        const err = new Error('ConditionalCheckFailedException');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      store.set(k, structuredClone(item));
      return {};
    }

    if (cmdName === 'UpdateCommand') {
      const k = keyOf(input.Key as Record<string, unknown>);
      const existing = store.get(k);
      if (
        !checkCondition(
          existing,
          input.ConditionExpression as string | undefined,
          input.ExpressionAttributeValues as Record<string, unknown> | undefined,
        )
      ) {
        const err = new Error('ConditionalCheckFailedException');
        err.name = 'ConditionalCheckFailedException';
        throw err;
      }
      const next = applyUpdate(
        existing ?? { ...(input.Key as Record<string, unknown>) },
        input.UpdateExpression as string,
        input.ExpressionAttributeNames as Record<string, string> | undefined,
        input.ExpressionAttributeValues as Record<string, unknown> | undefined,
      );
      store.set(k, next);
      return {};
    }

    if (cmdName === 'QueryCommand') {
      const vals = input.ExpressionAttributeValues as Record<string, unknown>;
      const pk = String(vals[':pk']);
      const prefix = String(vals[':prefix']);
      const matches = [...store.values()]
        .filter((it) => it.PK === pk && String(it.SK).startsWith(prefix))
        .sort((a, b) => String(a.SK).localeCompare(String(b.SK)));
      if (input.ScanIndexForward === false) {
        matches.reverse();
      }
      const limit = typeof input.Limit === 'number' ? input.Limit : matches.length;
      return { Items: matches.slice(0, limit).map((m) => structuredClone(m)) };
    }

    if (cmdName === 'TransactWriteCommand') {
      const token = input.ClientRequestToken as string | undefined;
      if (token && seenTokens.has(token)) {
        return {};
      }
      const items = input.TransactItems as Array<Record<string, Record<string, unknown>>>;
      // Validate all conditions atomically first
      for (const op of items) {
        if (op.Put) {
          const item = op.Put.Item as Record<string, unknown>;
          const existing = store.get(keyOf(item));
          if (
            !checkCondition(
              existing,
              op.Put.ConditionExpression as string | undefined,
              op.Put.ExpressionAttributeValues as Record<string, unknown> | undefined,
            )
          ) {
            const err = new Error('TransactionCanceledException') as Error & {
              CancellationReasons: Array<{ Code: string }>;
            };
            err.name = 'TransactionCanceledException';
            err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
            throw err;
          }
        } else if (op.Update) {
          const existing = store.get(keyOf(op.Update.Key as Record<string, unknown>));
          if (
            !checkCondition(
              existing,
              op.Update.ConditionExpression as string | undefined,
              op.Update.ExpressionAttributeValues as Record<string, unknown> | undefined,
            )
          ) {
            const err = new Error('TransactionCanceledException') as Error & {
              CancellationReasons: Array<{ Code: string }>;
            };
            err.name = 'TransactionCanceledException';
            err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
            throw err;
          }
        } else if (op.Delete) {
          const existing = store.get(keyOf(op.Delete.Key as Record<string, unknown>));
          if (
            !checkCondition(
              existing,
              op.Delete.ConditionExpression as string | undefined,
              op.Delete.ExpressionAttributeValues as Record<string, unknown> | undefined,
            )
          ) {
            const err = new Error('TransactionCanceledException') as Error & {
              CancellationReasons: Array<{ Code: string }>;
            };
            err.name = 'TransactionCanceledException';
            err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
            throw err;
          }
        }
      }

      // Apply all operations atomically
      for (const op of items) {
        if (op.Put) {
          const item = op.Put.Item as Record<string, unknown>;
          store.set(keyOf(item), structuredClone(item));
        } else if (op.Update) {
          const k = keyOf(op.Update.Key as Record<string, unknown>);
          const existing = store.get(k) ?? { ...(op.Update.Key as Record<string, unknown>) };
          store.set(
            k,
            applyUpdate(
              existing,
              op.Update.UpdateExpression as string,
              op.Update.ExpressionAttributeNames as Record<string, string> | undefined,
              op.Update.ExpressionAttributeValues as Record<string, unknown> | undefined,
            ),
          );
        } else if (op.Delete) {
          store.delete(keyOf(op.Delete.Key as Record<string, unknown>));
        }
      }

      if (token) seenTokens.add(token);
      return {};
    }

    throw new Error(`Unsupported mock command: ${cmdName}`);
  });

  return { client: { send } as unknown as DynamoDBDocumentClient, store };
}

function makeAuthorizedEvent(overrides: {
  method: string;
  path: string;
  plannerId: string;
  pathParameters?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
}): AuthorizedHttpEvent {
  return {
    version: '2.0',
    routeKey: `${overrides.method} ${overrides.path}`,
    rawPath: overrides.path,
    rawQueryString: '',
    headers: overrides.headers ?? {},
    pathParameters: overrides.pathParameters,
    body: overrides.body !== undefined ? JSON.stringify(overrides.body) : undefined,
    isBase64Encoded: false,
    requestContext: {
      accountId: '000000000000',
      apiId: 'test-api',
      domainName: 'test.execute-api.ap-south-1.amazonaws.com',
      domainPrefix: 'test',
      http: {
        method: overrides.method,
        path: overrides.path,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'vitest',
      },
      requestId: 'req-1',
      routeKey: `${overrides.method} ${overrides.path}`,
      stage: 'prod',
      time: '',
      timeEpoch: Date.now(),
      authorizer: {
        lambda: {
          plannerId: overrides.plannerId,
          jti: 'jti-12345678',
        },
      },
    },
  };
}

describe('Session Auth (ApiSessionFunction + ApiAuthorizerFunction)', () => {
  it('generates server-side CSPRNG plannerId, rejects client ownerId, and verifies HS256 JWT + rotation', async () => {
    const sessionHandler = createApiSessionHandler({
      getSigningKey: async () => TEST_SIGNING_KEY,
      nowSec: () => 1_700_000_000,
    });

    // Rejects client-provided ownerId
    const badRes = await sessionHandler({
      body: JSON.stringify({ ownerId: 'spoofed' }),
      isBase64Encoded: false,
    } as APIGatewayProxyEventV2);
    expect(badRes.statusCode).toBe(400);

    // Issues valid 2-hour signed JWT
    const res = await sessionHandler({
      isBase64Encoded: false,
    } as APIGatewayProxyEventV2);
    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body ?? '{}') as { token: string; expiresInSeconds: number };
    expect(body.expiresInSeconds).toBe(7200);

    const authorizer = createApiAuthorizerHandler({
      getSigningKeys: async () => [TEST_SIGNING_KEY, TEST_PREVIOUS_KEY],
      nowSec: () => 1_700_000_100,
    });

    const authOk = await authorizer({
      headers: { Authorization: `Bearer ${body.token}` },
    } as unknown as APIGatewayRequestAuthorizerEventV2);
    expect(authOk.isAuthorized).toBe(true);
    expect(authOk.context.plannerId).toMatch(/^pln_[a-f0-9]{32}$/);

    // Rejects expired token
    const expiredAuth = createApiAuthorizerHandler({
      getSigningKeys: async () => [TEST_SIGNING_KEY],
      nowSec: () => 1_700_008_000,
    });
    const authExpired = await expiredAuth({
      headers: { Authorization: `Bearer ${body.token}` },
    } as unknown as APIGatewayRequestAuthorizerEventV2);
    expect(authExpired.isAuthorized).toBe(false);

    // Rejects alg:none tampered token
    const algNoneToken = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${body.token.split('.')[1]}.`;
    const authTampered = await authorizer({
      headers: { Authorization: `Bearer ${algNoneToken}` },
    } as unknown as APIGatewayRequestAuthorizerEventV2);
    expect(authTampered.isAuthorized).toBe(false);

    // Supports previous rotation key verification
    const oldToken = signSessionToken(generatePlannerId(), TEST_PREVIOUS_KEY, 1_700_000_000);
    expect(
      verifySessionToken(oldToken.token, [TEST_SIGNING_KEY, TEST_PREVIOUS_KEY], 1_700_000_100)
        .valid,
    ).toBe(true);
  });

  it('serves health endpoint with ap-south-1 status', async () => {
    const health = createApiHealthHandler('ap-south-1');
    const res = await health();
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toMatchObject({
      status: 'ok',
      region: 'ap-south-1',
    });
  });
});

describe('Wedding isolation, OCC, 2-phase workflow dispatch, and end-to-end Auto-seat + Late RSVP', () => {
  it('enforces ownerId isolation (403), OCC revision conflicts (409), and runs full Auto-seat + Late RSVP workflows with parity', async () => {
    const { client } = createInMemoryDocClient();
    const repo = new ShaadiSimRepository(client, 'ShaadiSim-test');
    const ownerA = generatePlannerId();
    const ownerB = generatePlannerId();
    const { tables, zones, guests } = makeMiniWedding();

    const weddingHandler = createApiWeddingHandler(() => repo);

    // 1. Create wedding owned by ownerA
    const createRes = await weddingHandler(
      makeAuthorizedEvent({
        method: 'PUT',
        path: '/weddings/sharma-verma',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        body: { name: 'Sharma-Verma', expectedRevision: 0, tables, zones, guests },
      }),
    );
    expect(createRes.statusCode).toBe(200);
    expect(JSON.parse(createRes.body ?? '{}').weddingRevision).toBe(1);

    // 2. Session isolation: ownerB receives 403 Forbidden
    const forbiddenRes = await weddingHandler(
      makeAuthorizedEvent({
        method: 'GET',
        path: '/weddings/sharma-verma',
        plannerId: ownerB,
        pathParameters: { weddingId: 'sharma-verma' },
      }),
    );
    expect(forbiddenRes.statusCode).toBe(403);

    // 3. Stale revision update returns 409 Conflict
    const staleRes = await weddingHandler(
      makeAuthorizedEvent({
        method: 'PUT',
        path: '/weddings/sharma-verma',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        body: { name: 'Stale Edit', expectedRevision: 0, tables, zones, guests },
      }),
    );
    expect(staleRes.statusCode).toBe(409);

    // 4. Dispatch Auto-Seat workflow & verify idempotency replay + payload mismatch 409
    const sfnSend = vi.fn().mockResolvedValue({
      executionArn:
        'arn:aws:states:ap-south-1:000000000000:execution:ShaadiSim-prod-AutoSeat:exec_test',
    });
    const workflowsHandler = createApiWorkflowsHandler({
      getRepo: () => repo,
      getSfnClient: () => ({ send: sfnSend }) as unknown as SFNClient,
      autoSeatStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-AutoSeat',
      lateRsvpStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-LateRsvp',
    });

    const startRes = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/sharma-verma/auto-seat',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        headers: { 'Idempotency-Key': 'auto-seat-key-0001' },
        body: { seed: 2026, atHour: 20 },
      }),
    );
    expect(startRes.statusCode).toBe(202);
    const { executionId } = JSON.parse(startRes.body ?? '{}') as { executionId: string };
    expect(sfnSend).toHaveBeenCalledTimes(1);

    // Duplicate identical request replays without calling StartExecution again
    const replayRes = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/sharma-verma/auto-seat',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        headers: { 'Idempotency-Key': 'auto-seat-key-0001' },
        body: { seed: 2026, atHour: 20 },
      }),
    );
    expect(replayRes.statusCode).toBe(202);
    expect(sfnSend).toHaveBeenCalledTimes(1);

    // Same Idempotency-Key with different payload returns 409 Conflict
    const mismatchRes = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/sharma-verma/auto-seat',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        headers: { 'Idempotency-Key': 'auto-seat-key-0001' },
        body: { seed: 9999, atHour: 20 },
      }),
    );
    expect(mismatchRes.statusCode).toBe(409);

    // 5. Execute the 4 Auto-Seat Step Functions task Lambdas in order
    const validateFn = createWfValidateInputHandler(() => repo);
    const solveFn = createWfSolveSeatingHandler(() => repo);
    const evalFn = createWfEvaluatePlanHandler(() => repo);
    const persistFn = createWfPersistResultHandler(() => repo);

    const pointer = {
      weddingId: 'sharma-verma',
      ownerId: ownerA,
      executionId,
      workflowType: 'AUTO_SEAT' as const,
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
    };

    const valOut = await validateFn({ ...pointer, mode: 'AUTO_SEAT' });
    expect(valOut.feasible).toBe(true);
    expect(valOut.candidateSeeds).toEqual([2026, 2127, 2228]);

    // Execute all 3 parallel Map branches concurrently and rank via WfEvaluatePlanFunction
    const parallelCandidates = await Promise.all(
      valOut.candidateSeeds.map((candidateSeed) =>
        solveFn({ ...pointer, candidateSeed }),
      ),
    );
    expect(parallelCandidates).toHaveLength(3);
    expect(parallelCandidates.every((c) => c.feasible && c.candidateStored)).toBe(true);

    const evalOut = await evalFn({ ...pointer, candidates: parallelCandidates });
    expect(evalOut.valid).toBe(true);
    expect(evalOut.hardViolationCount).toBe(0);
    expect(evalOut.candidateCount).toBe(3);
    expect(evalOut.feasibleCandidateCount).toBe(3);

    const commitOut = await persistFn({ ...pointer, action: 'COMMIT_PLAN' });
    expect(commitOut).toMatchObject({ committed: true, planVersion: 1, idempotentReplay: false });

    // Retry of COMMIT_PLAN is idempotent (no duplicate plan version!)
    const retryCommitOut = await persistFn({ ...pointer, action: 'COMMIT_PLAN' });
    expect(retryCommitOut).toMatchObject({ committed: true, planVersion: 1, idempotentReplay: true });

    // Verify byte-parity between direct local shared/solver solveMultiSeed and Lambda persisted plan!
    const localMulti = solveMultiSeed(guests, tables, zones, [...valOut.candidateSeeds], 20, 1);
    const persistedV1 = await repo.getPlanVersion('sharma-verma', 1);
    expect(persistedV1?.plan).toEqual(localMulti.bestCandidate?.plan);
    void solveSeating;

    // 6. Execute Late RSVP workflow and verify atomic version increment + diff persistence
    const lateStartRes = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/sharma-verma/late-rsvp',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
        headers: { 'Idempotency-Key': 'late-rsvp-key-0001' },
        body: {
          baseVersion: 1,
          seed: 2026,
          atHour: 20,
          addGuests: [
            {
              id: 'late-sharma-1',
              name: 'Late Sharma',
              familyId: 'fam-sharma',
              needs: ['elder', 'warm'],
              rsvp: 'late',
              keepApart: [],
              keepClose: [],
            },
          ],
        },
      }),
    );
    expect(lateStartRes.statusCode).toBe(202);
    const { executionId: lateExecId } = JSON.parse(lateStartRes.body ?? '{}') as {
      executionId: string;
    };

    const repairFn = createWfRepairRsvpHandler(() => repo);
    const latePointer = {
      weddingId: 'sharma-verma',
      ownerId: ownerA,
      executionId: lateExecId,
      workflowType: 'LATE_RSVP' as const,
      expectedBaseVersion: 1,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
    };

    const lateVal = await validateFn({ ...latePointer, mode: 'LATE_RSVP' });
    expect(lateVal.feasible).toBe(true);
    const lateRep = await repairFn(latePointer);
    expect(lateRep.feasible).toBe(true);
    const lateEval = await evalFn({ ...latePointer, repair: lateRep });
    expect(lateEval.valid).toBe(true);
    const lateCommit = await persistFn({ ...latePointer, action: 'COMMIT_PLAN' });
    expect(lateCommit).toMatchObject({ committed: true, planVersion: 2 });

    // Read latest plan via ApiPlansFunction
    const plansHandler = createApiPlansHandler({
      getRepo: () => repo,
      getSfnClient: () => ({ send: vi.fn() }) as unknown as SFNClient,
      autoSeatStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-AutoSeat',
      lateRsvpStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-LateRsvp',
    });

    const latestRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'GET',
        path: '/weddings/sharma-verma/plans/latest',
        plannerId: ownerA,
        pathParameters: { weddingId: 'sharma-verma' },
      }),
    );
    expect(latestRes.statusCode).toBe(200);
    const latestBody = JSON.parse(latestRes.body ?? '{}');
    expect(latestBody.plan.version).toBe(2);
    expect(Object.keys(latestBody.plan.seats)).toHaveLength(6);
  });

  it('rolls back IDEMP# and marks EXEC# FAILED when Step Functions StartExecution fails, and reconciles stale STARTING records', async () => {
    const { client } = createInMemoryDocClient();
    const repo = new ShaadiSimRepository(client, 'ShaadiSim-test');
    const owner = generatePlannerId();
    const { tables, zones, guests } = makeMiniWedding();

    await repo.saveWedding({
      weddingId: 'w-fail',
      ownerId: owner,
      name: 'Fail Recovery Test',
      tables,
      zones,
      guests,
      expectedRevision: 0,
      existingActivePlanVersion: 0,
    });

    const failingSfn = vi.fn().mockRejectedValue(new Error('SFN Throttled'));
    const workflowsHandler = createApiWorkflowsHandler({
      getRepo: () => repo,
      getSfnClient: () => ({ send: failingSfn }) as unknown as SFNClient,
      autoSeatStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-AutoSeat',
      lateRsvpStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-LateRsvp',
    });

    const res = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/w-fail/auto-seat',
        plannerId: owner,
        pathParameters: { weddingId: 'w-fail' },
        headers: { 'Idempotency-Key': 'retry-after-fail-01' },
        body: { seed: 1, atHour: 20 },
      }),
    );
    expect(res.statusCode).toBe(503);

    // IDEMP# was rolled back so client can retry safely
    const idemp = await repo.getIdempotencyRecord('w-fail', 'retry-after-fail-01');
    expect(idemp).toBeNull();

    // Poll-time self-healing for a crashed STARTING record (>30s old, ExecutionDoesNotExist)
    await repo.claimWorkflowExecution({
      weddingId: 'w-fail',
      ownerId: owner,
      idempotencyKey: 'crashed-dispatch-01',
      requestHash: 'hash',
      executionId: 'exec_crashed_01',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 1,
      atHour: 20,
    });

    const describeNotFound = vi.fn().mockRejectedValue(
      Object.assign(new Error('Execution Does Not Exist'), {
        name: 'ExecutionDoesNotExist',
      }),
    );
    const plansHandler = createApiPlansHandler({
      getRepo: () => repo,
      getSfnClient: () => ({ send: describeNotFound }) as unknown as SFNClient,
      autoSeatStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-AutoSeat',
      lateRsvpStateMachineArn: () =>
        'arn:aws:states:ap-south-1:000000000000:stateMachine:ShaadiSim-prod-LateRsvp',
      nowMs: () => Date.now() + 60_000,
    });

    const healedRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'GET',
        path: '/weddings/w-fail/executions/exec_crashed_01',
        plannerId: owner,
        pathParameters: { weddingId: 'w-fail', executionId: 'exec_crashed_01' },
      }),
    );
    expect(healedRes.statusCode).toBe(200);
    expect(JSON.parse(healedRes.body ?? '{}')).toMatchObject({
      status: 'FAILED',
      failureCategory: 'DISPATCH_TIMEOUT',
    });
  });

  it('marks concurrent plan commit as CONFLICT without overwriting newer version, and records INFEASIBLE / SYSTEM_ERROR cleanly', async () => {
    const { client } = createInMemoryDocClient();
    const repo = new ShaadiSimRepository(client, 'ShaadiSim-test');
    const owner = generatePlannerId();
    const { tables, zones, guests } = makeMiniWedding();

    await repo.saveWedding({
      weddingId: 'w-race',
      ownerId: owner,
      name: 'Race Condition Test',
      tables,
      zones,
      guests,
      expectedRevision: 0,
      existingActivePlanVersion: 0,
    });

    // Claim two concurrent Auto-Seat executions against baseVersion=0
    await repo.claimWorkflowExecution({
      weddingId: 'w-race',
      ownerId: owner,
      idempotencyKey: 'race-exec-1',
      requestHash: 'h1',
      executionId: 'exec_race_1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 10,
      atHour: 20,
    });
    await repo.claimWorkflowExecution({
      weddingId: 'w-race',
      ownerId: owner,
      idempotencyKey: 'race-exec-2',
      requestHash: 'h2',
      executionId: 'exec_race_2',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 20,
      atHour: 20,
    });

    const solveFn = createWfSolveSeatingHandler(() => repo);
    const evalFn = createWfEvaluatePlanHandler(() => repo);
    const persistFn = createWfPersistResultHandler(() => repo);

    const p1 = {
      weddingId: 'w-race',
      ownerId: owner,
      executionId: 'exec_race_1',
      workflowType: 'AUTO_SEAT' as const,
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 10,
      atHour: 20,
    };
    const p2 = { ...p1, executionId: 'exec_race_2', seed: 20 };

    await solveFn(p1);
    await evalFn(p1);
    await solveFn(p2);
    await evalFn(p2);

    // First commits cleanly as v1
    const c1 = await persistFn({ ...p1, action: 'COMMIT_PLAN' });
    expect(c1).toMatchObject({ committed: true, planVersion: 1 });

    // Second detects stale baseVersion=0 and records CONFLICT without touching v1
    const c2 = await persistFn({ ...p2, action: 'COMMIT_PLAN' });
    expect(c2).toMatchObject({ committed: false, conflict: true });

    const exec2 = await repo.getExecutionRecord('w-race', 'exec_race_2', true);
    expect(exec2).toMatchObject({
      status: 'CONFLICT',
      failureCategory: 'STALE_BASE_VERSION',
    });
    const meta = await repo.getWeddingMeta('w-race', true);
    expect(meta?.activePlanVersion).toBe(1);

    // Verify RECORD_INFEASIBLE and RECORD_ERROR modes
    await repo.claimWorkflowExecution({
      weddingId: 'w-race',
      ownerId: owner,
      idempotencyKey: 'infeasible-1',
      requestHash: 'hi',
      executionId: 'exec_infeasible_1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 1,
      expectedWeddingRevision: 1,
      seed: 1,
      atHour: 20,
    });
    await persistFn({
      ...p1,
      executionId: 'exec_infeasible_1',
      action: 'RECORD_INFEASIBLE',
      validation: { feasible: false, diagnostics: ['Not enough warm chairs'] },
    });
    const execInf = await repo.getExecutionRecord('w-race', 'exec_infeasible_1', true);
    expect(execInf).toMatchObject({
      status: 'FAILED',
      failureCategory: 'INFEASIBLE',
      diagnostics: ['Not enough warm chairs'],
    });

    await repo.claimWorkflowExecution({
      weddingId: 'w-race',
      ownerId: owner,
      idempotencyKey: 'sys-err-1',
      requestHash: 'he',
      executionId: 'exec_syserr_1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 1,
      expectedWeddingRevision: 1,
      seed: 1,
      atHour: 20,
    });
    await persistFn({
      ...p1,
      executionId: 'exec_syserr_1',
      action: 'RECORD_ERROR',
      error: { Error: 'States.Timeout', Cause: 'Task timed out' },
    });
    const execErr = await repo.getExecutionRecord('w-race', 'exec_syserr_1', true);
    expect(execErr).toMatchObject({
      status: 'FAILED',
      failureCategory: 'SYSTEM_ERROR',
    });
  });

  it('validates both ASL state machines reference only documented Lambda placeholders and have valid Choice defaults', () => {
    const allowedPlaceholders = new Set([
      '${WfValidateInputFunctionArn}',
      '${WfSolveSeatingFunctionArn}',
      '${WfRepairRsvpFunctionArn}',
      '${WfEvaluatePlanFunctionArn}',
      '${WfPersistResultFunctionArn}',
    ]);

    for (const file of ['auto-seat.asl.json', 'late-rsvp.asl.json']) {
      const fullPath = path.resolve(
        import.meta.dirname,
        '..',
        'statemachines',
        file,
      );
      const asl = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
        StartAt: string;
        States: Record<
          string,
          {
            Type: string;
            Resource?: string;
            Default?: string;
            Next?: string;
            ItemProcessor?: {
              StartAt: string;
              States: Record<string, { Type: string; Resource?: string }>;
            };
          }
        >;
      };

      expect(asl.States[asl.StartAt]).toBeDefined();
      expect(Object.keys(asl.States).length).toBeGreaterThanOrEqual(13);

      if (file === 'auto-seat.asl.json') {
        expect(Object.keys(asl.States)).toHaveLength(13);
        const mapState = asl.States['SolveCandidatesInParallel'];
        expect(mapState?.Type).toBe('Map');
        expect(mapState?.ItemProcessor?.States['SolveCandidateSeed']?.Resource).toBe(
          '${WfSolveSeatingFunctionArn}',
        );
      }

      if (file === 'late-rsvp.asl.json') {
        expect(Object.keys(asl.States)).toHaveLength(16);
        expect(asl.States['IsCommitModePreview']?.Type).toBe('Choice');
        expect(asl.States['StageRepairOptions']?.Type).toBe('Task');
      }

      for (const [stateName, state] of Object.entries(asl.States)) {
        if (state.Type === 'Task') {
          expect(allowedPlaceholders.has(state.Resource ?? '')).toBe(true);
        }
        if (state.Type === 'Map' && state.ItemProcessor) {
          for (const sub of Object.values(state.ItemProcessor.States)) {
            if (sub.Type === 'Task') {
              expect(allowedPlaceholders.has(sub.Resource ?? '')).toBe(true);
            }
          }
        }
        if (state.Type === 'Choice') {
          expect(state.Default, `${file}:${stateName} missing Default`).toBeDefined();
          expect(asl.States[state.Default ?? '']).toBeDefined();
        }
        if (state.Next) {
          expect(asl.States[state.Next], `${file}:${stateName} bad Next`).toBeDefined();
        }
      }
    }
  });

  it('supports Late RSVP preview mode (AWAITING_SELECTION) and explicit option commit with OCC & idempotency', async () => {
    const { client } = createInMemoryDocClient();
    const repo = new ShaadiSimRepository(client, 'ShaadiSim-test');
    const owner = generatePlannerId();
    const { tables, zones, guests } = makeMiniWedding();

    const weddingHandler = createApiWeddingHandler(() => repo);
    const createW = await weddingHandler(
      makeAuthorizedEvent({
        method: 'PUT',
        path: '/weddings/w-preview',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview' },
        body: { name: 'Preview Wedding', expectedRevision: 0, tables, zones, guests },
      }),
    );
    expect(createW.statusCode).toBe(200);

    const sfnClient = {
      send: vi.fn(async () => ({
        executionArn: 'arn:aws:states:ap-south-1:111111111111:execution:ShaadiSim-test-LateRsvp:exec_prev',
      })),
    } as unknown as SFNClient;

    const workflowsHandler = createApiWorkflowsHandler({
      getRepo: () => repo,
      getSfnClient: () => sfnClient,
      autoSeatStateMachineArn: () => 'arn:aws:states:ap-south-1:111111111111:stateMachine:ShaadiSim-test-AutoSeat',
      lateRsvpStateMachineArn: () => 'arn:aws:states:ap-south-1:111111111111:stateMachine:ShaadiSim-test-LateRsvp',
    });
    const plansHandler = createApiPlansHandler({
      getRepo: () => repo,
      getSfnClient: () => sfnClient,
      autoSeatStateMachineArn: () => 'arn:aws:states:ap-south-1:111111111111:stateMachine:ShaadiSim-test-AutoSeat',
      lateRsvpStateMachineArn: () => 'arn:aws:states:ap-south-1:111111111111:stateMachine:ShaadiSim-test-LateRsvp',
    });

    // Seed v1 plan first
    const solveFn = createWfSolveSeatingHandler(() => repo);
    const evalFn = createWfEvaluatePlanHandler(() => repo);
    const persistFn = createWfPersistResultHandler(() => repo);
    const repairFn = createWfRepairRsvpHandler(() => repo);

    await repo.claimWorkflowExecution({
      weddingId: 'w-preview',
      ownerId: owner,
      idempotencyKey: 'seed-v1-key-0001',
      requestHash: 'seed-hash',
      executionId: 'exec_seed_v1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
    });
    const sOut = await solveFn({
      weddingId: 'w-preview',
      ownerId: owner,
      executionId: 'exec_seed_v1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
    });
    await evalFn({
      weddingId: 'w-preview',
      ownerId: owner,
      executionId: 'exec_seed_v1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
      solve: sOut,
    });
    await persistFn({
      weddingId: 'w-preview',
      ownerId: owner,
      executionId: 'exec_seed_v1',
      workflowType: 'AUTO_SEAT',
      expectedBaseVersion: 0,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
      action: 'COMMIT_PLAN',
    });

    // Start Late RSVP in preview mode
    const previewStart = await workflowsHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/w-preview/late-rsvp',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview' },
        headers: { 'Idempotency-Key': 'preview-late-key-0001' },
        body: {
          baseVersion: 1,
          seed: 2026,
          atHour: 20,
          commitMode: 'preview',
          addGuests: [
            {
              id: 'late-preview-1',
              name: 'Meena Sharma',
              familyId: 'fam-preview-late',
              needs: ['elder', 'warm'],
              rsvp: 'late',
              keepApart: ['balbir'],
              keepClose: [],
            },
          ],
        },
      }),
    );
    expect(previewStart.statusCode).toBe(202);
    const { executionId } = JSON.parse(previewStart.body ?? '{}') as { executionId: string };

    const latePtr = {
      weddingId: 'w-preview',
      ownerId: owner,
      executionId,
      workflowType: 'LATE_RSVP' as const,
      expectedBaseVersion: 1,
      expectedWeddingRevision: 1,
      seed: 2026,
      atHour: 20,
    };

    const repOut = await repairFn(latePtr);
    expect(repOut.feasible).toBe(true);
    await evalFn({ ...latePtr, repair: repOut });
    const stageOut = await persistFn({ ...latePtr, action: 'STAGE_OPTIONS' });
    expect(stageOut).toMatchObject({ action: 'STAGE_OPTIONS', committed: false });

    // Confirm plan v1 is still untouched while execution is AWAITING_SELECTION
    const metaWhilePreview = await repo.getWeddingMeta('w-preview', true);
    expect(metaWhilePreview?.activePlanVersion).toBe(1);

    const pollRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'GET',
        path: `/weddings/w-preview/executions/${executionId}`,
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', executionId },
      }),
    );
    expect(pollRes.statusCode).toBe(200);
    const pollBody = JSON.parse(pollRes.body ?? '{}') as {
      status: string;
      options: Array<{ optionId: string }>;
      strategyAudit: unknown[];
    };
    expect(pollBody.status).toBe('AWAITING_SELECTION');
    expect(pollBody.options.length).toBeGreaterThanOrEqual(1);
    expect(pollBody.strategyAudit.length).toBeGreaterThanOrEqual(3);

    const firstOption = pollBody.options[0];
    expect(firstOption).toBeDefined();
    if (!firstOption) throw new Error('Expected at least one repair option');
    const chosenOptionId = firstOption.optionId;

    // Unknown optionId must be rejected (400)
    const badOptRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: `/weddings/w-preview/executions/${executionId}/commit`,
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', executionId },
        headers: { 'Idempotency-Key': 'commit-bad-opt-0001' },
        body: { optionId: 'nonexistent-option', expectedBaseVersion: 1, expectedWeddingRevision: 1 },
      }),
    );
    expect(badOptRes.statusCode).toBe(400);

    // Stale expectedBaseVersion must be rejected (409)
    const staleRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: `/weddings/w-preview/executions/${executionId}/commit`,
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', executionId },
        headers: { 'Idempotency-Key': 'commit-stale-0001' },
        body: { optionId: chosenOptionId, expectedBaseVersion: 2, expectedWeddingRevision: 1 },
      }),
    );
    expect(staleRes.statusCode).toBe(409);

    // Valid commit succeeds -> creates plan v2 and preserves v1 intact!
    const commitRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: `/weddings/w-preview/executions/${executionId}/commit`,
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', executionId },
        headers: { 'Idempotency-Key': 'commit-good-0001' },
        body: { optionId: chosenOptionId, expectedBaseVersion: 1, expectedWeddingRevision: 1 },
      }),
    );
    expect(commitRes.statusCode).toBe(200);
    expect(JSON.parse(commitRes.body ?? '{}')).toMatchObject({
      committed: true,
      optionId: chosenOptionId,
      planVersion: 2,
      idempotentReplay: false,
    });

    // Idempotent duplicate commit returns 200 without creating v3
    const replayCommitRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: `/weddings/w-preview/executions/${executionId}/commit`,
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', executionId },
        headers: { 'Idempotency-Key': 'commit-good-0001' },
        body: { optionId: chosenOptionId, expectedBaseVersion: 1, expectedWeddingRevision: 1 },
      }),
    );
    expect(replayCommitRes.statusCode).toBe(200);
    expect(JSON.parse(replayCommitRes.body ?? '{}')).toMatchObject({
      committed: true,
      planVersion: 2,
      idempotentReplay: true,
    });

    // Both v1 (original) and v2 (repaired) remain intact and retrievable!
    const v1 = await repo.getPlanVersion('w-preview', 1);
    const v2 = await repo.getPlanVersion('w-preview', 2);
    expect(v1?.plan.version).toBe(1);
    expect(v2?.plan.version).toBe(2);
    expect(v2?.plan.seats['late-preview-1']).toBeDefined();
    expect(v1?.plan.seats['late-preview-1']).toBeUndefined();

    // Stage 6: Immutable forward plan restore (restore v1 while active is v2 -> creates v3 without overwriting v1 or v2)
    const staleRestore = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/w-preview/plans/1/restore',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', version: '1' },
        headers: { 'Idempotency-Key': 'restore-stale-0001' },
        body: { expectedBaseVersion: 1, expectedWeddingRevision: 1 },
      }),
    );
    expect(staleRestore.statusCode).toBe(409);

    const restoreRes = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/w-preview/plans/1/restore',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', version: '1' },
        headers: { 'Idempotency-Key': 'restore-v1-ok-0001' },
        body: { expectedBaseVersion: 2, expectedWeddingRevision: 2 },
      }),
    );
    expect(restoreRes.statusCode).toBe(200);
    const restoreBody = JSON.parse(restoreRes.body ?? '{}') as {
      restored: boolean;
      planVersion: number;
      restoredFromVersion: number;
      idempotentReplay: boolean;
    };
    expect(restoreBody.restored).toBe(true);
    expect(restoreBody.planVersion).toBe(3);
    expect(restoreBody.restoredFromVersion).toBe(1);
    expect(restoreBody.idempotentReplay).toBe(false);

    // Duplicate restore Idempotency-Key replays v3 without creating v4
    const restoreReplay = await plansHandler(
      makeAuthorizedEvent({
        method: 'POST',
        path: '/weddings/w-preview/plans/1/restore',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', version: '1' },
        headers: { 'Idempotency-Key': 'restore-v1-ok-0001' },
        body: { expectedBaseVersion: 2, expectedWeddingRevision: 2 },
      }),
    );
    expect(restoreReplay.statusCode).toBe(200);
    expect(JSON.parse(restoreReplay.body ?? '{}')).toMatchObject({
      restored: true,
      planVersion: 3,
      restoredFromVersion: 1,
      idempotentReplay: true,
    });

    // Verify v1, v2, and v3 all exist independently and v3 matches v1's seat assignments
    const v3Get = await plansHandler(
      makeAuthorizedEvent({
        method: 'GET',
        path: '/weddings/w-preview/plans/3',
        plannerId: owner,
        pathParameters: { weddingId: 'w-preview', version: '3' },
      }),
    );
    expect(v3Get.statusCode).toBe(200);
    const v3Data = JSON.parse(v3Get.body ?? '{}');
    expect(v3Data.plan.version).toBe(3);
    expect(v3Data.parentVersion).toBe(2);
    expect(v3Data.restoredFromVersion).toBe(1);
    expect(v3Data.plan.seats).toEqual(v1?.plan.seats);
    expect((await repo.getPlanVersion('w-preview', 2))?.plan.seats['late-preview-1']).toBeDefined();
  });
});
