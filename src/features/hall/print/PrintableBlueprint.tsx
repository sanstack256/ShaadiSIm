import { useId } from 'react';
import { AISLE, DOOR, getSeatPosition, MANDAP, OPEN_SIDE, TABLE_RADIUS } from '../hallGeometry';
import {
  gridColumn, MAJOR_GRID, MINOR_GRID, truncateFamily, VIOLATION_TEXT,
  type CommittedPrintPlan, type PreparedPrintData, type PrintOptions,
} from './printData';

interface BlueprintProps {
  readonly source: CommittedPrintPlan;
  readonly data: PreparedPrintData;
  readonly options: PrintOptions;
  readonly date: string;
}

const FAMILY_BASELINE = TABLE_RADIUS + 11;
const ACCESSIBILITY_MARKER_Y = -TABLE_RADIUS - 14;
const FAMILY_LEADING = 10;

function getFamilyLabels(data: PreparedPrintData) {
  return data.orderedTables.map((table) => {
    const counts = new Map<string, number>();
    for (const guest of data.byTable.get(table.id) ?? []) {
      const name = data.familyName(guest);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const names = [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b));
    const lines = names.slice(0, 2).map(([name]) => truncateFamily(name));
    if (names.length > 2) lines[1] += ` +${names.length - 2} more`;
    return { table, lines };
  });
}

interface LabelBounds { left: number; right: number; top: number; bottom: number }

function intersects(a: LabelBounds, b: LabelBounds) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function placeLabels(
  labels: ReturnType<typeof getFamilyLabels>,
  font: number,
  grid: PreparedPrintData['grid'],
  obstacles: LabelBounds[],
) {
  const shifts = [0, -12, 12, -24, 24, -36, 36, -48, 48, -60, 60, -72, 72];
  const candidates = labels.map(({ table, lines }, index) => ({
    index,
    choices: shifts.flatMap((shift) => {
      const boxes = lines.map((line, row) => {
        // Estimate Inter advances with extra clearance for font fallback.
        const width = Array.from(line).reduce((sum, character) =>
          sum + (/[MW@]/.test(character) ? .94 : /[ijlI .,]/.test(character) ? .34 : /[A-Z+]/.test(character) ? .73 : .62), 0);
        const half = width * font / 2 + 2;
        const baseline = table.y + FAMILY_BASELINE + row * FAMILY_LEADING;
        return { left: table.x + shift - half, right: table.x + shift + half,
          top: baseline - font, bottom: baseline + 2 };
      });
      const fits = boxes.every((box) =>
        box.left >= grid.left && box.right <= grid.right && box.bottom <= grid.bottom
        && !obstacles.some((item) => intersects(box, item))
        && !labels.some(({ table: neighbor }) => {
          if (table.id === neighbor.id) return false;
          const radius = TABLE_RADIUS + 4;
          return intersects(box, { left: neighbor.x - radius, right: neighbor.x + radius,
            top: neighbor.y - radius, bottom: neighbor.y + radius });
        }),
      );
      return fits ? [{ shift, boxes }] : [];
    }),
  })).sort((a, b) => a.choices.length - b.choices.length);

  const placements = Array<number>(labels.length).fill(0);
  const occupied: LabelBounds[] = [];
  for (const { index, choices } of candidates) {
    const choice = choices.find(({ boxes }) => !boxes.some((box) => occupied.some((item) => intersects(box, item))));
    if (!choice) return null;
    placements[index] = choice.shift;
    occupied.push(...choice.boxes);
  }
  return placements;
}

function titleLines(name: string) {
  const text = name.trim();
  if (text.length <= 34) return [text];
  const split = text.lastIndexOf(' ', 34);
  return split > 0 ? [text.slice(0, split), text.slice(split + 1)] : [text];
}

function cellCenters(start: number, end: number, origin: number) {
  return Array.from({ length: Math.ceil((end - origin) / MAJOR_GRID) }, (_, index) => {
    const cell = origin + index * MAJOR_GRID;
    return (Math.max(start, cell) + Math.min(end, cell + MAJOR_GRID)) / 2;
  });
}

export function PrintableBlueprint({ source, data, options, date }: BlueprintProps) {
  const id = useId();
  const { grid } = data;
  const { left, right, top, bottom, originX, originY } = grid;
  const hallWidth = right - left;
  const hallHeight = bottom - top;
  const frame = { x: left - 40, y: top - 142, width: hallWidth + 80, height: hallHeight + 256 };
  const sheet = { x: frame.x - 8, y: frame.y - 8, width: frame.width + 16, height: frame.height + 16 };
  const familyLabels = options.showFamilies ? getFamilyLabels(data) : [];
  const heaters = source.zones.flatMap((zone) => zone.kind === 'heater' && zone.point ? [{ ...zone, point: zone.point }] : []);
  const obstacles = [
    ...(options.environment ? heaters.flatMap(({ point }) => [
      { left: point.x - 13, right: point.x + 13, top: point.y - 13, bottom: point.y + 13 },
      { left: point.x + 14, right: point.x + 30, top: point.y - 15, bottom: point.y - 3 },
    ]) : []),
    ...(options.care ? data.orderedTables.filter((table) => table.accessible).map((table) => ({
      left: table.x - 8, right: table.x + 8, top: table.y + ACCESSIBILITY_MARKER_Y, bottom: table.y - TABLE_RADIUS,
    })) : []),
  ];
  const normalLabels = options.showFamilies ? placeLabels(familyLabels, 9, grid, obstacles) : null;
  const offsets = normalLabels ?? (options.showFamilies ? placeLabels(familyLabels, 8, grid, obstacles) : null);
  const familyFont = normalLabels ? 9 : 8;
  const openZone = source.zones.find((zone) => zone.kind === 'draught' && zone.polygon?.some((point) => point.x === OPEN_SIDE.x));
  const openEdge = openZone?.polygon?.filter((point) => point.x === OPEN_SIDE.x) ?? [];
  const bandTop = openEdge.length ? Math.min(...openEdge.map((point) => point.y)) : top;
  const bandBottom = openEdge.length ? Math.max(...openEdge.map((point) => point.y)) : bottom;
  const bandWidth = OPEN_SIDE.x - OPEN_SIDE.screenX;
  const doorWidth = DOOR.marker.height;
  const hinge = DOOR.point.x;
  const legendItems = ['Table', 'Empty table', 'Accessibility aisle',
    ...(options.environment ? [...(heaters.length ? ['Heater'] : []), ...(openEdge.length ? ['Draught side'] : []), 'Door'] : []),
  ];
  const key = (part: string) => `${id}-${part}`;
  const url = (part: string) => `url(#${key(part)})`;

  return (
    <svg className="print-blueprint-svg" data-classic={options.classic} role="img"
      aria-label="Seating plan blueprint" viewBox={`${sheet.x} ${sheet.y} ${sheet.width} ${sheet.height}`}>
      <defs>
        <pattern id={key('minor')} width={MINOR_GRID} height={MINOR_GRID} x={originX} y={originY} patternUnits="userSpaceOnUse">
          <path d={`M ${MINOR_GRID} 0 H 0 V ${MINOR_GRID}`} stroke="currentColor" fill="none" strokeWidth=".2" opacity=".25" />
        </pattern>
        <pattern id={key('major')} width={MAJOR_GRID} height={MAJOR_GRID} x={originX} y={originY} patternUnits="userSpaceOnUse">
          <path d={`M ${MAJOR_GRID} 0 H 0 V ${MAJOR_GRID}`} stroke="currentColor" fill="none" strokeWidth=".4" opacity=".45" />
        </pattern>
        {[['mandap', 6], ['draught', 5]].map(([name, spacing]) =>
          <pattern key={name} id={key(String(name))} width={spacing} height={spacing} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d={`M 0 0 V ${spacing}`} stroke="currentColor" strokeWidth=".4" />
          </pattern>,
        )}
        <clipPath id={key('hall')}><rect x={left} y={top} width={hallWidth} height={hallHeight} /></clipPath>
      </defs>
      <rect {...sheet} className="print-blueprint-paper" />
      <g fill="none" stroke="currentColor">
        <rect {...frame} strokeWidth="1.5" />
        <rect x={frame.x + 6} y={frame.y + 6} width={frame.width - 12} height={frame.height - 12} strokeWidth=".5" />
      </g>
      <rect x={left} y={top} width={hallWidth} height={hallHeight} fill={url('minor')} />
      <rect x={left} y={top} width={hallWidth} height={hallHeight} fill={url('major')} />
      <g fontSize="12" textAnchor="middle">
        {cellCenters(left, right, originX).map((x, column) => <text key={column} x={x} y={top - 8}>{gridColumn(column)}</text>)}
        {cellCenters(top, bottom, originY).map((y, row) => <text key={row} x={left - 14} y={y} dominantBaseline="central">{row + 1}</text>)}
      </g>
      <path data-print-hall d={options.environment
        ? `M ${hinge + doorWidth} ${bottom} H ${right} V ${top} H ${left} V ${bottom} H ${hinge}`
        : `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`}
        fill="none" stroke="currentColor" strokeWidth="2" />
      {options.environment && <g clipPath={url('hall')}>
        {openEdge.length > 0 && <g>
          <rect x={OPEN_SIDE.x - bandWidth} y={bandTop} width={bandWidth} height={bandBottom - bandTop} fill={url('draught')} />
          <text x={OPEN_SIDE.x - 12} y={(bandTop + bandBottom) / 2} textAnchor="middle" fontSize="10"
            transform={`rotate(90 ${OPEN_SIDE.x - 12} ${(bandTop + bandBottom) / 2})`}>OPEN WINTER SIDE</text>
        </g>}
        {heaters.map(({ id: zoneId, point, radius }, index) => <g key={zoneId} transform={`translate(${point.x} ${point.y})`}>
          {radius !== undefined && <circle r={radius} fill="none" stroke="currentColor" strokeWidth=".5" strokeDasharray="4 4" />}
          <circle r="12" className="print-blueprint-paper" stroke="currentColor" />
          <path d="M -8 0 H 8 M 0 -8 V 8" stroke="currentColor" />
          <text x="16" y="-5" fontSize="10">H{index + 1}</text>
        </g>)}
      </g>}
      <g data-print-mandap>
        <rect {...MANDAP} fill={url('mandap')} stroke="currentColor" strokeWidth="1.5" />
        <text x={MANDAP.x + MANDAP.width / 2} y={MANDAP.y + MANDAP.height / 2}
          textAnchor="middle" dominantBaseline="central" fontSize="16">MANDAP</text>
      </g>
      <g>
        <path d={`M ${AISLE.xStart} ${AISLE.yStart} V ${AISLE.yEnd} M ${AISLE.xEnd} ${AISLE.yStart} V ${AISLE.yEnd}`}
          fill="none" stroke="currentColor" strokeWidth=".8" strokeDasharray="2 3" />
        <text x={(AISLE.xStart + AISLE.xEnd) / 2} y={AISLE.yEnd - 4}
          textAnchor="middle" fontSize="10">CENTRAL ACCESSIBILITY AISLE</text>
      </g>
      {options.environment && <g data-print-door>
        <path d={`M ${hinge} ${bottom} v ${-doorWidth} a ${doorWidth} ${doorWidth} 0 0 1 ${doorWidth} ${doorWidth}`}
          fill="none" stroke="currentColor" strokeWidth=".6" />
        <text x={hinge + doorWidth + 5} y={DOOR.point.y} fontSize="10">ENTRANCE</text>
      </g>}
      {data.orderedTables.map((table, index) => {
        const lines = offsets ? familyLabels[index]?.lines ?? [] : [];
        return <g key={table.id} data-blueprint-table={table.id} data-map-ref={data.refs.get(table.id)}
          transform={`translate(${table.x} ${table.y})`}>
          <circle r={TABLE_RADIUS} className="print-blueprint-paper" stroke="currentColor" strokeWidth="1.2"
            strokeDasharray={data.byTable.get(table.id)?.length ? undefined : '5 4'} />
          {Array.from({ length: table.capacity }, (_, i) => {
            const seat = getSeatPosition(i, table.capacity);
            return <circle key={i} cx={seat.x} cy={seat.y} r="4" fill="none" stroke="currentColor" strokeWidth=".8" />;
          })}
          <text textAnchor="middle" dominantBaseline="central" fontSize="22" fontWeight="700">{table.id}</text>
          {options.care && table.accessible && <g data-print-accessible="" role="img" aria-label="Wheelchair-accessible table"
            transform={`translate(-7 ${ACCESSIBILITY_MARKER_Y}) scale(${14 / 24})`}>
            <circle cx="10" cy="3" r="2" />
            <path d="M 10 7 L 11 13 H 17 L 20 19 L 23 18 M 11 9 H 16 M 9 10 A 6 6 0 1 0 16 17"
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </g>}
          {lines.map((line, i) => <text key={i} className="print-family-label" data-print-family="" x={offsets?.[index] ?? 0} textAnchor="middle"
            y={FAMILY_BASELINE + i * FAMILY_LEADING} fontSize={familyFont} fontWeight="500">{line}</text>)}
        </g>;
      })}
      <text x={left} y={bottom + 17} fontSize="9" fontStyle="italic">Schematic, not to scale</text>
      <g data-print-legend transform={`translate(${right - 150} ${frame.y + 12})`}>
        <rect width="150" height={22 + legendItems.length * 13} fill="none" stroke="currentColor" strokeWidth=".8" />
        <text x="9" y="14" fontSize="12" fontWeight="700">LEGEND</text>
        {legendItems.map((item, i) => <g key={item} transform={`translate(10 ${26 + i * 13})`}>
          {item === 'Door' ? <path d="M 0 4 V -4 A 8 8 0 0 1 8 4" fill="none" stroke="currentColor" />
            : item === 'Draught side' ? <rect x="0" y="-4" width="12" height="8" fill={url('draught')} />
            : item === 'Accessibility aisle' ? <path d="M 0 -3 H 12 M 0 3 H 12" stroke="currentColor" strokeDasharray="2 2" />
            : <circle cx="6" r="4" fill="none" stroke="currentColor" strokeDasharray={item === 'Empty table' ? '2 1' : undefined} />}
          {item === 'Heater' && <path d="M 3 0 H 9 M 6 -3 V 3" stroke="currentColor" />}
          <text x="22" y="4" fontSize="10">{item}</text>
        </g>)}
      </g>
      <g data-print-title-block transform={`translate(${right - 260} ${bottom + 22})`}>
        <rect width="260" height="80" fill="none" stroke="currentColor" />
        <path d="M 0 28 H 260 M 0 44 H 260 M 0 61 H 260 M 106 44 V 61" stroke="currentColor" strokeWidth=".5" />
        {titleLines(source.weddingName).map((line, index) => <text key={index} x="7" y={11 + index * 12}
          fontSize="11" fontWeight="700" textLength={line.length > 36 ? 244 : undefined}
          lengthAdjust="spacingAndGlyphs">{line}</text>)}
        <text x="7" y="40" fontSize="12">Seating plan</text>
        <text x="151" y="40" fontSize="10">Sheet 1 · Blueprint</text>
        <text x="7" y="56" fontSize="10">Plan v{source.plan.version}</text>
        <text x="113" y="56" fontSize="10">Printed {date}</text>
        <text x="7" y="74" fontSize="10">{VIOLATION_TEXT(source.evaluation.hardViolationCount)}</text>
        <text x="147" y="74" fontSize="9">Prepared with ShaadiSim</text>
      </g>
      {options.showFamilies && !offsets && <text x={left} y={bottom + 45} fontSize="10">Family names omitted: too dense</text>}
    </svg>
  );
}
