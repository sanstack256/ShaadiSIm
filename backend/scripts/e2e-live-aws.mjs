#!/usr/bin/env node
/**
 * Live AWS End-to-End Acceptance Test Suite for ShaadiSim (Stage 4 Section 11).
 *
 * Runs strictly against a real deployed AWS API Gateway + Lambda + Step Functions + DynamoDB stack.
 * Usage:
 *   API_BASE_URL=https://<api-id>.execute-api.ap-south-1.amazonaws.com/prod \
 *   ORIGIN=https://shaadisim.amplify.app \
 *   node backend/scripts/e2e-live-aws.mjs
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const API_BASE_URL = (process.env.API_BASE_URL ?? '').replace(/\/+$/, '');
const ORIGIN = process.env.ORIGIN ?? 'https://shaadisim.amplify.app';

if (!API_BASE_URL) {
  console.error('ERROR: API_BASE_URL environment variable is required.');
  process.exit(1);
}

async function req(path, { method = 'GET', token, headers = {}, body } = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      Origin: ORIGIN,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, body: json };
}

async function pollExecution(weddingId, executionId, token) {
  for (let i = 0; i < 60; i += 1) {
    const res = await req(`/weddings/${weddingId}/executions/${executionId}`, { token });
    assert.equal(res.status, 200, `Poll expected 200, got ${res.status}`);
    if (['SUCCEEDED', 'FAILED', 'CONFLICT'].includes(res.body.status)) {
      return res.body;
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  throw new Error(`Timed out waiting for execution ${executionId}`);
}

const sampleTables = [
  { id: 'T1', label: 'Table 1', x: 305, y: 330, capacity: 4, accessible: true },
  { id: 'T2', label: 'Table 2', x: 1095, y: 330, capacity: 4, accessible: true },
  { id: 'T3', label: 'Table 3', x: 200, y: 820, capacity: 4, accessible: false },
];

const sampleZones = [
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

const sampleGuests = [
  { id: 'dadi', name: 'Kamla Dadi', familyId: 'f1', needs: ['elder', 'warm'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'farah', name: 'Farah', familyId: 'f2', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'balbir', name: 'Balbir Uncle', familyId: 'f3', needs: [], rsvp: 'confirmed', keepApart: ['prakash'], keepClose: [] },
  { id: 'prakash', name: 'Prakash Uncle', familyId: 'f4', needs: [], rsvp: 'confirmed', keepApart: ['balbir'], keepClose: [] },
  { id: 'g5', name: 'Aarav', familyId: 'f1', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: ['dadi'] },
];

const report = {};

async function main() {
  // 0. Health + CORS preflight
  const health = await req('/health');
  assert.equal(health.status, 200, 'GET /health failed');
  report.health = health.body;

  const preflight = await fetch(`${API_BASE_URL}/sessions`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Authorization,Content-Type,Idempotency-Key',
    },
  });
  assert.ok([200, 204].includes(preflight.status), `CORS preflight failed: ${preflight.status}`);
  report.corsAllowOrigin = preflight.headers.get('access-control-allow-origin');

  // 1. Unauthorized access check (401)
  const unauth = await req('/weddings/e2e-unauth-check');
  assert.equal(unauth.status, 401, `Expected 401 without token, got ${unauth.status}`);
  report.unauthorizedStatus = unauth.status;

  // 2. Create two isolated planner sessions
  const sessA = await req('/sessions', { method: 'POST' });
  assert.equal(sessA.status, 201, `POST /sessions (A) failed: ${sessA.status}`);
  const tokenA = sessA.body.token;

  const sessB = await req('/sessions', { method: 'POST' });
  assert.equal(sessB.status, 201, `POST /sessions (B) failed: ${sessB.status}`);
  const tokenB = sessB.body.token;
  report.sessionExpiresInSeconds = sessA.body.expiresInSeconds;

  // 3. Create wedding & verify cross-planner isolation (403)
  const weddingId = `e2e-${crypto.randomBytes(4).toString('hex')}`;
  const saveRes = await req(`/weddings/${weddingId}`, {
    method: 'PUT',
    token: tokenA,
    body: {
      name: 'Stage 4 E2E Synthetic Wedding',
      expectedRevision: 0,
      tables: sampleTables,
      zones: sampleZones,
      guests: sampleGuests,
    },
  });
  assert.equal(saveRes.status, 200, `PUT wedding failed: ${JSON.stringify(saveRes.body)}`);

  const crossAccess = await req(`/weddings/${weddingId}`, { token: tokenB });
  assert.equal(crossAccess.status, 403, `Expected 403 cross-planner isolation, got ${crossAccess.status}`);
  report.crossPlannerIsolationStatus = crossAccess.status;

  // 4. Submit Auto-seat & test duplicate idempotency replay
  const idemKey = `e2e_autoseat_${crypto.randomBytes(6).toString('hex')}`;
  const start1 = await req(`/weddings/${weddingId}/auto-seat`, {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemKey },
    body: { seed: 2026, atHour: 20 },
  });
  assert.equal(start1.status, 202, `POST auto-seat failed: ${JSON.stringify(start1.body)}`);

  const startReplay = await req(`/weddings/${weddingId}/auto-seat`, {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemKey },
    body: { seed: 2026, atHour: 20 },
  });
  assert.equal(startReplay.body.executionId, start1.body.executionId);
  assert.equal(startReplay.body.idempotentReplay, true);
  report.idempotentReplayVerified = true;

  // 5. Observe real Step Functions Auto-seat completion & retrieve persisted plan
  const finalExec = await pollExecution(weddingId, start1.body.executionId, tokenA);
  assert.equal(finalExec.status, 'SUCCEEDED', `Auto-seat failed: ${JSON.stringify(finalExec)}`);
  report.autoSeatExecutionId = finalExec.executionId;
  report.autoSeatExecutionArn = finalExec.executionArn;
  report.autoSeatPlanVersion = finalExec.resultPlanVersion;

  const latestPlan = await req(`/weddings/${weddingId}/plans/latest`, { token: tokenA });
  assert.equal(latestPlan.status, 200);
  assert.equal(latestPlan.body.plan.version, finalExec.resultPlanVersion);
  assert.equal(latestPlan.body.evaluation.valid, true);
  assert.equal(latestPlan.body.evaluation.hardViolationCount, 0);
  report.persistedPlanVerified = true;
  report.persistedScore = latestPlan.body.evaluation.score;

  // 5b. Live Late RSVP Step Functions workflow (verifies WfRepairRsvpFunction & version v2)
  const lateStart = await req(`/weddings/${weddingId}/late-rsvp`, {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': `e2e_late_${crypto.randomBytes(6).toString('hex')}` },
    body: {
      baseVersion: latestPlan.body.plan.version,
      seed: 2026,
      atHour: 20,
      addGuests: [
        {
          id: 'late-sharma-e2e',
          name: 'Ramesh Sharma',
          familyId: 'fam-late-e2e',
          needs: ['elder', 'warm'],
          rsvp: 'late',
          keepApart: ['balbir'],
          keepClose: [],
        },
      ],
    },
  });
  assert.equal(lateStart.status, 202, `POST late-rsvp failed: ${JSON.stringify(lateStart.body)}`);
  const lateFinal = await pollExecution(weddingId, lateStart.body.executionId, tokenA);
  assert.equal(lateFinal.status, 'SUCCEEDED', `Late RSVP failed: ${JSON.stringify(lateFinal)}`);
  const planV2 = await req(`/weddings/${weddingId}/plans/2`, { token: tokenA });
  assert.equal(planV2.status, 200);
  assert.equal(planV2.body.evaluation.valid, true);
  report.lateRsvpExecutionId = lateFinal.executionId;
  report.lateRsvpExecutionArn = lateFinal.executionArn;
  report.lateRsvpPlanVersion = planV2.body.plan.version;
  report.lateRsvpExistingMoved = planV2.body.existingMovedCount;

  // 6. Submit infeasible wedding & verify truthful structured INFEASIBLE response
  const infeasibleId = `e2e-inf-${crypto.randomBytes(4).toString('hex')}`;
  const saveInf = await req(`/weddings/${infeasibleId}`, {
    method: 'PUT',
    token: tokenA,
    body: {
      name: 'Infeasible Capacity Test',
      expectedRevision: 0,
      tables: [{ id: 'T1', label: 'Small Table', x: 305, y: 330, capacity: 2, accessible: false }],
      zones: sampleZones,
      guests: sampleGuests,
    },
  });
  assert.equal(saveInf.status, 200);

  const infStart = await req(`/weddings/${infeasibleId}/auto-seat`, {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': `e2e_inf_${crypto.randomBytes(6).toString('hex')}` },
    body: { seed: 2026, atHour: 20 },
  });
  assert.equal(infStart.status, 202);
  const infFinal = await pollExecution(infeasibleId, infStart.body.executionId, tokenA);
  assert.equal(infFinal.status, 'FAILED');
  assert.equal(infFinal.failureCategory, 'INFEASIBLE');
  report.infeasibleExecutionId = infFinal.executionId;
  report.infeasibleExecutionArn = infFinal.executionArn;
  report.infeasibleDiagnostics = infFinal.diagnostics;

  // 7. Controlled OCC revision conflict check (409)
  const conflictRes = await req(`/weddings/${weddingId}`, {
    method: 'PUT',
    token: tokenA,
    body: {
      name: 'Stale Revision Attempt',
      expectedRevision: 0, // stale (actual is 1)
      tables: sampleTables,
      zones: sampleZones,
      guests: sampleGuests,
    },
  });
  assert.equal(conflictRes.status, 409, `Expected 409 OCC conflict, got ${conflictRes.status}`);
  report.occConflictStatus = conflictRes.status;

  console.log(JSON.stringify({ ok: true, report }, null, 2));
}

main().catch((err) => {
  console.error('E2E_FAILED:', err);
  process.exit(1);
});
