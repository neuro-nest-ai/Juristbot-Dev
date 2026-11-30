import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ecourtApi } from './ecourtApi';
import { ErrorBox, PageHeader, Segmented, Cost, ChargeNote, Empty, useBalance } from './EcourtUi';
import SectionCard from './SectionCard';

const TABS = [
  { value: 'section', label: 'Read a section' },
  { value: 'equiv', label: 'Old ↔ new code' },
  { value: 'search', label: 'Search sections' },
  { value: 'resolve', label: 'Find an act' },
  { value: 'batch', label: 'Many sections' },
];

const COMMON_ACTS = [
  ['1860/45', 'Indian Penal Code, 1860'],
  ['2023/45', 'Bharatiya Nyaya Sanhita, 2023'],
  ['2023/46', 'Bharatiya Nagarik Suraksha Sanhita, 2023'],
  ['1872/1', 'Indian Evidence Act, 1872'],
  ['2023/47', 'Bharatiya Sakshya Adhiniyam, 2023'],
  ['1908/5', 'Code of Civil Procedure, 1908'],
];

const listOf = (d) => {
  if (Array.isArray(d)) return d;
  if (!d || typeof d !== 'object') return null;
  if (d.section && typeof d.section === 'object') return [d]; // one section (Get a Section)
  if (d.match && typeof d.match === 'object') return d.candidates || [d.match]; // resolve
  return d.results || d.matches || d.sections || d.equivalents || d.hits || d.items || d.acts || null;
};

function Result({ resp, onOpen }) {
  if (!resp) return null;
  const data = resp.result;
  const list = listOf(data);
  const items = list || (data && typeof data === 'object' ? [data] : []);
  return (
    <div className="mt-3">
      <div className="mb-2"><ChargeNote resp={resp} /></div>
      {items.length ? items.map((it, i) => <SectionCard key={i} item={it} onOpen={onOpen} />) : <Empty>Nothing found. Nothing was charged.</Empty>}
    </div>
  );
}

function ActPicker({ id, value, onChange }) {
  return (
    <>
      <label htmlFor={id} className="ec-label">Act</label>
      <input id={id} className="form-control ec-mono" list={`${id}-list`} value={value} placeholder="year/number, e.g. 1860/45"
        onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>{COMMON_ACTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</datalist>
    </>
  );
}

export default function ActsSections() {
  const { note } = useBalance();
  const [tab, setTab] = useState('section');
  const [key, setKey] = useState('1860/45');
  const [n, setN] = useState('');
  const [text, setText] = useState('');
  const [batch, setBatch] = useState('');
  const [resp, setResp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);

  const [params] = useSearchParams();
  const opened = useRef(false);

  useEffect(() => { ecourtApi.actsStatus().then(setStatus).catch(() => {}); }, []);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    setResp(null);
    try { setResp(note(await fn())); } catch (e) { setError(e); } finally { setBusy(false); }
  };

  const changeTab = (t) => { setTab(t); setResp(null); setError(null); };

  /** Open a section (an equivalent chip, or /ecourt/acts?key=1860/45&n=302 from a case). */
  const openSection = (k, num) => {
    setTab('section');
    setKey(String(k));
    setN(String(num));
    run(() => ecourtApi.actSection(String(k), String(num)));
  };

  useEffect(() => {
    if (opened.current) return;
    const k = params.get('key');
    const num = params.get('n');
    if (k && num) { opened.current = true; openSection(k, num); }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  const batchItems = batch.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(\S+)\s+(?:s\.?|sec\.?|section)?\s*(\S+)$/i);
    return m ? { key: m[1], n: m[2] } : null;
  });
  const badLines = batchItems.filter((x) => !x).length;

  const submit = (e) => {
    e.preventDefault();
    if (tab === 'section') run(() => ecourtApi.actSection(key.trim(), n.trim()));
    if (tab === 'equiv') run(() => ecourtApi.sectionEquivalents(key.trim(), n.trim()));
    if (tab === 'search') run(() => ecourtApi.searchSections(text.trim()));
    if (tab === 'resolve') run(() => ecourtApi.resolveAct(text.trim()));
    if (tab === 'batch') run(async () => { const r = await ecourtApi.sectionsBatch(batchItems.filter(Boolean)); return { ...r, result: r.result }; });
  };

  const priceKind = { section: 'act_section', equiv: 'section_equivalents', search: 'search_sections', resolve: 'resolve_act', batch: 'act_section' }[tab];
  const needsSection = tab === 'section' || tab === 'equiv';
  const canRun = needsSection ? key.trim() && n.trim() : tab === 'batch' ? batchItems.length > 0 && !badLines : text.trim().length >= 2;

  return (
    <div>
      <PageHeader title="Acts & Sections" subtitle="Bare-act text, old ↔ new criminal code equivalents (IPC → BNS, CrPC → BNSS, Evidence Act → BSA) and section search.">
        <Segmented value={tab} onChange={changeTab} options={TABS} label="Acts tools" />
      </PageHeader>

      <form className="ec-card" onSubmit={submit} noValidate>
        <div className="row g-3 align-items-end">
          {needsSection && (
            <>
              <div className="col-12 col-md-6"><ActPicker id="as-act" value={key} onChange={setKey} /></div>
              <div className="col-6 col-md-3">
                <label htmlFor="as-n" className="ec-label">Section</label>
                <input id="as-n" className="form-control ec-mono" value={n} placeholder="302 or 115(2)" onChange={(e) => setN(e.target.value)} />
              </div>
            </>
          )}
          {(tab === 'search' || tab === 'resolve') && (
            <div className="col-12 col-md-9">
              <label htmlFor="as-q" className="ec-label">{tab === 'search' ? 'Words or section' : 'Act name or short form'}</label>
              <input id="as-q" className="form-control" value={text} onChange={(e) => setText(e.target.value)}
                placeholder={tab === 'search' ? 'e.g. cheating, dowry death, criminal breach of trust' : 'e.g. IPC, NI Act, Bharatiya Nyaya Sanhita'} />
            </div>
          )}
          {tab === 'batch' && (
            <div className="col-12">
              <label htmlFor="as-batch" className="ec-label">One per line: act then section (up to 50)</label>
              <textarea id="as-batch" className="form-control ec-mono" rows={5} value={batch} onChange={(e) => setBatch(e.target.value)} placeholder={'1860/45 302\n1860/45 498A\n2023/45 115(2)'} />
              {badLines > 0 && <div className="ec-field-error">{badLines} line{badLines > 1 ? 's' : ''} not in the form “1860/45 302”.</div>}
            </div>
          )}
          <div className="col-12 col-md-3 d-grid">
            <button type="submit" className="btn btn-ec" disabled={busy || !canRun}>
              {busy ? 'Looking up…' : TABS.find((t) => t.value === tab).label}
              {!busy && <Cost kind={priceKind} qty={tab === 'batch' ? batchItems.length : 1} />}
            </button>
          </div>
        </div>
        <div className="small ec-muted mt-2">
          {tab === 'resolve' && 'Charged only when exactly one act matches. '}
          {tab === 'batch' && 'Sections that are not found are not charged. '}
          {tab !== 'search' && 'Saved answers open free for 30 days.'}
          {status && typeof status.acts === 'number' ? ` Corpus: ${status.acts.toLocaleString('en-IN')} acts${typeof status.sections === 'number' ? ` · ${status.sections.toLocaleString('en-IN')} sections` : ''}.` : ''}
        </div>
      </form>

      <ErrorBox error={error} />
      {resp && tab === 'batch' && <div className="small ec-muted mt-3">{resp.found} found{resp.missing ? ` · ${resp.missing} not found (not charged)` : ''}</div>}
      <Result resp={resp} onOpen={openSection} />
    </div>
  );
}