import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Search,
  Flame,
  Accessibility,
  Clock,
  Swords,
  Check,
} from 'lucide-react';
import type { Guest, SeatingPlan } from '../../domain/types';
import { isElder, needsWheelchair } from '../../../shared/solver';
import type { FamilyBadgeShape, FamilyMeta } from '../../fixtures/demoWedding';
import { CharacterFigure } from '../../characters';
import { Button } from '../../components';
import { cn } from '../../utils/cn';
import './GuestPanel.css';

export type GuestFilterKey = 'elder' | 'wheelchair' | 'late' | 'unseated';

export interface GuestPanelProps {
  readonly guests: readonly Guest[];
  readonly families: Readonly<Record<string, FamilyMeta>>;
  readonly plan: SeatingPlan;
  readonly selectedGuestId: string | null;
  readonly relatedGuestIds: ReadonlySet<string>;
  readonly onSelectGuest: (guestId: string) => void;
  readonly onOpenMoveModal: (guestId: string) => void;
  readonly onDragStartGuest: (guestId: string) => void;
  readonly onDragEndGuest: () => void;
}

function shapeSymbol(shape: FamilyBadgeShape | undefined): string {
  switch (shape) {
    case 'square':
      return '■';
    case 'triangle':
      return '▲';
    case 'diamond':
      return '◆';
    default:
      return '●';
  }
}

export function GuestPanel({
  guests,
  families,
  plan,
  selectedGuestId,
  relatedGuestIds,
  onSelectGuest,
  onOpenMoveModal,
  onDragStartGuest,
  onDragEndGuest,
}: GuestPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('all');
  const [activeFilters, setActiveFilters] = useState<ReadonlySet<GuestFilterKey>>(
    () => new Set(),
  );
  const [expandedFamilies, setExpandedFamilies] = useState<ReadonlySet<string>>(
    () =>
      new Set([
        'fam-verma-hosts',
        'fam-balbir',
        'fam-prakash',
        'fam-farah',
        'fam-late-sharmas',
      ]),
  );

  const toggleFilter = (key: GuestFilterKey) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleFamily = (familyId: string) => {
    setExpandedFamilies((prev) => {
      const next = new Set(prev);
      if (next.has(familyId)) next.delete(familyId);
      else next.add(familyId);
      return next;
    });
  };

  const filterCounts = useMemo(() => {
    let elder = 0;
    let wheelchair = 0;
    let late = 0;
    let unseated = 0;
    for (const g of guests) {
      if (isElder(g)) elder += 1;
      if (needsWheelchair(g)) wheelchair += 1;
      if (g.rsvp === 'late') late += 1;
      if (!plan.seats[g.id]) unseated += 1;
    }
    return { elder, wheelchair, late, unseated };
  }, [guests, plan.seats]);

  const familyOptions = useMemo(() => {
    return Object.values(families).sort((a, b) => a.name.localeCompare(b.name));
  }, [families]);

  const filteredGroupedFamilies = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const groups = new Map<string, { meta: FamilyMeta; members: Guest[]; totalSeated: number; totalMembers: number }>();

    // First compute true totals per family
    const totals = new Map<string, { seated: number; total: number }>();
    for (const g of guests) {
      const entry = totals.get(g.familyId) ?? { seated: 0, total: 0 };
      entry.total += 1;
      if (plan.seats[g.id]) entry.seated += 1;
      totals.set(g.familyId, entry);
    }

    for (const g of guests) {
      if (selectedFamilyId !== 'all' && g.familyId !== selectedFamilyId) {
        continue;
      }
      if (query && !g.name.toLowerCase().includes(query)) {
        continue;
      }
      if (activeFilters.has('elder') && !isElder(g)) continue;
      if (activeFilters.has('wheelchair') && !needsWheelchair(g)) continue;
      if (activeFilters.has('late') && g.rsvp !== 'late') continue;
      if (activeFilters.has('unseated') && Boolean(plan.seats[g.id])) continue;

      const meta = families[g.familyId] ?? {
        id: g.familyId,
        name: g.familyId,
        shape: 'circle' as const,
        tint: 'cream' as const,
      };
      const existing = groups.get(g.familyId);
      if (existing) {
        existing.members.push(g);
      } else {
        const famTotals = totals.get(g.familyId) ?? { seated: 0, total: 0 };
        groups.set(g.familyId, {
          meta,
          members: [g],
          totalSeated: famTotals.seated,
          totalMembers: famTotals.total,
        });
      }
    }

    return [...groups.values()];
  }, [guests, families, plan.seats, searchQuery, selectedFamilyId, activeFilters]);

  const isFiltering =
    searchQuery.trim().length > 0 ||
    selectedFamilyId !== 'all' ||
    activeFilters.size > 0;

  const waiting = filteredGroupedFamilies.flatMap((group) => group.members.filter((guest) => !plan.seats[guest.id]));

  const renderGuest = (guest: Guest) => {
      const seat = plan.seats[guest.id];
      const isSelected = guest.id === selectedGuestId;
      const isRelated = relatedGuestIds.has(guest.id);

      return (
        <li
          key={guest.id}
          draggable
          data-guest-row={guest.id}
          onDragStart={(event) => {
            event.dataTransfer.setData('text/plain', guest.id);
            event.dataTransfer.effectAllowed = 'move';
            onDragStartGuest(guest.id);
          }}
          onDragEnd={() => onDragEndGuest()}
          className={cn(
            'guest-row',
            isSelected && 'guest-row--selected',
            isRelated && 'guest-row--related',
          )}
        >
          <span className="guest-row__avatar" aria-hidden="true">
            {guest.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}
          </span>

          <button
            type="button"
            className="guest-row__select-btn"
            onClick={() => onSelectGuest(guest.id)}
            aria-pressed={isSelected}
          >
            <span className="guest-row__name">
              <span>{guest.name}</span>
            </span>
            <span className="guest-row__meta">
              <span className="guest-row__tag">
                {seat ? `${seat.tableId} · S${seat.seat}` : 'Unseated'}
              </span>
              {isElder(guest) && (
                <span className="guest-row__tag guest-row__tag--elder" title="Elder">
                  <Flame size={16} aria-hidden="true" /><span className="sr-only">Elder</span>
                </span>
              )}
              {needsWheelchair(guest) && (
                <span className="guest-row__tag guest-row__tag--wc" title="Wheelchair">
                  <Accessibility size={16} aria-hidden="true" /><span className="sr-only">Wheelchair</span>
                </span>
              )}
              {guest.rsvp === 'late' && (
                <span className="guest-row__tag guest-row__tag--late" title="Late RSVP">
                  <Clock size={16} aria-hidden="true" /><span className="sr-only">Late RSVP</span>
                </span>
              )}
              {guest.keepApart.length > 0 && (
                <span className="guest-row__tag guest-row__tag--feud" title="Keep apart">
                  <Swords size={16} aria-hidden="true" /><span className="sr-only">Keep apart</span>
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            className="guest-row__move-btn"
            aria-label={`Move ${guest.name} to a table`}
            onClick={() => onOpenMoveModal(guest.id)}
          >
            <ArrowRightLeft size={14} aria-hidden="true" />
          </button>
          <GripVertical size={16} className="guest-row__handle" aria-hidden="true" />
        </li>
      );
  };

  return (
    <div className="guest-panel">
      <h2>Guests</h2>
      {/* Search by guest name */}
      <div className="guest-panel__search">
        <Search size={15} className="guest-panel__search-icon" aria-hidden="true" />
        <input
          type="search"
          className="guest-panel__input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search guests by name..."
          aria-label="Search guests by name"
        />
      </div>

      {/* Filter by family */}
      <select
        className="guest-panel__select"
        value={selectedFamilyId}
        onChange={(e) => setSelectedFamilyId(e.target.value)}
        aria-label="Filter by family"
      >
        <option value="all">All families ({familyOptions.length})</option>
        {familyOptions.map((fam) => (
          <option key={fam.id} value={fam.id}>
            {fam.name}
          </option>
        ))}
      </select>

      {/* Constraint filter chips */}
      <div className="guest-panel__filters" role="group" aria-label="Guest attribute filters">
        {(
          [
            { key: 'elder', label: `Elders (${filterCounts.elder})` },
            { key: 'wheelchair', label: `Wheelchair (${filterCounts.wheelchair})` },
            { key: 'late', label: `Late RSVP (${filterCounts.late})` },
            { key: 'unseated', label: `Unseated (${filterCounts.unseated})` },
          ] as const
        ).map((item) => {
          const active = activeFilters.has(item.key);
          return (
            <button
              key={item.key}
              type="button"
              className={cn(
                'guest-panel__filter-btn',
                active && 'guest-panel__filter-btn--active',
                item.key === 'unseated' && filterCounts.unseated > 0 && 'guest-panel__filter-btn--waiting',
              )}
              aria-pressed={active}
              onClick={() => toggleFilter(item.key)}
            >
              {active && <Check size={14} aria-hidden="true" />}{item.label}
            </button>
          );
        })}
      </div>

      {/* Family accordion list */}
      <div className="guest-panel__families" role="region" aria-label="Guest families">
        {waiting.length > 0 && <section className="guest-waiting">
          <h3>Waiting for a seat ({waiting.length})</h3>
          <ul className="guest-family__list">{waiting.map(renderGuest)}</ul>
        </section>}
        {filteredGroupedFamilies.length === 0 ? (
          <div
            style={{
              padding: 'var(--space-4)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 'var(--space-2)',
            }}
          >
            <CharacterFigure
              characterId="gupta-ji"
              expression={
                activeFilters.has('unseated') && filterCounts.unseated === 0
                  ? 'happy'
                  : 'neutral'
              }
              size="sm"
            />
            <p style={{ fontSize: 'var(--t-small)', color: 'var(--text-secondary)' }}>
              {activeFilters.has('unseated') && filterCounts.unseated === 0
                ? 'Every guest has a chair. Gupta ji is impressed.'
                : 'No guests match the current search or filters.'}
            </p>
            {isFiltering && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedFamilyId('all');
                  setActiveFilters(new Set());
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          filteredGroupedFamilies.filter((group) => group.members.some((guest) => plan.seats[guest.id])).map((group) => {
            const expanded = isFiltering || expandedFamilies.has(group.meta.id);
            return (
              <section key={group.meta.id} className="guest-family">
                <button
                  type="button"
                  className="guest-family__header"
                  aria-expanded={expanded}
                  onClick={() => toggleFamily(group.meta.id)}
                >
                  <span className="guest-family__title">
                    {expanded ? (
                      <ChevronDown size={15} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={15} aria-hidden="true" />
                    )}
                    <span aria-hidden="true">{shapeSymbol(group.meta.shape)}</span>
                    <span>{group.meta.name}</span>
                  </span>
                  <span className="guest-family__count tabular-nums">
                    {group.totalMembers} guests
                    <span className="guest-family__dot" data-waiting={group.totalSeated < group.totalMembers}
                      title={`${group.totalSeated} of ${group.totalMembers} seated`} />
                  </span>
                </button>

                {expanded && (
                  <ul className="guest-family__list">
                    {group.members.filter((guest) => plan.seats[guest.id]).map(renderGuest)}
                  </ul>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
