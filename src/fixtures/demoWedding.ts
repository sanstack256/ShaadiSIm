import type {
  Guest,
  GuestNeed,
  HallZone,
  SeatingPlan,
  SeatingTable,
} from '../../shared/domain/types';
import { createPrng, solveSeating } from '../../shared/solver';

export const DEMO_WEDDING_SEED = 2026;
export const DEMO_DEFAULT_HOUR = 20; // 8 PM

export type FamilyBadgeShape = 'circle' | 'square' | 'triangle' | 'diamond';

export interface FamilyMeta {
  readonly id: string;
  readonly name: string;
  readonly shape: FamilyBadgeShape;
  readonly tint: 'blush' | 'ice' | 'cream';
}

export interface DemoWeddingFixture {
  readonly isSampleDemo: true;
  readonly fixtureLabel: string;
  readonly seed: number;
  readonly defaultHour: number;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly guests: readonly Guest[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly initialPlan: SeatingPlan;
  readonly signatureGuestIds: {
    readonly kamlaDadi: string;
    readonly balbirUncle: string;
    readonly prakashUncle: string;
    readonly farah: string;
    readonly lateSharmaIds: readonly string[];
  };
}

export const VENUE_COLUMN_CENTERS = [
  230, 380, 530, 680, 920, 1070, 1220, 1370,
] as const;

export const VENUE_ROW_CENTERS = [260, 400, 540, 680, 820] as const;

export const VENUE_AISLE_BOUNDS = {
  xStart: 680,
  xEnd: 920,
  yStart: 185,
  yEnd: 945,
} as const;

export const VENUE_DOOR_POINT = { x: 60, y: 930 } as const;
export const VENUE_OPEN_SIDE_X = 1560;

export const VENUE_HEATER_POINTS = [
  { id: 'heater-nw', x: 305, y: 330 },
  { id: 'heater-ne', x: 1095, y: 330 },
  { id: 'heater-sw', x: 305, y: 750 },
  { id: 'heater-se', x: 1095, y: 750 },
] as const;

/**
 * Generates the 40-table (400-seat) winter wedding hall layout matching the
 * exact coordinates specified in the ShaadiSim venue specification.
 */
export function createDemoVenue(): {
  tables: readonly SeatingTable[];
  zones: readonly HallZone[];
} {
  const tables: SeatingTable[] = [];
  let tableNum = 1;

  for (let row = 0; row < VENUE_ROW_CENTERS.length; row += 1) {
    for (let col = 0; col < VENUE_COLUMN_CENTERS.length; col += 1) {
      const x = VENUE_COLUMN_CENTERS[col] ?? 230;
      const y = VENUE_ROW_CENTERS[row] ?? 260;
      // 6 tables bordering the central aisle (cols 3 & 4, rows 0..2) are wheelchair accessible
      const accessible = (col === 3 || col === 4) && row < 3;
      tables.push({
        id: `T${tableNum}`,
        label: `Table ${tableNum}`,
        x,
        y,
        capacity: 10,
        accessible,
      });
      tableNum += 1;
    }
  }

  const zones: HallZone[] = [
    ...VENUE_HEATER_POINTS.map((heater, idx) => ({
      id: heater.id,
      kind: 'heater' as const,
      point: { x: heater.x, y: heater.y },
      radius: 265,
      strength: idx < 2 ? 1.0 : 0.92,
      schedule: [
        { fromHour: 19, toHour: 20, strength: idx < 2 ? 0.72 : 0.65 },
        { fromHour: 20, toHour: 22, strength: idx < 2 ? 1.0 : 0.92 },
        { fromHour: 22, toHour: 24, strength: idx < 2 ? 0.88 : 0.75 },
      ],
    })),
    {
      id: 'draught-entrance',
      kind: 'draught',
      polygon: [
        { x: 40, y: 960 },
        { x: 40, y: 615 },
        { x: 455, y: 635 },
        { x: 455, y: 960 },
      ],
      strength: 0.85,
      schedule: [
        { fromHour: 19, toHour: 20, strength: 1.0 },
        { fromHour: 20, toHour: 22, strength: 0.72 },
        { fromHour: 22, toHour: 24, strength: 0.82 },
      ],
    },
    {
      id: 'draught-open-side',
      kind: 'draught',
      polygon: [
        { x: 1295, y: 185 },
        { x: VENUE_OPEN_SIDE_X, y: 185 },
        { x: VENUE_OPEN_SIDE_X, y: 930 },
        { x: 1295, y: 930 },
      ],
      strength: 0.75,
      schedule: [
        { fromHour: 19, toHour: 21, strength: 0.65 },
        { fromHour: 21, toHour: 22, strength: 0.82 },
        { fromHour: 22, toHour: 24, strength: 1.0 },
      ],
    },
    {
      id: 'aisle-central',
      kind: 'aisle',
      polygon: [
        { x: VENUE_AISLE_BOUNDS.xStart, y: VENUE_AISLE_BOUNDS.yStart },
        { x: VENUE_AISLE_BOUNDS.xEnd, y: VENUE_AISLE_BOUNDS.yStart },
        { x: VENUE_AISLE_BOUNDS.xEnd, y: VENUE_AISLE_BOUNDS.yEnd },
        { x: VENUE_AISLE_BOUNDS.xStart, y: VENUE_AISLE_BOUNDS.yEnd },
      ],
      strength: 1.0,
    },
  ];

  return { tables, zones };
}

const SYNTHETIC_SURNAMES = [
  'Sharma',
  'Verma',
  'Kapoor',
  'Malhotra',
  'Bhatia',
  'Mehra',
  'Khanna',
  'Chopra',
  'Agarwal',
  'Joshi',
  'Nair',
  'Kulkarni',
  'Iyer',
  'Menon',
  'Rao',
  'Desai',
  'Patel',
  'Bansal',
  'Goel',
  'Mittal',
  'Sethi',
  'Tandon',
  'Chawla',
  'Arora',
  'Bajaj',
  'Sood',
  'Gill',
  'Vohra',
  'Sarin',
  'Bedi',
  'Dutta',
  'Sen',
  'Bose',
  'Roy',
  'Ghosh',
  'Tiwari',
  'Pandey',
  'Mishra',
  'Rastogi',
  'Saxena',
  'Jain',
  'Sinha',
  'Chauhan',
  'Thakur',
  'Srivastava',
  'Kaur',
] as const;

const SYNTHETIC_FIRST_NAMES = [
  'Aarav',
  'Ananya',
  'Rohan',
  'Priya',
  'Vikram',
  'Neha',
  'Kabir',
  'Meenakshi',
  'Siddharth',
  'Kavita',
  'Arjun',
  'Sunita',
  'Dev',
  'Pooja',
  'Nikhil',
  'Ritu',
  'Karan',
  'Sonal',
  'Aditi',
  'Manish',
  'Shreya',
  'Rajesh',
  'Nisha',
  'Tarun',
  'Geeta',
  'Deepak',
  'Smita',
  'Harsh',
  'Alka',
  'Vivek',
  'Divya',
  'Sanjay',
  'Lata',
  'Rakesh',
  'Bhavna',
  'Ashok',
  'Kiran',
  'Gaurav',
  'Seema',
  'Pranav',
] as const;

const BADGE_SHAPES: readonly FamilyBadgeShape[] = [
  'circle',
  'square',
  'triangle',
  'diamond',
];

const FAMILY_TINTS: readonly FamilyMeta['tint'][] = ['blush', 'ice', 'cream'];

let cachedDefaultFixture: DemoWeddingFixture | null = null;

/**
 * Deterministic synthetic sample wedding fixture (~388 guests across 48 families,
 * including 6 unseated/late guests ready for interactive seating).
 * Never presented as real wedding data.
 */
export function createDemoWeddingFixture(
  seed: number = DEMO_WEDDING_SEED,
): DemoWeddingFixture {
  if (seed === DEMO_WEDDING_SEED && cachedDefaultFixture) {
    return cachedDefaultFixture;
  }

  const { tables, zones } = createDemoVenue();
  const prng = createPrng(seed);

  const families: Record<string, FamilyMeta> = {
    'fam-verma-hosts': {
      id: 'fam-verma-hosts',
      name: 'Verma Hosts (Dadi)',
      shape: 'circle',
      tint: 'blush',
    },
    'fam-balbir': {
      id: 'fam-balbir',
      name: 'Balbir Uncle Family',
      shape: 'square',
      tint: 'blush',
    },
    'fam-prakash': {
      id: 'fam-prakash',
      name: 'Prakash Uncle Family',
      shape: 'triangle',
      tint: 'cream',
    },
    'fam-farah': {
      id: 'fam-farah',
      name: 'Farah & Friends',
      shape: 'diamond',
      tint: 'ice',
    },
    'fam-late-sharmas': {
      id: 'fam-late-sharmas',
      name: 'The Late Sharmas',
      shape: 'square',
      tint: 'blush',
    },
  };

  // Signature characters (deterministic IDs)
  const signatureConfirmed: Guest[] = [
    {
      id: 'kamla-dadi',
      name: 'Kamla Dadi',
      familyId: 'fam-verma-hosts',
      age: 81,
      needs: ['elder', 'warm'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['verma-host-1'],
    },
    {
      id: 'verma-host-1',
      name: 'Rekha Verma',
      familyId: 'fam-verma-hosts',
      age: 54,
      needs: ['warm'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['kamla-dadi'],
    },
    {
      id: 'verma-host-2',
      name: 'Suresh Verma',
      familyId: 'fam-verma-hosts',
      age: 57,
      needs: [],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['verma-host-1'],
    },
    {
      id: 'balbir-uncle',
      name: 'Balbir Uncle',
      familyId: 'fam-balbir',
      age: 66,
      needs: ['elder', 'warm'],
      rsvp: 'confirmed',
      keepApart: ['prakash-uncle'],
      keepClose: ['balbir-2'],
    },
    {
      id: 'balbir-2',
      name: 'Harpreet Aunty',
      familyId: 'fam-balbir',
      age: 62,
      needs: ['warm'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['balbir-uncle'],
    },
    {
      id: 'prakash-uncle',
      name: 'Prakash Uncle',
      familyId: 'fam-prakash',
      age: 68,
      needs: ['elder', 'warm'],
      rsvp: 'confirmed',
      keepApart: ['balbir-uncle'],
      keepClose: ['prakash-2'],
    },
    {
      id: 'prakash-2',
      name: 'Savita Aunty',
      familyId: 'fam-prakash',
      age: 63,
      needs: ['warm'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['prakash-uncle'],
    },
    {
      id: 'farah',
      name: 'Farah Siddiqui',
      familyId: 'fam-farah',
      age: 34,
      needs: ['wheelchair'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['farah-2'],
    },
    {
      id: 'farah-2',
      name: 'Zoya Khan',
      familyId: 'fam-farah',
      age: 32,
      needs: [],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['farah'],
    },
  ];

  // Unseated late-RSVP guests & a few unseated confirmed guests for immediate manual testing
  const unseatedGuests: Guest[] = [
    {
      id: 'late-sharma-1',
      name: 'Ramesh Sharma',
      familyId: 'fam-late-sharmas',
      age: 46,
      needs: ['warm'],
      rsvp: 'late',
      keepApart: ['balbir-uncle'],
      keepClose: ['late-sharma-2'],
    },
    {
      id: 'late-sharma-2',
      name: 'Sunita Sharma',
      familyId: 'fam-late-sharmas',
      age: 43,
      needs: ['warm'],
      rsvp: 'late',
      keepApart: [],
      keepClose: ['late-sharma-1', 'late-sharma-3'],
    },
    {
      id: 'late-sharma-3',
      name: 'Aarav Sharma',
      familyId: 'fam-late-sharmas',
      age: 9,
      needs: [],
      rsvp: 'late',
      keepApart: [],
      keepClose: ['late-sharma-2'],
    },
    {
      id: 'unseated-elder-1',
      name: 'Nani Savitri',
      familyId: 'fam-verma-hosts',
      age: 78,
      needs: ['elder', 'warm'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['kamla-dadi'],
    },
    {
      id: 'unseated-wc-1',
      name: 'Imran Mirza',
      familyId: 'fam-farah',
      age: 64,
      needs: ['wheelchair', 'elder'],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['farah'],
    },
    {
      id: 'unseated-friend-1',
      name: 'Nandini Kapoor',
      familyId: 'fam-farah',
      age: 29,
      needs: [],
      rsvp: 'confirmed',
      keepApart: [],
      keepClose: ['farah-2'],
    },
  ];

  const generatedConfirmed: Guest[] = [];
  let guestCounter = 1;
  let wheelchairCount = 1; // Farah already counted
  let elderCount = 3; // Dadi, Balbir, Prakash already counted

  // Generate up to 48 additional synthetic families (382 seated + 6 unseated = 388 total)
  const familyCount = 48;
  for (let f = 0; f < familyCount; f += 1) {
    const surname = SYNTHETIC_SURNAMES[f % SYNTHETIC_SURNAMES.length] ?? 'Guest';
    const suffix = f >= SYNTHETIC_SURNAMES.length ? ` ${Math.floor(f / SYNTHETIC_SURNAMES.length) + 1}` : '';
    const familyId = `fam-gen-${f + 1}`;
    families[familyId] = {
      id: familyId,
      name: `${surname}${suffix} Family`,
      shape: BADGE_SHAPES[f % BADGE_SHAPES.length] ?? 'circle',
      tint: FAMILY_TINTS[f % FAMILY_TINTS.length] ?? 'cream',
    };

    const size = 6 + prng.nextInt(5); // 6..10 members
    const memberIds: string[] = [];

    for (let m = 0; m < size; m += 1) {
      if (signatureConfirmed.length + generatedConfirmed.length >= 382) {
        break;
      }
      const id = `guest-${guestCounter}`;
      guestCounter += 1;
      memberIds.push(id);

      const first =
        SYNTHETIC_FIRST_NAMES[(f * 7 + m * 3) % SYNTHETIC_FIRST_NAMES.length] ??
        'Guest';
      const needs: GuestNeed[] = [];
      let age = 22 + prng.nextInt(38);

      if (m === 0 && wheelchairCount < 10 && f % 4 === 0) {
        needs.push('wheelchair');
        wheelchairCount += 1;
      } else if (m === 0 && elderCount < 44) {
        needs.push('elder', 'warm');
        age = 68 + prng.nextInt(16);
        elderCount += 1;
      } else if (m === 1 && prng.next() < 0.25) {
        needs.push('warm');
      }

      generatedConfirmed.push({
        id,
        name: `${first} ${surname}`,
        familyId,
        age,
        needs,
        rsvp: 'confirmed',
        keepApart: [],
        keepClose: m > 0 && memberIds[0] ? [memberIds[0]] : [],
      });
    }
  }

  // Add 5 additional deterministic keep-apart pairs across generated families
  const feudPairs: Array<[number, number]> = [
    [4, 42],
    [18, 95],
    [60, 140],
    [110, 210],
    [175, 290],
  ];
  for (const [idxA, idxB] of feudPairs) {
    const a = generatedConfirmed[idxA];
    const b = generatedConfirmed[idxB];
    if (a && b) {
      generatedConfirmed[idxA] = { ...a, keepApart: [...a.keepApart, b.id] };
      generatedConfirmed[idxB] = { ...b, keepApart: [...b.keepApart, a.id] };
    }
  }

  const seatedRoster = [...signatureConfirmed, ...generatedConfirmed];
  const solved = solveSeating(
    seatedRoster,
    tables,
    zones,
    seed,
    DEMO_DEFAULT_HOUR,
    1,
  );

  if (!solved.feasible || !solved.plan) {
    throw new Error('Demo wedding fixture failed to produce a valid initial plan.');
  }

  const allGuests: Guest[] = [...seatedRoster, ...unseatedGuests];

  const fixture: DemoWeddingFixture = {
    isSampleDemo: true,
    fixtureLabel: 'Synthetic Sample Wedding (Sharma-Verma · Seed 2026)',
    seed,
    defaultHour: DEMO_DEFAULT_HOUR,
    tables,
    zones,
    guests: allGuests,
    families,
    initialPlan: solved.plan,
    signatureGuestIds: {
      kamlaDadi: 'kamla-dadi',
      balbirUncle: 'balbir-uncle',
      prakashUncle: 'prakash-uncle',
      farah: 'farah',
      lateSharmaIds: ['late-sharma-1', 'late-sharma-2', 'late-sharma-3'],
    },
  };

  if (seed === DEMO_WEDDING_SEED) {
    cachedDefaultFixture = fixture;
  }

  return fixture;
}
