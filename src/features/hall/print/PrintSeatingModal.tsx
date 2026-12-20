import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button, Modal } from '../../../components';
import { PrintableBlueprint } from './PrintableBlueprint';
import { PrintableSeatingPlan } from './PrintableSeatingPlan';
import { DEFAULT_PRINT_OPTIONS, preparePrintData, PRINT_SECTIONS, type CommittedPrintPlan, type PreparedPrintData, type PrintOptions } from './printData';
import './print.css';

function formattedDate() {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format();
}

export function PrintSeatingModal({ open, onClose, source, previewActive }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly source: CommittedPrintPlan | null;
  readonly previewActive: boolean;
}) {
  const [options, setOptions] = useState(DEFAULT_PRINT_OPTIONS);
  const [printJob, setPrintJob] = useState<{
    host: HTMLDivElement; date: string; source: CommittedPrintPlan; data: PreparedPrintData; options: PrintOptions;
  } | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const enabled = Boolean(source && Object.values(options.sections).some(Boolean));
  const data = useMemo(() => open && source ? preparePrintData(source) : null, [open, source]);

  const prepare = useCallback(() => {
    if (!enabled || !source || hostRef.current) return;
    const host = document.createElement('div');
    host.id = 'print-root';
    host.setAttribute('aria-hidden', 'true');
    document.body.append(host);
    hostRef.current = host;
    const job = { host, date: formattedDate(), source, data: data ?? preparePrintData(source), options };
    flushSync(() => setPrintJob(job));
  }, [enabled, source, data, options]);

  useEffect(() => {
    const clean = () => {
      hostRef.current?.remove();
      hostRef.current = null;
      setPrintJob(null);
    };
    window.addEventListener('beforeprint', prepare);
    window.addEventListener('afterprint', clean);
    return () => {
      window.removeEventListener('beforeprint', prepare);
      window.removeEventListener('afterprint', clean);
    };
  }, [prepare]);

  useEffect(() => () => hostRef.current?.remove(), []);

  const print = () => {
    prepare();
    window.print();
  };

  return <>
    <Modal open={open} onClose={onClose} title="Print seating plan" appSize="standard" footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button disabled={!enabled} onClick={print} leftIcon={<Printer size={16} aria-hidden="true" />}>Print</Button>
    </>}>
      <div className="hall-print-options">
        {source && data && <div className="hall-print-thumbnail" aria-hidden="true">
          <PrintableBlueprint source={source} data={data} options={options} date={formattedDate()} />
        </div>}
        {previewActive && <p className="hall-print-note">This prints the last committed plan. The Late RSVP preview is excluded.</p>}
        {!source && <p role="status">Commit a seating plan before printing.</p>}
        <fieldset>
          <legend>Include</legend>
          <div className="hall-print-checkboxes">
            {PRINT_SECTIONS.map(([key, label]) => <label key={key}>
              <input type="checkbox" checked={options.sections[key]} onChange={(event) => {
                const checked = event.currentTarget.checked;
                setOptions((current) => ({ ...current, sections: { ...current.sections, [key]: checked } }));
              }} />{label}
            </label>)}
          </div>
        </fieldset>
        <fieldset>
          <legend>Blueprint options</legend>
          <div role="group" aria-label="Labels" className="hall-print-labels">
            <label><input type="radio" name="print-labels" checked={!options.showFamilies}
              onChange={() => setOptions((current) => ({ ...current, showFamilies: false }))} />Table numbers only</label>
            <label><input type="radio" name="print-labels" checked={options.showFamilies}
              onChange={() => setOptions((current) => ({ ...current, showFamilies: true }))} />Table numbers + family names</label>
          </div>
          <label><input type="checkbox" checked={options.environment}
            onChange={() => setOptions((current) => ({ ...current, environment: !current.environment }))} />Show heaters, door and draught side</label>
          <label><input type="checkbox" checked={options.classic} aria-describedby="print-ink-hint"
            onChange={() => setOptions((current) => ({ ...current, classic: !current.classic }))} />Classic blue background</label>
          <p id="print-ink-hint" className="hall-print-hint">Uses a lot of ink</p>
        </fieldset>
        <div>
          <label><input type="checkbox" checked={options.care} aria-describedby="print-care-hint"
            onChange={() => setOptions((current) => ({ ...current, care: !current.care }))} />Show care markers (elder / wheelchair)</label>
          <p id="print-care-hint" className="hall-print-hint">Turn on for staff copies. Leave off for guest-facing copies.</p>
        </div>
        {source && !enabled && <p role="status">Select at least one section to print.</p>}
        <p className="hall-print-hint">Choose 'Save as PDF' in the print dialog to get a file.</p>
      </div>
    </Modal>
    {printJob && createPortal(
      <PrintableSeatingPlan source={printJob.source} data={printJob.data} options={printJob.options} date={printJob.date} />,
      printJob.host,
    )}
  </>;
}
