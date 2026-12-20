import { isElder, needsWheelchair } from '../../../../shared/solver';
import type { Guest, SeatingTable } from '../../../domain/types';
import { PrintableBlueprint } from './PrintableBlueprint';
import { VIOLATION_TEXT, type CommittedPrintPlan, type PreparedPrintData, type PrintOptions } from './printData';

interface DocumentProps {
  readonly source: CommittedPrintPlan;
  readonly data: PreparedPrintData;
  readonly options: PrintOptions;
  readonly date: string;
}

// Encode strings for CSS generated content without allowing user data to become CSS syntax.
function cssText(text: string) {
  return `"${Array.from(text, (character) => `\\${(character.codePointAt(0) ?? 0).toString(16)} `).join('')}"`;
}

function GuestName({ guest, care }: { guest: Guest; care: boolean }) {
  return <>{guest.name}{care && isElder(guest) && <> <abbr title="Elder" data-care-marker="elder">E</abbr></>}
    {care && needsWheelchair(guest) && <> <abbr title="Wheelchair user" data-care-marker="wheelchair">W</abbr></>}</>;
}

export function PrintableSeatingPlan({ source, data, options, date }: DocumentProps) {
  const { plan, evaluation, weddingName } = source;
  const { sections, care } = options;
  const caption = `Plan v${plan.version} · Printed ${date}`;
  const summary = VIOLATION_TEXT(evaluation.hardViolationCount);
  const withRef = (table: SeatingTable) => `${table.id} · ${data.refs.get(table.id)}`;
  const reference = (matches: (table: SeatingTable) => boolean) =>
    data.orderedTables.filter(matches).map(withRef).join(', ') || 'None';

  return <>
    <style>{globalThis.CSS?.supports?.('page', 'blueprint') ? `
      @page {
        size: A4 portrait;
        margin: 16mm;
        @top-left {
          content: ${cssText(`ShaadiSim · ${weddingName}\n${caption} · ${summary}`)};
          font: 500 9pt/1.3 Inter, sans-serif;
          color: #555;
          white-space: pre-wrap;
        }
        @bottom-center {
          content: ${cssText(`ShaadiSim · ${caption} · Page `)} counter(page) " of " counter(pages);
          font: 500 9pt Inter, sans-serif;
          color: #555;
        }
      }
      @page blueprint {
        size: A4 landscape;
        margin: 10mm;
        @top-left { content: none; }
        @bottom-right {
          content: "Sheet " counter(page) " of " counter(pages);
          font: 500 8pt Inter, sans-serif;
          color: #555;
        }
      }
    ` : '@page { size: A4 portrait; margin: 16mm; }'}</style>
    {sections.blueprint && <section className="print-blueprint-page">
      <PrintableBlueprint source={source} data={data} options={options} date={date} />
    </section>}
    {(sections.family || sections.table || sections.waiting || sections.reference) && <article className="print-lists">
      <header className="print-document-title">
        <h1>Seating plan</h1>
        <p>{weddingName} · {caption} · {summary}</p>
        {care && <p>E · Elder &nbsp; W · Wheelchair user</p>}
      </header>
      {sections.family && <section aria-labelledby="print-families">
        <h2 id="print-families">Seating by family</h2>
        <table>
          <colgroup><col className="print-family-col" /><col /><col className="print-tables-col" /><col className="print-refs-col" /></colgroup>
          <thead><tr><th scope="col">Family</th><th scope="col">Guests</th><th scope="col">Table(s)</th><th scope="col">Map ref</th></tr></thead>
          <tbody>{data.familyRows.map(({ name, guests, tables }, index) => (
            <tr key={index}>
              <th scope="row">{name}</th>
              <td>{guests.map((guest, i) => <span key={guest.id}>{i > 0 && ', '}<GuestName guest={guest} care={care} /></span>)}</td>
              <td>{tables.map((table) => table.id).join(', ')}</td>
              <td>{tables.map((table) => data.refs.get(table.id)).join(', ')}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>}
      {sections.table && <section aria-labelledby="print-tables">
        <h2 id="print-tables">Seating by table</h2>
        {data.orderedTables.map((table) => {
          const occupants = data.byTable.get(table.id) ?? [];
          return <div className="print-table-block" data-print-table={table.id} key={table.id}>
            <h3>{withRef(table)}</h3>
            {occupants.length ? <ul data-two-columns={occupants.length > 6}>
              {occupants.map((guest) => <li key={guest.id} data-seated-guest={guest.id}><GuestName guest={guest} care={care} /></li>)}
            </ul> : <p>Empty table</p>}
          </div>;
        })}
      </section>}
      {sections.waiting && <section aria-labelledby="print-waiting">
        <h2 id="print-waiting">Waiting list</h2>
        {data.waiting.length ? <ul className="print-waiting-list">
          {data.waiting.map((guest) => <li key={guest.id}><GuestName guest={guest} care={care} /></li>)}
        </ul> : <p>Everyone is seated.</p>}
      </section>}
      {sections.reference && <section aria-labelledby="print-reference">
        <h2 id="print-reference">Quick reference</h2>
        <dl className="print-quick-reference">
          <dt>Warm tables</dt><dd>{reference((table) => evaluation.warmthMap.tables[table.id]?.isWarm === true)}</dd>
          <dt>Draught-side tables</dt><dd>{reference((table) => evaluation.warmthMap.tables[table.id]?.isInDraught === true)}</dd>
          {care && <><dt>Wheelchair-accessible tables</dt><dd>{reference((table) => table.accessible)}</dd></>}
        </dl>
      </section>}
    </article>}
  </>;
}
