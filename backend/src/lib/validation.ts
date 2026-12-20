import type {
  Guest,
  GuestNeed,
  HallZone,
  LateRsvpCommitMode,
  SeatingTable,
} from '../../../shared/domain/types';

const VALID_NEEDS = new Set<GuestNeed>(['wheelchair', 'elder', 'warm']);
const VALID_RSVP = new Set(['confirmed', 'late']);
const VALID_ZONE_KINDS = new Set(['heater', 'draught', 'aisle']);
const ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{8,128}$/;

export interface PutWeddingBody {
  readonly name: string;
  readonly expectedRevision: number;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly guests: readonly Guest[];
}

export interface AutoSeatBody {
  readonly seed: number;
  readonly atHour: number;
}

export interface LateRsvpBody {
  readonly baseVersion: number;
  readonly addGuests: readonly Guest[];
  readonly removeGuestIds?: readonly string[];
  readonly seed: number;
  readonly atHour: number;
  readonly commitMode: LateRsvpCommitMode;
}

export interface CommitRepairBody {
  readonly optionId: string;
  readonly expectedBaseVersion: number;
  readonly expectedWeddingRevision: number;
}

export interface RestorePlanBody {
  readonly expectedBaseVersion: number;
  readonly expectedWeddingRevision: number;
}

export function isValidWeddingId(value: string | undefined): value is string {
  return typeof value === 'string' && ID_REGEX.test(value);
}

export function isValidIdempotencyKey(value: string | undefined): value is string {
  return typeof value === 'string' && IDEMPOTENCY_KEY_REGEX.test(value);
}

function validateGuest(raw: unknown, index: number): string | null {
  if (!raw || typeof raw !== 'object') {
    return `guests[${index}] must be an object.`;
  }
  const g = raw as Record<string, unknown>;
  if (typeof g.id !== 'string' || !ID_REGEX.test(g.id)) {
    return `guests[${index}].id must be 1-64 alphanumeric/hyphen/underscore chars.`;
  }
  if (typeof g.name !== 'string' || g.name.trim().length === 0 || g.name.length > 80) {
    return `guests[${index}].name must be a non-empty string up to 80 chars.`;
  }
  if (typeof g.familyId !== 'string' || !ID_REGEX.test(g.familyId)) {
    return `guests[${index}].familyId must be a valid identifier.`;
  }
  if (!Array.isArray(g.needs) || !g.needs.every((n) => VALID_NEEDS.has(n as GuestNeed))) {
    return `guests[${index}].needs contains an invalid value.`;
  }
  if (typeof g.rsvp !== 'string' || !VALID_RSVP.has(g.rsvp)) {
    return `guests[${index}].rsvp must be "confirmed" or "late".`;
  }
  if (!Array.isArray(g.keepApart) || !g.keepApart.every((id) => typeof id === 'string')) {
    return `guests[${index}].keepApart must be an array of guest IDs.`;
  }
  if (!Array.isArray(g.keepClose) || !g.keepClose.every((id) => typeof id === 'string')) {
    return `guests[${index}].keepClose must be an array of guest IDs.`;
  }
  return null;
}

function validateTable(raw: unknown, index: number): string | null {
  if (!raw || typeof raw !== 'object') {
    return `tables[${index}] must be an object.`;
  }
  const t = raw as Record<string, unknown>;
  if (typeof t.id !== 'string' || !ID_REGEX.test(t.id)) {
    return `tables[${index}].id must be a valid identifier.`;
  }
  if (typeof t.x !== 'number' || !Number.isFinite(t.x) || typeof t.y !== 'number' || !Number.isFinite(t.y)) {
    return `tables[${index}].x and y must be finite numbers.`;
  }
  if (typeof t.capacity !== 'number' || !Number.isInteger(t.capacity) || t.capacity < 1 || t.capacity > 24) {
    return `tables[${index}].capacity must be an integer between 1 and 24.`;
  }
  if (typeof t.accessible !== 'boolean') {
    return `tables[${index}].accessible must be a boolean.`;
  }
  return null;
}

function validateZone(raw: unknown, index: number): string | null {
  if (!raw || typeof raw !== 'object') {
    return `zones[${index}] must be an object.`;
  }
  const z = raw as Record<string, unknown>;
  if (typeof z.id !== 'string' || !ID_REGEX.test(z.id)) {
    return `zones[${index}].id must be a valid identifier.`;
  }
  if (typeof z.kind !== 'string' || !VALID_ZONE_KINDS.has(z.kind)) {
    return `zones[${index}].kind must be "heater", "draught", or "aisle".`;
  }
  if (typeof z.strength !== 'number' || !Number.isFinite(z.strength) || z.strength < 0 || z.strength > 2) {
    return `zones[${index}].strength must be between 0 and 2.`;
  }
  return null;
}

export function validatePutWeddingBody(
  raw: unknown,
): { ok: true; value: PutWeddingBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if ('ownerId' in obj || 'plannerId' in obj) {
    return {
      ok: false,
      error: 'Client-supplied ownerId or plannerId is not allowed.',
    };
  }
  if (typeof obj.name !== 'string' || obj.name.trim().length === 0 || obj.name.length > 120) {
    return { ok: false, error: 'name must be a non-empty string up to 120 chars.' };
  }
  const expectedRevision = obj.expectedRevision ?? 0;
  if (
    typeof expectedRevision !== 'number' ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    return { ok: false, error: 'expectedRevision must be a non-negative integer.' };
  }
  if (!Array.isArray(obj.tables) || obj.tables.length === 0 || obj.tables.length > 100) {
    return { ok: false, error: 'tables must contain between 1 and 100 tables.' };
  }
  if (!Array.isArray(obj.zones) || obj.zones.length > 60) {
    return { ok: false, error: 'zones must be an array of at most 60 zones.' };
  }
  if (!Array.isArray(obj.guests) || obj.guests.length > 600) {
    return { ok: false, error: 'guests must be an array of at most 600 guests.' };
  }

  for (let i = 0; i < obj.tables.length; i += 1) {
    const err = validateTable(obj.tables[i], i);
    if (err) return { ok: false, error: err };
  }
  for (let i = 0; i < obj.zones.length; i += 1) {
    const err = validateZone(obj.zones[i], i);
    if (err) return { ok: false, error: err };
  }

  const seenGuestIds = new Set<string>();
  for (let i = 0; i < obj.guests.length; i += 1) {
    const err = validateGuest(obj.guests[i], i);
    if (err) return { ok: false, error: err };
    const id = (obj.guests[i] as Guest).id;
    if (seenGuestIds.has(id)) {
      return { ok: false, error: `Duplicate guest id "${id}".` };
    }
    seenGuestIds.add(id);
  }

  return {
    ok: true,
    value: {
      name: obj.name.trim(),
      expectedRevision,
      tables: obj.tables as SeatingTable[],
      zones: obj.zones as HallZone[],
      guests: obj.guests as Guest[],
    },
  };
}

export function validateAutoSeatBody(
  raw: unknown,
): { ok: true; value: AutoSeatBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const seed = obj.seed;
  if (typeof seed !== 'number' || !Number.isInteger(seed)) {
    return { ok: false, error: 'seed must be an integer.' };
  }
  const atHour = obj.atHour ?? 20;
  if (typeof atHour !== 'number' || !Number.isFinite(atHour) || atHour < 0 || atHour > 24) {
    return { ok: false, error: 'atHour must be a number between 0 and 24.' };
  }
  return { ok: true, value: { seed, atHour } };
}

export function validateLateRsvpBody(
  raw: unknown,
): { ok: true; value: LateRsvpBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.baseVersion !== 'number' ||
    !Number.isInteger(obj.baseVersion) ||
    obj.baseVersion < 1
  ) {
    return { ok: false, error: 'baseVersion must be an integer >= 1.' };
  }
  if (typeof obj.seed !== 'number' || !Number.isInteger(obj.seed)) {
    return { ok: false, error: 'seed must be an integer.' };
  }
  const atHour = obj.atHour ?? 20;
  if (typeof atHour !== 'number' || !Number.isFinite(atHour) || atHour < 0 || atHour > 24) {
    return { ok: false, error: 'atHour must be a number between 0 and 24.' };
  }
  if (!Array.isArray(obj.addGuests) || obj.addGuests.length === 0 || obj.addGuests.length > 30) {
    return { ok: false, error: 'addGuests must contain between 1 and 30 late RSVP guests.' };
  }
  for (let i = 0; i < obj.addGuests.length; i += 1) {
    const err = validateGuest(obj.addGuests[i], i);
    if (err) return { ok: false, error: err };
  }
  if (obj.removeGuestIds !== undefined) {
    if (
      !Array.isArray(obj.removeGuestIds) ||
      !obj.removeGuestIds.every((id) => typeof id === 'string' && ID_REGEX.test(id))
    ) {
      return { ok: false, error: 'removeGuestIds must be an array of valid guest IDs.' };
    }
  }
  const rawCommitMode = obj.commitMode ?? 'auto';
  if (rawCommitMode !== 'auto' && rawCommitMode !== 'preview') {
    return {
      ok: false,
      error: 'commitMode must be "auto" or "preview".',
    };
  }
  return {
    ok: true,
    value: {
      baseVersion: obj.baseVersion,
      addGuests: obj.addGuests as Guest[],
      removeGuestIds: obj.removeGuestIds as string[] | undefined,
      seed: obj.seed,
      atHour,
      commitMode: rawCommitMode,
    },
  };
}

export function validateCommitRepairBody(
  raw: unknown,
): { ok: true; value: CommitRepairBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.optionId !== 'string' || !ID_REGEX.test(obj.optionId)) {
    return {
      ok: false,
      error: 'optionId must be a valid option identifier.',
    };
  }
  if (
    typeof obj.expectedBaseVersion !== 'number' ||
    !Number.isInteger(obj.expectedBaseVersion) ||
    obj.expectedBaseVersion < 1
  ) {
    return {
      ok: false,
      error: 'expectedBaseVersion must be an integer >= 1.',
    };
  }
  if (
    typeof obj.expectedWeddingRevision !== 'number' ||
    !Number.isInteger(obj.expectedWeddingRevision) ||
    obj.expectedWeddingRevision < 1
  ) {
    return {
      ok: false,
      error: 'expectedWeddingRevision must be an integer >= 1.',
    };
  }
  return {
    ok: true,
    value: {
      optionId: obj.optionId,
      expectedBaseVersion: obj.expectedBaseVersion,
      expectedWeddingRevision: obj.expectedWeddingRevision,
    },
  };
}

export function validateRestorePlanBody(
  raw: unknown,
): { ok: true; value: RestorePlanBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.expectedBaseVersion !== 'number' ||
    !Number.isInteger(obj.expectedBaseVersion) ||
    obj.expectedBaseVersion < 1
  ) {
    return {
      ok: false,
      error: 'expectedBaseVersion must be an integer >= 1.',
    };
  }
  if (
    typeof obj.expectedWeddingRevision !== 'number' ||
    !Number.isInteger(obj.expectedWeddingRevision) ||
    obj.expectedWeddingRevision < 1
  ) {
    return {
      ok: false,
      error: 'expectedWeddingRevision must be an integer >= 1.',
    };
  }
  return {
    ok: true,
    value: {
      expectedBaseVersion: obj.expectedBaseVersion,
      expectedWeddingRevision: obj.expectedWeddingRevision,
    },
  };
}
