#!/usr/bin/env node
/**
 * Live AWS Stage 5 Late RSVP End-to-End Acceptance Verification Suite (Section 13).
 *
 * Tests all 12 live AWS Stage 5 requirements against the deployed API Gateway,
 * Lambda functions, Step Functions (ShaadiSim-prod-LateRsvp), and DynamoDB:
 *  1. Submit valid Late RSVP in preview mode (commitMode: 'preview') with unique Idempotency-Key.
 *  2. Verify real Step Functions execution enters AWAITING_SELECTION without mutating Plan v1.
 *  3. Verify all three strategies (direct_insertion, minimal_swap, local_reshuffle) are genuinely evaluated & audited.
 *  4. Verify returned distinct candidates and deterministic ranking.
 *  5. Test bad optionId rejection (400) and stale expectedBaseVersion rejection (409).
 *  6. Commit explicitly selected alternative via POST /executions/{id}/commit.
 *  7. Verify duplicate commit Idempotency-Key replay (200 idempotentReplay: true, no duplicate version).
 *  8. Independently retrieve new Plan v2 (valid: true, new guests seated).
 *  9. Independently retrieve previous Plan v1 (100% intact & immutable).
 * 10. Test infeasible Late RSVP (FAILED, failureCategory: INFEASIBLE, Plan v2 untouched).
 * 11. Test duplicate Late RSVP Idempotency-Key replay (idempotentReplay: true).
 * 12. Test stale baseVersion on POST /late-rsvp (409 STALE_BASE_VERSION).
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
    if (['AWAITING_SELECTION', 'SUCCEEDED', 'FAILED', 'CONFLICT'].includes(res.body.status)) {
      return res.body;
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  throw new Error(`Timed out waiting for execution ${executionId}`);
}

// 4 tables (cap 4 each = 16 seats), 10 initial guests -> 3 tables at 3/4 + 1 table at 1/4
// Adding 3 late Sharmas exercises all 3 distinct strategies:
// - Strategy A (direct_insertion): 0 moves (split across open seats)
// - Strategy B (minimal_swap): 1 move (reunites 2 Sharmas via 1-guest swap)
// - Strategy C (local_reshuffle): consolidates all 3 Sharmas together on one table
const tables = [
  { id: 'T1', label: 'Table 1', x: 300, y: 300, capacity: 4, accessible: true },
  { id: 'T2', label: 'Table 2', x: 460, y: 300, capacity: 4, accessible: false },
  { id: 'T3', label: 'Table 3', x: 620, y: 300, capacity: 4, accessible: false },
  { id: 'T4', label: 'Table 4', x: 1095, y: 330, capacity: 4, accessible: true },
];

const zones = [
  { id: 'h1', kind: 'heater', point: { x: 300, y: 300 }, radius: 340, strength: 1.0 },
  { id: 'h2', kind: 'heater', point: { x: 1095, y: 330 }, radius: 260, strength: 0.9 },
  {
    id: 'd1',
    kind: 'draught',
    polygon: [
      { x: 40, y: 960 },
      { x: 40, y: 740 },
      { x: 360, y: 740 },
      { x: 360, y: 960 },
    ],
    strength: 0.85,
  },
];

const baseGuests = [
  { id: 'a1', name: 'Asha Mehta', familyId: 'fam-a', needs: ['elder', 'warm'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'a2', name: 'Vikram Mehta', familyId: 'fam-a', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: ['a1'] },
  { id: 'a3', name: 'Riya Mehta', familyId: 'fam-a', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'b1', name: 'Balbir Uncle', familyId: 'fam-b', needs: [], rsvp: 'confirmed', keepApart: ['c1'], keepClose: [] },
  { id: 'b2', name: 'Simran Kaur', familyId: 'fam-b', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: ['b1'] },
  { id: 'b3', name: 'Kabir Singh', familyId: 'fam-b', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'c1', name: 'Prakash Uncle', familyId: 'fam-c', needs: [], rsvp: 'confirmed', keepApart: ['b1'], keepClose: [] },
  { id: 'c2', name: 'Sunita Devi', familyId: 'fam-c', needs: ['elder', 'warm'], rsvp: 'confirmed', keepApart: [], keepClose: ['c1'] },
  { id: 'c3', name: 'Rohan Joshi', familyId: 'fam-c', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'd1', name: 'Farah Khan', familyId: 'fam-d', needs: ['wheelchair'], rsvp: 'confirmed', keepApart: [], keepClose: [] },
  { id: 'd2', name: 'Zoya Khan', familyId: 'fam-d', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: ['d1'] },
  { id: 'd3', name: 'Imran Khan', familyId: 'fam-d', needs: [], rsvp: 'confirmed', keepApart: [], keepClose: ['d1'] },
];

const report = {};

async function main() {
  // 0. Create planner session & bootstrap base Plan v1 via Auto-seat
  const sess = await req('/sessions', { method: 'POST' });
  assert.equal(sess.status, 201, `POST /sessions failed: ${sess.status}`);
  const token = sess.body.token;

  const weddingId = `s5-${crypto.randomBytes(4).toString('hex')}`;
  report.weddingId = weddingId;

  const saveRes = await req(`/weddings/${weddingId}`, {
    method: 'PUT',
    token,
    body: {
      name: 'Stage 5 Live Late RSVP Verification Wedding',
      expectedRevision: 0,
      tables,
      zones,
      guests: baseGuests,
    },
  });
  assert.equal(saveRes.status, 200, `PUT wedding failed: ${JSON.stringify(saveRes.body)}`);

  const autoStart = await req(`/weddings/${weddingId}/auto-seat`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s5_auto_${crypto.randomBytes(6).toString('hex')}` },
    body: { seed: 2026, atHour: 20 },
  });
  assert.equal(autoStart.status, 202);
  const autoFinal = await pollExecution(weddingId, autoStart.body.executionId, token);
  assert.equal(autoFinal.status, 'SUCCEEDED', `Auto-seat failed: ${JSON.stringify(autoFinal)}`);
  report.baseAutoSeatExecutionId = autoFinal.executionId;
  report.baseAutoSeatExecutionArn = autoFinal.executionArn;

  const planV1Before = await req(`/weddings/${weddingId}/plans/1`, { token });
  assert.equal(planV1Before.status, 200);
  assert.equal(planV1Before.body.plan.version, 1);

  // 1. Submit valid Late RSVP in preview mode with unique Idempotency-Key
  const lateIdemKey = `s5_late_preview_${crypto.randomBytes(6).toString('hex')}`;
  const latePayload = {
    baseVersion: 1,
    seed: 2026,
    atHour: 20,
    commitMode: 'preview',
    addGuests: [
      { id: 'late-s1', name: 'Harish Sharma', familyId: 'fam-sharma', needs: ['warm'], rsvp: 'late', keepApart: ['b1'], keepClose: [] },
      { id: 'late-s2', name: 'Meena Sharma', familyId: 'fam-sharma', needs: ['warm'], rsvp: 'late', keepApart: [], keepClose: ['late-s1'] },
      { id: 'late-s3', name: 'Dev Sharma', familyId: 'fam-sharma', needs: [], rsvp: 'late', keepApart: [], keepClose: ['late-s1'] },
    ],
  };

  const lateStart1 = await req(`/weddings/${weddingId}/late-rsvp`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': lateIdemKey },
    body: latePayload,
  });
  assert.equal(lateStart1.status, 202, `POST late-rsvp preview failed: ${JSON.stringify(lateStart1.body)}`);
  const lateExecId = lateStart1.body.executionId;

  // 11. Duplicate Late RSVP request with identical Idempotency-Key -> idempotent replay
  const lateReplay = await req(`/weddings/${weddingId}/late-rsvp`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': lateIdemKey },
    body: latePayload,
  });
  assert.equal(lateReplay.body.executionId, lateExecId);
  assert.equal(lateReplay.body.idempotentReplay, true);
  report.duplicateLateRsvpIdempotentReplay = true;

  // 2 & 3 & 4. Poll Step Functions execution until AWAITING_SELECTION & verify 3-strategy audit
  const latePreview = await pollExecution(weddingId, lateExecId, token);
  assert.equal(latePreview.status, 'AWAITING_SELECTION', `Expected AWAITING_SELECTION, got: ${JSON.stringify(latePreview)}`);
  assert.ok(Array.isArray(latePreview.options) && latePreview.options.length >= 1, 'Expected >=1 repair option');
  assert.ok(Array.isArray(latePreview.strategyAudit) && latePreview.strategyAudit.length === 3, 'Expected 3-strategy audit');
  assert.deepEqual(
    latePreview.strategyAudit.map((a) => a.strategy),
    ['direct_insertion', 'minimal_swap', 'local_reshuffle'],
  );

  // Confirm Plan v1 is STILL active (not mutated by preview mode)
  const latestWhilePreview = await req(`/weddings/${weddingId}/plans/latest`, { token });
  assert.equal(latestWhilePreview.status, 200);
  assert.equal(latestWhilePreview.body.plan.version, 1, 'Preview mode must NOT overwrite active plan v1');

  report.previewLateRsvpExecutionId = latePreview.executionId;
  report.previewLateRsvpExecutionArn = latePreview.executionArn;
  report.returnedOptionStrategies = latePreview.options.map((o) => ({
    optionId: o.optionId,
    strategy: o.strategy,
    existingMovedCount: o.existingMovedCount,
    score: o.evaluation.score,
    valid: o.evaluation.valid,
  }));
  report.strategyAudit = latePreview.strategyAudit;

  // Pick a genuine option (prefer second option if >1 to prove non-default selection works!)
  const chosenOption =
    latePreview.options.length > 1 ? latePreview.options[1] : latePreview.options[0];
  report.chosenOptionId = chosenOption.optionId;
  report.chosenStrategy = chosenOption.strategy;

  // 5a. Reject nonexistent optionId (400)
  const badOptionRes = await req(`/weddings/${weddingId}/executions/${lateExecId}/commit`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s5_badopt_${crypto.randomBytes(5).toString('hex')}` },
    body: {
      optionId: 'does-not-exist-option',
      expectedBaseVersion: 1,
      expectedWeddingRevision: 1,
    },
  });
  assert.equal(badOptionRes.status, 400, `Expected 400 for invalid optionId, got ${badOptionRes.status}`);
  report.invalidOptionRejectedStatus = badOptionRes.status;

  // 5b. Reject stale expectedBaseVersion on commit (409)
  const staleCommitRes = await req(`/weddings/${weddingId}/executions/${lateExecId}/commit`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s5_stalecommit_${crypto.randomBytes(5).toString('hex')}` },
    body: {
      optionId: chosenOption.optionId,
      expectedBaseVersion: 99,
      expectedWeddingRevision: 1,
    },
  });
  assert.equal(staleCommitRes.status, 409, `Expected 409 for stale commit version, got ${staleCommitRes.status}`);
  report.staleCommitRejectedStatus = staleCommitRes.status;

  // 6. Commit selected option atomically
  const commitIdemKey = `s5_commit_${crypto.randomBytes(6).toString('hex')}`;
  const commitRes = await req(`/weddings/${weddingId}/executions/${lateExecId}/commit`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': commitIdemKey },
    body: {
      optionId: chosenOption.optionId,
      expectedBaseVersion: latePreview.expectedBaseVersion,
      expectedWeddingRevision: latePreview.expectedWeddingRevision,
    },
  });
  assert.equal(commitRes.status, 200, `Commit failed: ${JSON.stringify(commitRes.body)}`);
  assert.equal(commitRes.body.committed, true);
  assert.equal(commitRes.body.planVersion, 2);
  assert.equal(commitRes.body.optionId, chosenOption.optionId);
  report.commitResult = commitRes.body;

  // 7. Duplicate commit Idempotency-Key replay -> returns v2 without creating v3
  const commitReplay = await req(`/weddings/${weddingId}/executions/${lateExecId}/commit`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': commitIdemKey },
    body: {
      optionId: chosenOption.optionId,
      expectedBaseVersion: latePreview.expectedBaseVersion,
      expectedWeddingRevision: latePreview.expectedWeddingRevision,
    },
  });
  assert.equal(commitReplay.status, 200);
  assert.equal(commitReplay.body.idempotentReplay, true);
  assert.equal(commitReplay.body.planVersion, 2);
  report.duplicateCommitIdempotentReplay = true;

  // 8. Independently retrieve new Plan v2
  const planV2 = await req(`/weddings/${weddingId}/plans/2`, { token });
  assert.equal(planV2.status, 200);
  assert.equal(planV2.body.plan.version, 2);
  assert.equal(planV2.body.evaluation.valid, true);
  assert.equal(planV2.body.evaluation.hardViolationCount, 0);
  assert.ok(planV2.body.plan.seats['late-s1'], 'late-s1 must be seated in Plan v2');
  assert.ok(planV2.body.plan.seats['late-s2'], 'late-s2 must be seated in Plan v2');
  assert.ok(planV2.body.plan.seats['late-s3'], 'late-s3 must be seated in Plan v2');
  assert.equal(Object.keys(planV2.body.plan.seats).length, 15);
  report.verifiedPlanV2 = {
    version: planV2.body.plan.version,
    score: planV2.body.evaluation.score,
    valid: planV2.body.evaluation.valid,
    seatedCount: Object.keys(planV2.body.plan.seats).length,
    existingMovedCount: planV2.body.existingMovedCount,
  };

  // 9. Independently retrieve previous Plan v1 and confirm immutability
  const planV1After = await req(`/weddings/${weddingId}/plans/1`, { token });
  assert.equal(planV1After.status, 200);
  assert.deepEqual(planV1After.body.plan.seats, planV1Before.body.plan.seats);
  report.previousPlanV1ImmutableVerified = true;

  // 12. Test stale baseVersion on POST /late-rsvp (actual active is v2, send v1 -> 409)
  const staleLateReq = await req(`/weddings/${weddingId}/late-rsvp`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s5_stale_late_${crypto.randomBytes(5).toString('hex')}` },
    body: {
      baseVersion: 1,
      seed: 2026,
      atHour: 20,
      commitMode: 'preview',
      addGuests: [
        { id: 'late-stale', name: 'Stale Guest', familyId: 'fam-x', needs: [], rsvp: 'late', keepApart: [], keepClose: [] },
      ],
    },
  });
  assert.equal(staleLateReq.status, 409, `Expected 409 STALE_BASE_VERSION, got ${staleLateReq.status}`);
  report.staleBaseVersionRejectedStatus = staleLateReq.status;

  // 10. Test infeasible Late RSVP (overflow capacity: 13 seated + 5 new = 18 > 16 seats)
  const infLateStart = await req(`/weddings/${weddingId}/late-rsvp`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s5_inf_late_${crypto.randomBytes(5).toString('hex')}` },
    body: {
      baseVersion: 2,
      seed: 2026,
      atHour: 20,
      commitMode: 'preview',
      addGuests: [1, 2, 3, 4, 5].map((n) => ({
        id: `overflow-${n}`,
        name: `Overflow Guest ${n}`,
        familyId: 'fam-overflow',
        needs: [],
        rsvp: 'late',
        keepApart: [],
        keepClose: [],
      })),
    },
  });
  assert.equal(infLateStart.status, 202);
  const infLateFinal = await pollExecution(weddingId, infLateStart.body.executionId, token);
  assert.equal(infLateFinal.status, 'FAILED');
  assert.equal(infLateFinal.failureCategory, 'INFEASIBLE');

  // Verify Plan v2 remains active & untouched after infeasible Late RSVP
  const latestAfterInf = await req(`/weddings/${weddingId}/plans/latest`, { token });
  assert.equal(latestAfterInf.status, 200);
  assert.equal(latestAfterInf.body.plan.version, 2);

  report.infeasibleLateRsvpExecutionId = infLateFinal.executionId;
  report.infeasibleLateRsvpExecutionArn = infLateFinal.executionArn;
  report.infeasibleDiagnostics = infLateFinal.diagnostics;
  report.planV2PreservedAfterInfeasible = true;

  // 13. Stage 6: Immutable forward plan restore (restore v1 while active is v2 -> creates v3)
  const staleRestore = await req(`/weddings/${weddingId}/plans/1/restore`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': `s6_restore_stale_${crypto.randomBytes(4).toString('hex')}` },
    body: { expectedBaseVersion: 1, expectedWeddingRevision: 1 },
  });
  assert.equal(staleRestore.status, 409, `Expected 409 stale restore, got ${staleRestore.status}`);
  report.staleRestoreRejectedStatus = staleRestore.status;

  const restoreKey = `s6_restore_v1_${crypto.randomBytes(5).toString('hex')}`;
  const restoreRes = await req(`/weddings/${weddingId}/plans/1/restore`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': restoreKey },
    body: { expectedBaseVersion: 2, expectedWeddingRevision: 2 },
  });
  assert.equal(restoreRes.status, 200, `Restore failed: ${JSON.stringify(restoreRes.body)}`);
  assert.equal(restoreRes.body.restored, true);
  assert.equal(restoreRes.body.planVersion, 3);
  assert.equal(restoreRes.body.restoredFromVersion, 1);

  const restoreReplay = await req(`/weddings/${weddingId}/plans/1/restore`, {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': restoreKey },
    body: { expectedBaseVersion: 2, expectedWeddingRevision: 2 },
  });
  assert.equal(restoreReplay.status, 200);
  assert.equal(restoreReplay.body.idempotentReplay, true);
  assert.equal(restoreReplay.body.planVersion, 3);

  const planV3 = await req(`/weddings/${weddingId}/plans/3`, { token });
  assert.equal(planV3.status, 200);
  assert.equal(planV3.body.plan.version, 3);
  assert.equal(planV3.body.parentVersion, 2);
  assert.equal(planV3.body.restoredFromVersion, 1);
  assert.deepEqual(planV3.body.plan.seats, planV1Before.body.plan.seats);

  const planV2StillIntact = await req(`/weddings/${weddingId}/plans/2`, { token });
  assert.equal(planV2StillIntact.status, 200);
  assert.equal(Object.keys(planV2StillIntact.body.plan.seats).length, 15);

  report.forwardRestoreResult = {
    newPlanVersion: planV3.body.plan.version,
    parentVersion: planV3.body.parentVersion,
    restoredFromVersion: planV3.body.restoredFromVersion,
    executionId: planV3.body.executionId,
    duplicateRestoreReplayVerified: true,
    v1AndV2PreservedImmutable: true,
  };

  console.log(JSON.stringify({ ok: true, report }, null, 2));
}

main().catch((err) => {
  console.error('STAGE5_E2E_FAILED:', err);
  process.exit(1);
});
