import type {
  ConflictGraph,
  ConflictGraphEdge,
  Guest,
  GuestId,
  WarmthPolicy,
} from '../domain/types';
import {
  DEFAULT_WARMTH_POLICY,
  needsWheelchair,
  requiresDraughtFreeSeat,
} from './policy';

/**
 * Builds a symmetric keep-apart adjacency map across guests.
 * Preserved for direct compatibility with existing callers.
 */
export function buildSymmetricKeepApartMap(
  guests: readonly Guest[],
): Map<GuestId, Set<GuestId>> {
  const map = new Map<GuestId, Set<GuestId>>();
  for (const guest of guests) {
    if (!map.has(guest.id)) {
      map.set(guest.id, new Set());
    }
  }
  for (const guest of guests) {
    const setA = map.get(guest.id);
    for (const otherId of guest.keepApart) {
      if (otherId === guest.id) {
        continue;
      }
      setA?.add(otherId);
      const setB = map.get(otherId);
      if (setB) {
        setB.add(guest.id);
      } else {
        map.set(otherId, new Set([guest.id]));
      }
    }
  }
  return map;
}

/**
 * Finds a deterministic greedy maximal clique lower bound within the
 * keep-apart conflict graph. Because no two vertices in a keep-apart clique
 * can share a table, `clique.length` is a mathematical lower bound on the
 * minimum number of distinct tables required.
 */
function findLargestKeepApartClique(
  nodes: readonly GuestId[],
  keepApart: ReadonlyMap<GuestId, ReadonlySet<GuestId>>,
): readonly GuestId[] {
  let bestClique: GuestId[] = [];
  const sortedByDegree = [...nodes].sort((a, b) => {
    const degDiff = (keepApart.get(b)?.size ?? 0) - (keepApart.get(a)?.size ?? 0);
    return degDiff !== 0 ? degDiff : a.localeCompare(b);
  });

  for (const start of sortedByDegree) {
    const startNeighbors = keepApart.get(start);
    if (!startNeighbors || startNeighbors.size + 1 <= bestClique.length) {
      continue;
    }

    const clique: GuestId[] = [start];
    const candidates = [...startNeighbors].sort((a, b) => {
      const degDiff = (keepApart.get(b)?.size ?? 0) - (keepApart.get(a)?.size ?? 0);
      return degDiff !== 0 ? degDiff : a.localeCompare(b);
    });

    for (const cand of candidates) {
      const candNeighbors = keepApart.get(cand);
      if (!candNeighbors) continue;
      if (clique.every((member) => candNeighbors.has(member))) {
        clique.push(cand);
      }
    }

    if (clique.length > bestClique.length) {
      bestClique = clique;
    }
  }

  return bestClique.sort();
}

/**
 * Builds a complete, deterministic, data-driven conflict & relationship graph
 * from the supplied guest roster and active warmth policy.
 */
export function buildConflictGraph(
  guests: readonly Guest[],
  policy: WarmthPolicy = DEFAULT_WARMTH_POLICY,
): ConflictGraph {
  const guestIds = guests.map((g) => g.id).sort();
  const validGuestIds = new Set(guestIds);

  const keepApart = new Map<GuestId, Set<GuestId>>();
  const keepClose = new Map<GuestId, Set<GuestId>>();
  const families = new Map<string, GuestId[]>();
  const wheelchairGuestIds: GuestId[] = [];
  const mandatoryWarmthGuestIds: GuestId[] = [];
  const danglingReferences: {
    readonly sourceGuestId: GuestId;
    readonly targetGuestId: GuestId;
    readonly kind: 'keepApart' | 'keepClose';
  }[] = [];

  for (const id of guestIds) {
    keepApart.set(id, new Set());
    keepClose.set(id, new Set());
  }

  for (const guest of guests) {
    const fam = families.get(guest.familyId) ?? [];
    fam.push(guest.id);
    families.set(guest.familyId, fam);

    if (needsWheelchair(guest)) {
      wheelchairGuestIds.push(guest.id);
    }
    if (requiresDraughtFreeSeat(guest, policy)) {
      mandatoryWarmthGuestIds.push(guest.id);
    }

    for (const otherId of guest.keepApart) {
      if (otherId === guest.id) continue;
      if (!validGuestIds.has(otherId)) {
        danglingReferences.push({
          sourceGuestId: guest.id,
          targetGuestId: otherId,
          kind: 'keepApart',
        });
        continue;
      }
      keepApart.get(guest.id)?.add(otherId);
      keepApart.get(otherId)?.add(guest.id);
    }

    for (const otherId of guest.keepClose) {
      if (otherId === guest.id) continue;
      if (!validGuestIds.has(otherId)) {
        danglingReferences.push({
          sourceGuestId: guest.id,
          targetGuestId: otherId,
          kind: 'keepClose',
        });
        continue;
      }
      keepClose.get(guest.id)?.add(otherId);
      keepClose.get(otherId)?.add(guest.id);
    }
  }

  for (const [, members] of families.entries()) {
    members.sort();
  }
  wheelchairGuestIds.sort();
  mandatoryWarmthGuestIds.sort();

  const keepApartEdges: ConflictGraphEdge[] = [];
  const keepCloseEdges: ConflictGraphEdge[] = [];
  const contradictions: { readonly a: GuestId; readonly b: GuestId }[] = [];

  for (const id of guestIds) {
    const apartSet = keepApart.get(id);
    const closeSet = keepClose.get(id);

    if (apartSet) {
      for (const other of [...apartSet].sort()) {
        if (id < other) {
          keepApartEdges.push({ a: id, b: other, kind: 'keepApart' });
          if (closeSet?.has(other)) {
            contradictions.push({ a: id, b: other });
          }
        }
      }
    }

    if (closeSet) {
      for (const other of [...closeSet].sort()) {
        if (id < other) {
          keepCloseEdges.push({ a: id, b: other, kind: 'keepClose' });
        }
      }
    }
  }

  // Connected components of non-isolated keep-apart nodes
  const visited = new Set<GuestId>();
  const keepApartComponents: GuestId[][] = [];
  for (const id of guestIds) {
    if (visited.has(id)) continue;
    const neighbors = keepApart.get(id);
    if (!neighbors || neighbors.size === 0) continue;

    const component: GuestId[] = [];
    const queue: GuestId[] = [id];
    visited.add(id);

    while (queue.length > 0) {
      const curr = queue.shift();
      if (!curr) continue;
      component.push(curr);
      const currNeighbors = keepApart.get(curr);
      if (!currNeighbors) continue;
      for (const next of [...currNeighbors].sort()) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    component.sort();
    keepApartComponents.push(component);
  }

  const maxKeepApartCliqueGuests = findLargestKeepApartClique(
    guestIds,
    keepApart,
  );

  // Deterministic constrainedness score per guest (higher = place earlier)
  const constrainedScoreByGuest: Record<GuestId, number> = {};
  const wcSet = new Set(wheelchairGuestIds);
  const warmSet = new Set(mandatoryWarmthGuestIds);
  for (const id of guestIds) {
    const apartDeg = keepApart.get(id)?.size ?? 0;
    const closeDeg = keepClose.get(id)?.size ?? 0;
    constrainedScoreByGuest[id] =
      (wcSet.has(id) ? 100 : 0) +
      (warmSet.has(id) ? 50 : 0) +
      apartDeg * 18 +
      closeDeg * 2;
  }

  return {
    guestIds,
    keepApart,
    keepClose,
    families,
    keepApartEdges,
    keepCloseEdges,
    wheelchairGuestIds,
    mandatoryWarmthGuestIds,
    contradictions,
    danglingReferences,
    keepApartComponents,
    maxKeepApartCliqueLowerBound: maxKeepApartCliqueGuests.length,
    maxKeepApartCliqueGuests,
    constrainedScoreByGuest,
  };
}
