import type {
  Guest,
  HallZone,
  InputValidationIssue,
  InputValidationResult,
  SeatingTable,
} from '../domain/types';

/**
 * Strictly validates external solver inputs at system boundaries so malformed,
 * inconsistent, or non-finite values are reported explicitly rather than
 * silently accepted.
 */
export function validateSolverInputs(
  guests: readonly Guest[],
  tables: readonly SeatingTable[],
  zones: readonly HallZone[],
  atHour: number,
): InputValidationResult {
  const errors: InputValidationIssue[] = [];
  const warnings: InputValidationIssue[] = [];

  if (!Number.isFinite(atHour) || atHour < 0 || atHour > 24) {
    errors.push({
      code: 'INVALID_HOUR',
      severity: 'error',
      message: `Evaluation hour must be a finite number between 0 and 24 (received ${String(atHour)}).`,
    });
  }

  const seenGuestIds = new Set<string>();
  for (const guest of guests) {
    if (!guest.id || guest.id.trim().length === 0) {
      errors.push({
        code: 'EMPTY_GUEST_ID',
        severity: 'error',
        message: `Guest "${guest.name || '(unnamed)'}" has an empty ID.`,
      });
      continue;
    }
    if (seenGuestIds.has(guest.id)) {
      errors.push({
        code: 'DUPLICATE_GUEST_ID',
        severity: 'error',
        entityId: guest.id,
        message: `Duplicate guest ID "${guest.id}" detected in roster.`,
      });
    } else {
      seenGuestIds.add(guest.id);
    }
  }

  const seenTableIds = new Set<string>();
  for (const table of tables) {
    if (!table.id || table.id.trim().length === 0) {
      errors.push({
        code: 'EMPTY_TABLE_ID',
        severity: 'error',
        message: 'A seating table has an empty ID.',
      });
      continue;
    }
    if (seenTableIds.has(table.id)) {
      errors.push({
        code: 'DUPLICATE_TABLE_ID',
        severity: 'error',
        entityId: table.id,
        message: `Duplicate table ID "${table.id}" detected in hall layout.`,
      });
    } else {
      seenTableIds.add(table.id);
    }

    if (!Number.isInteger(table.capacity) || table.capacity <= 0) {
      errors.push({
        code: 'INVALID_CAPACITY',
        severity: 'error',
        entityId: table.id,
        message: `Table "${table.id}" has invalid capacity ${String(table.capacity)} (must be a positive integer).`,
      });
    }

    if (!Number.isFinite(table.x) || !Number.isFinite(table.y)) {
      errors.push({
        code: 'INVALID_COORDINATE',
        severity: 'error',
        entityId: table.id,
        message: `Table "${table.id}" has non-finite coordinates (${String(table.x)}, ${String(table.y)}).`,
      });
    }
  }

  for (const zone of zones) {
    if (!Number.isFinite(zone.strength) || zone.strength < 0) {
      errors.push({
        code: 'INVALID_ZONE',
        severity: 'error',
        entityId: zone.id,
        message: `Zone "${zone.id}" has invalid strength ${String(zone.strength)}.`,
      });
    }
    if (zone.kind === 'heater' && !zone.point) {
      warnings.push({
        code: 'INVALID_ZONE',
        severity: 'warning',
        entityId: zone.id,
        message: `Heater zone "${zone.id}" has no point coordinates configured and will not contribute warmth.`,
      });
    }
    if (
      zone.point &&
      (!Number.isFinite(zone.point.x) || !Number.isFinite(zone.point.y))
    ) {
      errors.push({
        code: 'INVALID_COORDINATE',
        severity: 'error',
        entityId: zone.id,
        message: `Zone "${zone.id}" has non-finite point coordinates.`,
      });
    }
    if (zone.polygon) {
      if (zone.polygon.length > 0 && zone.polygon.length < 3) {
        errors.push({
          code: 'INVALID_ZONE',
          severity: 'error',
          entityId: zone.id,
          message: `Zone "${zone.id}" polygon must have at least 3 vertices (found ${zone.polygon.length}).`,
        });
      }
      for (const pt of zone.polygon) {
        if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
          errors.push({
            code: 'INVALID_COORDINATE',
            severity: 'error',
            entityId: zone.id,
            message: `Zone "${zone.id}" contains non-finite polygon coordinates.`,
          });
          break;
        }
      }
    }
  }

  // Relationship integrity checks (dangling refs, self-refs, contradictions)
  const keepApartPairs = new Set<string>();
  const keepClosePairs = new Set<string>();

  for (const guest of guests) {
    for (const targetId of guest.keepApart) {
      if (targetId === guest.id) {
        warnings.push({
          code: 'SELF_REFERENCE',
          severity: 'warning',
          entityId: guest.id,
          message: `Guest "${guest.name}" (${guest.id}) lists themselves in keepApart; self-reference ignored.`,
        });
        continue;
      }
      if (!seenGuestIds.has(targetId)) {
        warnings.push({
          code: 'DANGLING_GUEST_REF',
          severity: 'warning',
          entityId: guest.id,
          message: `Guest "${guest.name}" (${guest.id}) references unknown guest "${targetId}" in keepApart.`,
        });
        continue;
      }
      const key =
        guest.id < targetId ? `${guest.id}|${targetId}` : `${targetId}|${guest.id}`;
      keepApartPairs.add(key);
    }

    for (const targetId of guest.keepClose) {
      if (targetId === guest.id) {
        warnings.push({
          code: 'SELF_REFERENCE',
          severity: 'warning',
          entityId: guest.id,
          message: `Guest "${guest.name}" (${guest.id}) lists themselves in keepClose; self-reference ignored.`,
        });
        continue;
      }
      if (!seenGuestIds.has(targetId)) {
        warnings.push({
          code: 'DANGLING_GUEST_REF',
          severity: 'warning',
          entityId: guest.id,
          message: `Guest "${guest.name}" (${guest.id}) references unknown guest "${targetId}" in keepClose.`,
        });
        continue;
      }
      const key =
        guest.id < targetId ? `${guest.id}|${targetId}` : `${targetId}|${guest.id}`;
      keepClosePairs.add(key);
    }
  }

  for (const pairKey of keepApartPairs) {
    if (keepClosePairs.has(pairKey)) {
      const [a, b] = pairKey.split('|');
      warnings.push({
        code: 'CONTRADICTORY_RELATIONSHIP',
        severity: 'warning',
        entityId: a,
        message: `Guests "${a}" and "${b}" are marked both keepApart (hard) and keepClose (soft); hard keepApart takes precedence.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
