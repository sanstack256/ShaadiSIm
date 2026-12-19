import type { CharacterExpression, CharacterId } from '../domain/types';

export interface CharacterDefinition {
  readonly id: CharacterId;
  readonly name: string;
  readonly initials: string;
  readonly role: string;
  readonly constraintFocus: string;
  readonly accentTone: 'warm' | 'cold' | 'blush';
  readonly expressionDescriptions: Readonly<Record<CharacterExpression, string>>;
}

export interface ResolvedCharacterAsset {
  readonly src: string | null;
  readonly format: 'webp' | 'png' | null;
  readonly available: boolean;
  readonly expectedPath: string;
}

export const CHARACTER_EXPRESSIONS: readonly CharacterExpression[] = [
  'neutral',
  'worried',
  'happy',
] as const;

export const CHARACTER_MANIFEST: Readonly<Record<CharacterId, CharacterDefinition>> = {
  meera: {
    id: 'meera',
    name: 'Meera',
    initials: 'ME',
    role: 'Wedding Planner & Guide',
    constraintFocus: 'Persistent coach across story, hall, and rehearsal',
    accentTone: 'warm',
    expressionDescriptions: {
      neutral: 'Meera holding her wedding seating clipboard, ready to plan',
      worried: 'Meera looking concerned about an unresolved seating conflict',
      happy: 'Meera smiling warmly after a seating rule is satisfied',
    },
  },
  'kamla-dadi': {
    id: 'kamla-dadi',
    name: 'Kamla Dadi',
    initials: 'KD',
    role: 'Elder Guest',
    constraintFocus: 'Warmth and draught avoidance for elders',
    accentTone: 'warm',
    expressionDescriptions: {
      neutral: 'Kamla Dadi wrapped in her shawl, waiting for her seat',
      worried: 'Kamla Dadi shivering near a cold winter draught',
      happy: 'Kamla Dadi smiling comfortably near a warm heater',
    },
  },
  'balbir-uncle': {
    id: 'balbir-uncle',
    name: 'Balbir Uncle',
    initials: 'BU',
    role: 'Family Elder (Keep-Apart Pair)',
    constraintFocus: 'Must never share a table with Prakash Uncle',
    accentTone: 'blush',
    expressionDescriptions: {
      neutral: 'Balbir Uncle observing the seating arrangement',
      worried: 'Balbir Uncle frowning because Prakash Uncle is at the same table',
      happy: 'Balbir Uncle relaxed at a separate table across the hall',
    },
  },
  'prakash-uncle': {
    id: 'prakash-uncle',
    name: 'Prakash Uncle',
    initials: 'PU',
    role: 'Family Elder (Keep-Apart Pair)',
    constraintFocus: 'Must never share a table with Balbir Uncle',
    accentTone: 'blush',
    expressionDescriptions: {
      neutral: 'Prakash Uncle arriving for the winter wedding dinner',
      worried: 'Prakash Uncle tense because Balbir Uncle is too close',
      happy: 'Prakash Uncle laughing happily at his own table',
    },
  },
  'late-sharmas': {
    id: 'late-sharmas',
    name: 'The Late Sharmas',
    initials: 'LS',
    role: 'Late-RSVP Family',
    constraintFocus: 'Minimal-move plan repair when guests arrive late',
    accentTone: 'warm',
    expressionDescriptions: {
      neutral: 'The Late Sharmas standing at the hall entrance with their invite',
      worried: 'The Late Sharmas waiting in the doorway wondering where to sit',
      happy: 'The Late Sharmas seated together after a minimal-move repair',
    },
  },
  farah: {
    id: 'farah',
    name: 'Farah',
    initials: 'FA',
    role: 'Accessible Seating Guest',
    constraintFocus: 'Wheelchair clearance and unobstructed aisle routes',
    accentTone: 'cold',
    expressionDescriptions: {
      neutral: 'Farah in her wheelchair reviewing the hall aisle route',
      worried: 'Farah blocked by a chair obstructing the wheelchair aisle',
      happy: 'Farah grinning at an accessible table with a clear aisle route',
    },
  },
  chintu: {
    id: 'chintu',
    name: 'Chintu',
    initials: 'CH',
    role: 'Chaos Rehearsal Instigator',
    constraintFocus: 'Unexpected winter wedding events in the Simulator',
    accentTone: 'cold',
    expressionDescriptions: {
      neutral: 'Chintu holding a festive balloon and eyeing the hall',
      worried: 'Chintu surprised after triggering a seating surprise',
      happy: 'Chintu grinning excitedly during chaos rehearsal',
    },
  },
  'gupta-ji': {
    id: 'gupta-ji',
    name: 'Gupta ji',
    initials: 'GJ',
    role: 'Head Caterer',
    constraintFocus: 'Loading states, plate counts, and error recovery',
    accentTone: 'blush',
    expressionDescriptions: {
      neutral: 'Gupta ji methodically checking plates and table settings',
      worried: 'Gupta ji alarmed by an infeasible seating or network issue',
      happy: 'Gupta ji nodding proudly when every guest has a chair',
    },
  },
};

export const CHARACTER_LIST: readonly CharacterDefinition[] = [
  CHARACTER_MANIFEST.meera,
  CHARACTER_MANIFEST['kamla-dadi'],
  CHARACTER_MANIFEST['balbir-uncle'],
  CHARACTER_MANIFEST['prakash-uncle'],
  CHARACTER_MANIFEST['late-sharmas'],
  CHARACTER_MANIFEST.farah,
  CHARACTER_MANIFEST.chintu,
  CHARACTER_MANIFEST['gupta-ji'],
];

/**
 * Automatically discovers any supplied single-expression transparent PNG or WebP
 * illustrations placed under src/assets/characters/<characterId>/<expression>.(webp|png).
 * Composite sheets are intentionally ignored because only exact expression filenames match.
 */
const discoveredCharacterAssets: Record<string, string> = import.meta.glob(
  '../assets/characters/*/*.{webp,png}',
  {
    eager: true,
    import: 'default',
  },
);

export function getCharacterMetadata(id: CharacterId): CharacterDefinition {
  return CHARACTER_MANIFEST[id];
}

export function resolveCharacterAsset(
  id: CharacterId,
  expression: CharacterExpression,
  assetMap: Readonly<Record<string, string>> = discoveredCharacterAssets,
): ResolvedCharacterAsset {
  const webpKey = `../assets/characters/${id}/${expression}.webp`;
  const pngKey = `../assets/characters/${id}/${expression}.png`;

  const webpUrl = assetMap[webpKey];
  if (typeof webpUrl === 'string' && webpUrl.length > 0) {
    return {
      src: webpUrl,
      format: 'webp',
      available: true,
      expectedPath: `src/assets/characters/${id}/${expression}.webp`,
    };
  }

  const pngUrl = assetMap[pngKey];
  if (typeof pngUrl === 'string' && pngUrl.length > 0) {
    return {
      src: pngUrl,
      format: 'png',
      available: true,
      expectedPath: `src/assets/characters/${id}/${expression}.png`,
    };
  }

  return {
    src: null,
    format: null,
    available: false,
    expectedPath: `src/assets/characters/${id}/${expression}.webp`,
  };
}
