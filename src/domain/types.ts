export type CharacterId =
  | 'meera'
  | 'kamla-dadi'
  | 'balbir-uncle'
  | 'prakash-uncle'
  | 'late-sharmas'
  | 'farah'
  | 'chintu'
  | 'gupta-ji';

export type CharacterExpression = 'neutral' | 'worried' | 'happy';

export type AppFeedbackState = 'idle' | 'warning' | 'success';

export type GuestNeed = 'wheelchair' | 'elder' | 'warm';

export type GuestRsvpStatus = 'confirmed' | 'late';

export type GuestId = string;

export interface Guest {
  readonly id: GuestId;
  readonly name: string;
  readonly familyId: string;
  readonly age?: number;
  readonly needs: readonly GuestNeed[];
  readonly rsvp: GuestRsvpStatus;
  readonly keepApart: readonly GuestId[];
  readonly keepClose: readonly GuestId[];
}

export interface SeatingTable {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly capacity: number;
  readonly accessible: boolean;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface ZoneScheduleSlot {
  readonly fromHour: number;
  readonly toHour: number;
  readonly strength: number;
}

export interface HallZone {
  readonly id: string;
  readonly kind: 'heater' | 'draught' | 'aisle';
  readonly point?: Point2D;
  readonly polygon?: readonly Point2D[];
  readonly strength: number;
  readonly schedule?: readonly ZoneScheduleSlot[];
}

export interface SeatAssignment {
  readonly tableId: string;
  readonly seat: number;
}

export interface SeatingPlan {
  readonly seats: Readonly<Record<GuestId, SeatAssignment>>;
  readonly version: number;
}

export type JourneyStageId =
  | 'story'
  | 'hall'
  | 'auto-seat'
  | 'late-rsvp'
  | 'simulator';

export function expressionFromAppState(
  state: AppFeedbackState,
): CharacterExpression {
  switch (state) {
    case 'warning':
      return 'worried';
    case 'success':
      return 'happy';
    case 'idle':
      return 'neutral';
  }
}
