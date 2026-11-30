import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import {
  LuArrowLeft,
  LuArrowUp,
  LuArrowDown,
  LuX,
  LuPlus,
  LuPlay,
  LuSend,
  LuTrash2,
  LuTriangleAlert,
  LuShieldCheck,
  LuPencil,
  LuBookOpen,
  LuMessageSquare,
  LuHistory,
  LuGitCompareArrows,
  LuLoaderCircle,
  LuCircleCheck,
  LuCircleAlert,
  LuCopyPlus,
  LuRefreshCw,
  LuSparkles,
  LuArchive,
} from "react-icons/lu";
import {
  API,
  api,
  SAVE_METHOD,
  formatIST,
  errorText,
  isConflict,
  slugify,
  uniqueKey,
  sideKey,
  toOptions,
  labelOf,
  statusLabel,
  EDITABLE_STATUSES,
  FIELD_TYPES,
  REQUIRED_OPTIONS,
  SEVERITY_OPTIONS,
  COMMENT_SECTIONS,
  DEFAULT_ACTS,
} from "./playbookApi";
import { Modal, StatusPill } from "./playbookUi";

const SAMPLE_MATTER =
  "My client Priya Menon, landlord of Flat 4B, Lake View Apartments, Kochi, let it to Arjun Nair at Rs. 22,000 a month. He has not paid rent for June, July and August 2026. Give him 15 days to pay.";

/* ================================================================
   helpers
   ================================================================ */
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
const arr = (x) => (Array.isArray(x) ? x : []);
const lines = (x) => arr(x).join("\n");
const fromLines = (text) => String(text).split("\n");

const move = (list, i, dir) => {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};
const updateAt = (list, i, patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
const removeAt = (list, i) => list.filter((_, j) => j !== i);

const summariseVersion = (v) => ({
  number: v.number,
  status: v.status,
  created_by: v.created_by,
  created_at: v.created_at,
  updated_at: v.updated_at,
  note: v.note,
});

/* when-expressions: "tenancy_type in [oral]", "x is false", "monthly_rent present" */
const parseWhen = (when) => {
  if (when == null || when === "") return null;
  const s = String(when).trim();
  let m = s.match(/^(\w+)\s+in\s+\[(.*)\]$/);
  if (m) return { field: m[1], op: "in", values: m[2].split(",").map((x) => x.trim()).filter(Boolean) };
  m = s.match(/^(\w+)\s+is\s+(true|false)$/i);
  if (m) return { field: m[1], op: m[2].toLowerCase() };
  m = s.match(/^(\w+)\s+present$/i);
  if (m) return { field: m[1], op: "present" };
  return { raw: s };
};
const buildWhen = ({ field, op, values = [] }) => {
  if (!field) return null;
  if (op === "in") return `${field} in [${values.join(", ")}]`;
  if (op === "true" || op === "false") return `${field} is ${op}`;
  return `${field} present`;
};
const opsFor = (type) => {
  if (type === "enum") return [{ value: "in", label: "is one of" }];
  if (type === "bool")
    return [
      { value: "true", label: "is Yes" },
      { value: "false", label: "is No" },
    ];
  return [{ value: "present", label: "is given" }];
};
const defaultOp = (type) => (type === "enum" ? "in" : type === "bool" ? "true" : "present");

const describeWhen = (when, fields) => {
  const p = parseWhen(when);
  if (!p) return "Always";
  if (p.raw) return p.raw;
  const f = fields.find((x) => x.key === p.field);
  const name = f?.label || p.field;
  if (p.op === "in") return `${name} is ${p.values.map((v) => f?.choices?.[v] || v).join(" or ")}`;
  if (p.op === "true") return `${name} is Yes`;
  if (p.op === "false") return `${name} is No`;
  return `${name} is given`;
};

/** tidy the spec before saving: drop empty rows, give new rows a key */
const cleanSpec = (spec) => {
  const out = { ...spec };

  const fields = arr(spec.fields)
    .filter((f) => String(f.label || "").trim())
    .map((f) => ({ ...f, label: f.label.trim(), help: f.help?.trim() || null }));
  const usedKeys = fields.map((f) => f.key).filter(Boolean);
  fields.forEach((f) => {
    if (!f.key) {
      f.key = uniqueKey(slugify(f.label), usedKeys);
      usedKeys.push(f.key);
    }
    f.choices = f.type === "enum" ? f.choices || {} : {};
  });
  out.fields = fields;

  out.legal_rules = arr(spec.legal_rules)
    .filter((r) => String(r.act || "").trim() || String(r.section || "").trim())
    .map((r) => ({ ...r, act: String(r.act || "").trim(), section: String(r.section || "").trim(), use: r.use?.trim() || null }));

  const paraKeys = arr(spec.structure).map((p) => p.key).filter(Boolean);
  out.structure = arr(spec.structure)
    .filter((p) => String(p.guide || "").trim() || String(p.heading || "").trim())
    .map((p, i) => {
      if (p.key) return { ...p, heading: p.heading?.trim() || null, guide: p.guide?.trim() || "" };
      const key = uniqueKey(slugify(p.heading) || `para_${i + 1}`, paraKeys);
      paraKeys.push(key);
      return { ...p, key, heading: p.heading?.trim() || null, guide: p.guide?.trim() || "" };
    });

  const ruleIds = arr(spec.risk_rules).map((r) => r.id).filter(Boolean);
  out.risk_rules = arr(spec.risk_rules)
    .filter((r) => String(r.message || "").trim())
    .map((r) => {
      if (r.id) return { ...r, message: r.message.trim() };
      const id = uniqueKey(`rr_${slugify(r.message.split(" ").slice(0, 4).join(" "))}`, ruleIds);
      ruleIds.push(id);
      return { ...r, id, message: r.message.trim() };
    });

  ["review_items", "aliases", "documents_expected"].forEach((k) => {
    if (Array.isArray(spec[k])) out[k] = spec[k].map((x) => String(x).trim()).filter(Boolean);
  });
  return out;
};

const statuteRows = (st) => {
  if (!st) return [];
  let list = [];
  if (Array.isArray(st)) list = st;
  else if (Array.isArray(st.sections)) list = st.sections;
  else if (Array.isArray(st.results)) list = st.results;
  else if (typeof st === "object")
    list = Object.entries(st).map(([k, v]) => (v && typeof v === "object" ? { section: k, ...v } : { section: k, status: v }));
  return list.map((x) => ({
    section: x.label || x.citation || (x.act ? `${x.act} s.${x.section}` : x.section) || "–",
    status: x.status || x.result || (x.ok === true || x.found === true ? "found" : x.ok === false || x.found === false ? "not found" : "–"),
    good: x.ok === true || x.found === true || /^(ok|found|verified|valid)$/i.test(String(x.status || "")),
    heading: x.heading || x.title || x.name || "",
    url: x.url || x.link,
  }));
};

/* ================================================================
   small editors
   ================================================================ */
const ConditionEditor = ({ fields, value, onChange, allowAlways, disabled }) => {
  const parsed = parseWhen(value);

  if (parsed?.raw !== undefined) {
    return (
      <div className="pb-cond">
        <input
          type="text"
          className="pb-input pb-cond-raw"
          value={value || ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
          aria-label="Condition"
        />
        {!disabled && (
          <button type="button" className="pb-link-btn" onClick={() => onChange(null)}>
            reset
          </button>
        )}
      </div>
    );
  }

  const fieldKey = parsed?.field || "";
  const field = fields.find((f) => f.key === fieldKey);
  const known = Boolean(field) || !fieldKey;
  const ops = opsFor(field?.type);

  const setField = (key) => {
    if (!key) return onChange(null);
    const f = fields.find((x) => x.key === key);
    onChange(buildWhen({ field: key, op: defaultOp(f?.type), values: [] }));
  };

  return (
    <div className="pb-cond">
      <select
        className="pb-input pb-cond-field"
        value={fieldKey}
        disabled={disabled}
        onChange={(e) => setField(e.target.value)}
        aria-label="Fact"
      >
        <option value="">{allowAlways ? "Always" : "Choose a fact…"}</option>
        {!known && <option value={fieldKey}>{fieldKey} (not a fact)</option>}
        {fields.map((f) => (
          <option key={f.key} value={f.key}>
            {f.label || f.key}
          </option>
        ))}
      </select>
      {fieldKey && (
        <select
          className="pb-input pb-cond-op"
          value={parsed.op}
          disabled={disabled}
          onChange={(e) => onChange(buildWhen({ ...parsed, op: e.target.value }))}
          aria-label="Condition"
        >
          {!ops.some((o) => o.value === parsed.op) && <option value={parsed.op}>{parsed.op}</option>}
          {ops.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {fieldKey && parsed.op === "in" && field?.type === "enum" && (
        <div className="pb-cond-values">
          {Object.entries(field.choices || {}).map(([k, label]) => (
            <label key={k} className="pb-check">
              <input
                type="checkbox"
                disabled={disabled}
                checked={parsed.values.includes(k)}
                onChange={(e) =>
                  onChange(
                    buildWhen({
                      ...parsed,
                      values: e.target.checked ? [...parsed.values, k] : parsed.values.filter((v) => v !== k),
                    })
                  )
                }
              />
              {label}
            </label>
          ))}
          {!Object.keys(field.choices || {}).length && <span className="pb-muted">Add choices to this fact first.</span>}
        </div>
      )}
    </div>
  );
};

/** Law "Only when": Always, or one Yes/No fact being Yes  ->  when: "<key> is true" */
const LawWhenSelect = ({ fields, value, onChange, disabled }) => {
  const options = fields
    .filter((f) => f.type === "bool")
    .map((f) => ({ value: `${f.key} is true`, label: `if "${f.label || f.key}" is Yes` }));
  const current = value || "";
  const known = !current || options.some((o) => o.value === current);
  // wrapped in .pb-cond so the existing responsive grid rules still place it
  return (
    <div className="pb-cond">
      <select
        className="pb-input"
        value={current}
        disabled={disabled}
        aria-label="Only when"
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Always</option>
        {!known && <option value={current}>{describeWhen(current, fields)}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
};

/** enum choices typed as "Written rent agreement, Oral tenancy"; keys kept stable */
const ChoicesInput = ({ choices, onChange, disabled }) => {
  const asText = (c) => Object.values(c || {}).join(", ");
  const [text, setText] = useState(asText(choices));
  const sig = JSON.stringify(choices || {});
  useEffect(() => {
    setText(asText(choices));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const commit = () => {
    const labels = text.split(",").map((x) => x.trim()).filter(Boolean);
    const byLabel = Object.fromEntries(Object.entries(choices || {}).map(([k, v]) => [v, k]));
    const used = [];
    const next = {};
    labels.forEach((label) => {
      const key = byLabel[label] && !used.includes(byLabel[label]) ? byLabel[label] : uniqueKey(slugify(label) || "choice", used);
      used.push(key);
      next[key] = label;
    });
    if (JSON.stringify(next) !== sig) onChange(next);
  };

  return (
    <input
      type="text"
      className="pb-input"
      value={text}
      disabled={disabled}
      placeholder="Choices, separated by commas"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit())}
      aria-label="Choices"
    />
  );
};

const RowActions = ({ index, total, onMove, onRemove, disabled, label }) => (
  <div className="pb-row-actions">
    <button type="button" className="pb-mini-btn" disabled={disabled || index === 0} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>
      <LuArrowUp />
    </button>
    <button
      type="button"
      className="pb-mini-btn"
      disabled={disabled || index === total - 1}
      onClick={() => onMove(1)}
      aria-label={`Move ${label} down`}
    >
      <LuArrowDown />
    </button>
    <button type="button" className="pb-mini-btn pb-mini-btn--danger" disabled={disabled} onClick={onRemove} aria-label={`Remove ${label}`}>
      <LuX />
    </button>
  </div>
);

const SectionHead = ({ n, title, count, children }) => (
  <div className="pb-sec-head">
    <h3>
      {n}. {title}
      {count !== undefined && <span className="pb-sec-count"> ({count})</span>}
    </h3>
    {children && <p>{children}</p>}
  </div>
);

/* ================================================================
   Edit tab
   ================================================================ */
const EditTab = ({ spec, setSpec, categoryOptions, deadlineOptions, acts, disabled }) => {
  const fields = arr(spec.fields);
  const law = arr(spec.legal_rules);
  const paras = arr(spec.structure);
  const rules = arr(spec.risk_rules);
  const keyedFields = fields.filter((f) => f.key);
  const set = (patch) => setSpec((s) => ({ ...s, ...patch }));
  const deadlineValue = spec.deadlines?.rule ?? spec.deadlines?.engine ?? spec.deadlines?.id ?? "";

  const typeOptionsFor = (t) => (FIELD_TYPES.some((o) => o.value === t) || !t ? FIELD_TYPES : [...FIELD_TYPES, { value: t, label: t }]);

  return (
    <div className="pb-edit">
      {/* 1. About */}
      <section className="pb-sec">
        <SectionHead n={1} title="About this document" />
        <div className="pb-grid-2">
          <label className="pb-field">
            <span>Full title</span>
            <input className="pb-input" disabled={disabled} value={spec.title || ""} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="pb-field">
            <span>Short name (shown to users)</span>
            <input
              className="pb-input"
              disabled={disabled}
              value={spec.short_title || ""}
              onChange={(e) => set({ short_title: e.target.value })}
            />
          </label>
          <label className="pb-field">
            <span>Kind of document</span>
            <select className="pb-input" disabled={disabled} value={spec.category || ""} onChange={(e) => set({ category: e.target.value })}>
              {!categoryOptions.some((o) => o.value === spec.category) && <option value={spec.category || ""}>{spec.category || "—"}</option>}
              {categoryOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="pb-field">
            <span>Area of law</span>
            <input
              className="pb-input"
              disabled={disabled}
              value={spec.matter_type || ""}
              onChange={(e) => set({ matter_type: e.target.value })}
            />
          </label>
          <label className="pb-field">
            <span>Who the advocate acts for</span>
            <input
              className="pb-input"
              disabled={disabled}
              value={spec.side_label || ""}
              onChange={(e) => {
                const label = e.target.value;
                set({ side_label: label, sides: label.trim() ? [sideKey(label)] : [] });
              }}
            />
          </label>
          <label className="pb-field">
            <span>Time limits</span>
            <select
              className="pb-input"
              disabled={disabled}
              value={deadlineValue}
              onChange={(e) => set({ deadlines: e.target.value ? { ...(spec.deadlines || {}), rule: e.target.value } : {} })}
            >
              <option value="">No deadline rule</option>
              {deadlineValue && !deadlineOptions.some((o) => o.value === deadlineValue) && (
                <option value={deadlineValue}>{deadlineValue}</option>
              )}
              {deadlineOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="pb-field">
          <span>What this document is for</span>
          <textarea className="pb-input" rows={3} disabled={disabled} value={spec.purpose || ""} onChange={(e) => set({ purpose: e.target.value })} />
        </label>
        <div className="pb-grid-2">
          <label className="pb-field">
            <span>Other names users may type (one per line)</span>
            <textarea
              className="pb-input"
              rows={3}
              disabled={disabled}
              placeholder="e.g. another name lawyers use for it"
              value={lines(spec.aliases)}
              onChange={(e) => set({ aliases: fromLines(e.target.value) })}
            />
          </label>
          <label className="pb-field">
            <span>Documents the client usually has (one per line)</span>
            <textarea
              className="pb-input"
              rows={3}
              disabled={disabled}
              placeholder={"e.g. FIR copy\nPrevious order"}
              value={lines(spec.documents_expected)}
              onChange={(e) => set({ documents_expected: fromLines(e.target.value) })}
            />
          </label>
        </div>
        <label className="pb-check pb-check--lg">
          <input type="checkbox" disabled={disabled} checked={Boolean(spec.high_impact)} onChange={(e) => set({ high_impact: e.target.checked })} />
          Important document — the reviewing advocate always gets a checklist
        </label>
      </section>

      {/* 2. Facts */}
      <section className="pb-sec">
        <SectionHead n={2} title="Facts the draft needs" count={fields.length}>
          JuristBot asks the user for these, or reads them from their documents. <b>Must have</b> — no draft at all without it ·{" "}
          <b>Needed for final</b> — a quick draft marks it [DETAIL REQUIRED] · <b>If available</b> — used when given.
        </SectionHead>
        <div className="pb-list">
          <div className="pb-list-head pb-fact-grid">
            <span>Fact</span>
            <span>What kind</span>
            <span>How important</span>
            <span />
          </div>
          {fields.map((f, i) => (
            <div className="pb-list-row pb-fact-grid" key={f.key || `new${i}`}>
              <div className="pb-stack">
                <input
                  className="pb-input"
                  disabled={disabled}
                  value={f.label || ""}
                  placeholder="e.g. Full name of the accused"
                  aria-label="Fact"
                  onChange={(e) => setSpec((s) => ({ ...s, fields: updateAt(s.fields, i, { label: e.target.value }) }))}
                  onBlur={(e) => {
                    if (f.key || !e.target.value.trim()) return;
                    setSpec((s) => {
                      const taken = arr(s.fields).map((x) => x.key).filter(Boolean);
                      return { ...s, fields: updateAt(s.fields, i, { key: uniqueKey(slugify(e.target.value), taken) }) };
                    });
                  }}
                />
                {f.type === "enum" && (
                  <ChoicesInput
                    choices={f.choices}
                    disabled={disabled}
                    onChange={(choices) => setSpec((s) => ({ ...s, fields: updateAt(s.fields, i, { choices }) }))}
                  />
                )}
                <input
                  className="pb-input pb-input--soft"
                  disabled={disabled}
                  value={f.help || ""}
                  placeholder="Hint for the user (optional)"
                  aria-label="Hint for the user"
                  onChange={(e) => setSpec((s) => ({ ...s, fields: updateAt(s.fields, i, { help: e.target.value }) }))}
                />
                <small className="pb-ref">
                  ref: <code>{f.key || "set when you leave the box"}</code>
                </small>
              </div>
              <select
                className="pb-input"
                disabled={disabled}
                value={f.type || "text"}
                aria-label="What kind"
                onChange={(e) =>
                  setSpec((s) => ({
                    ...s,
                    fields: updateAt(s.fields, i, { type: e.target.value, choices: e.target.value === "enum" ? f.choices || {} : {} }),
                  }))
                }
              >
                {typeOptionsFor(f.type).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                className="pb-input"
                disabled={disabled}
                value={f.required || "optional"}
                aria-label="How important"
                onChange={(e) => setSpec((s) => ({ ...s, fields: updateAt(s.fields, i, { required: e.target.value }) }))}
              >
                {REQUIRED_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <RowActions
                index={i}
                total={fields.length}
                disabled={disabled}
                label={f.label || "fact"}
                onMove={(d) => setSpec((s) => ({ ...s, fields: move(s.fields, i, d) }))}
                onRemove={() => setSpec((s) => ({ ...s, fields: removeAt(s.fields, i) }))}
              />
            </div>
          ))}
        </div>
        {!disabled && (
          <button
            type="button"
            className="pb-btn pb-btn--ghost pb-btn--sm"
            onClick={() =>
              setSpec((s) => ({
                ...s,
                fields: [...arr(s.fields), { key: "", label: "", type: "text", required: "required", choices: {}, help: null }],
              }))
            }
          >
            <LuPlus /> Add a fact
          </button>
        )}
      </section>

      {/* 3. Law */}
      <section className="pb-sec">
        <SectionHead n={3} title="Law to cite">
          Each section is checked on IndiaCode. Acts JuristBot knows: {acts.join(", ")}.
        </SectionHead>
        <datalist id="pb-acts">
          {acts.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <div className="pb-list">
          <div className="pb-list-head pb-law-grid">
            <span>Act</span>
            <span>Section</span>
            <span>What it is used for</span>
            <span>Only when</span>
            <span />
          </div>
          {law.map((r, i) => (
            <div className="pb-list-row pb-law-grid" key={`law${i}`}>
              <input
                className="pb-input"
                list="pb-acts"
                disabled={disabled}
                value={r.act || ""}
                placeholder="BNSS"
                aria-label="Act"
                onChange={(e) => setSpec((s) => ({ ...s, legal_rules: updateAt(s.legal_rules, i, { act: e.target.value }) }))}
              />
              <input
                className="pb-input"
                disabled={disabled}
                value={r.section ?? ""}
                placeholder="480"
                aria-label="Section"
                onChange={(e) => setSpec((s) => ({ ...s, legal_rules: updateAt(s.legal_rules, i, { section: e.target.value }) }))}
              />
              <textarea
                className="pb-input pb-autogrow"
                rows={2}
                disabled={disabled}
                value={r.use || ""}
                placeholder="Why the draft cites it"
                aria-label="What it is used for"
                onChange={(e) => setSpec((s) => ({ ...s, legal_rules: updateAt(s.legal_rules, i, { use: e.target.value }) }))}
              />
              <LawWhenSelect
                fields={keyedFields}
                value={r.when}
                disabled={disabled}
                onChange={(when) => setSpec((s) => ({ ...s, legal_rules: updateAt(s.legal_rules, i, { when }) }))}
              />
              <RowActions
                index={i}
                total={law.length}
                disabled={disabled}
                label="section"
                onMove={(d) => setSpec((s) => ({ ...s, legal_rules: move(s.legal_rules, i, d) }))}
                onRemove={() => setSpec((s) => ({ ...s, legal_rules: removeAt(s.legal_rules, i) }))}
              />
            </div>
          ))}
        </div>
        {!disabled && (
          <button
            type="button"
            className="pb-btn pb-btn--ghost pb-btn--sm"
            onClick={() =>
              setSpec((s) => ({
                ...s,
                legal_rules: [...arr(s.legal_rules), { act: "", section: "", use: "", mandatory: true, when: null }],
              }))
            }
          >
            <LuPlus /> Add a section
          </button>
        )}
      </section>

      {/* 4. Paragraphs */}
      <section className="pb-sec">
        <SectionHead n={4} title="Paragraphs, in order">
          Tell the AI what each paragraph must say. It follows this order.
        </SectionHead>
        <div className="pb-cards">
          {paras.map((p, i) => (
            <div className="pb-card-row pb-para" key={p.key || `p${i}`}>
              <span className="pb-para-n">{i + 1}</span>
              <div className="pb-stack">
                <input
                  className="pb-input"
                  disabled={disabled}
                  value={p.heading || ""}
                  placeholder="Heading (optional)"
                  aria-label="Heading"
                  onChange={(e) => setSpec((s) => ({ ...s, structure: updateAt(s.structure, i, { heading: e.target.value }) }))}
                />
                <label className="pb-check">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={p.mandatory !== false}
                    onChange={(e) => setSpec((s) => ({ ...s, structure: updateAt(s.structure, i, { mandatory: e.target.checked }) }))}
                  />
                  Always include
                </label>
              </div>
              <textarea
                className="pb-input pb-autogrow"
                rows={3}
                disabled={disabled}
                value={p.guide || ""}
                placeholder="What this paragraph must say"
                aria-label="What this paragraph must say"
                onChange={(e) => setSpec((s) => ({ ...s, structure: updateAt(s.structure, i, { guide: e.target.value }) }))}
              />
              <RowActions
                index={i}
                total={paras.length}
                disabled={disabled}
                label={`paragraph ${i + 1}`}
                onMove={(d) => setSpec((s) => ({ ...s, structure: move(s.structure, i, d) }))}
                onRemove={() => setSpec((s) => ({ ...s, structure: removeAt(s.structure, i) }))}
              />
            </div>
          ))}
        </div>
        {!disabled && (
          <button
            type="button"
            className="pb-btn pb-btn--ghost pb-btn--sm"
            onClick={() => setSpec((s) => ({ ...s, structure: [...arr(s.structure), { key: "", heading: null, mandatory: true, guide: "" }] }))}
          >
            <LuPlus /> Add a paragraph
          </button>
        )}
      </section>

      {/* 5. Warnings */}
      <section className="pb-sec">
        <SectionHead n={5} title="Warnings for the advocate">
          Shown on the draft when the situation applies.
        </SectionHead>
        <div className="pb-cards">
          {rules.map((r, i) => (
            <div className="pb-card-row pb-warn" key={r.id || `w${i}`}>
              <div className="pb-warn-main">
                <div className="pb-warn-when">
                  <span className="pb-when-label">When</span>
                  <ConditionEditor
                    fields={keyedFields}
                    value={r.when}
                    disabled={disabled}
                    onChange={(when) => setSpec((s) => ({ ...s, risk_rules: updateAt(s.risk_rules, i, { when }) }))}
                  />
                  <span className="pb-arrow" aria-hidden="true">
                    →
                  </span>
                  <select
                    className={`pb-input pb-sev pb-sev--${r.severity || "medium"}`}
                    disabled={disabled}
                    value={r.severity || "medium"}
                    aria-label="Severity"
                    onChange={(e) => setSpec((s) => ({ ...s, risk_rules: updateAt(s.risk_rules, i, { severity: e.target.value }) }))}
                  >
                    {SEVERITY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  className="pb-input pb-autogrow"
                  rows={2}
                  disabled={disabled}
                  value={r.message || ""}
                  placeholder="What the advocate should check"
                  aria-label="Warning text"
                  onChange={(e) => setSpec((s) => ({ ...s, risk_rules: updateAt(s.risk_rules, i, { message: e.target.value }) }))}
                />
              </div>
              <RowActions
                index={i}
                total={rules.length}
                disabled={disabled}
                label="warning"
                onMove={(d) => setSpec((s) => ({ ...s, risk_rules: move(s.risk_rules, i, d) }))}
                onRemove={() => setSpec((s) => ({ ...s, risk_rules: removeAt(s.risk_rules, i) }))}
              />
            </div>
          ))}
        </div>
        {!disabled && (
          <button
            type="button"
            className="pb-btn pb-btn--ghost pb-btn--sm"
            disabled={!keyedFields.length}
            title={!keyedFields.length ? "Add a fact first — warnings depend on facts" : undefined}
            onClick={() => {
              const f = keyedFields[0];
              setSpec((s) => ({
                ...s,
                risk_rules: [...arr(s.risk_rules), { id: "", when: buildWhen({ field: f.key, op: defaultOp(f.type), values: [] }), severity: "medium", message: "" }],
              }));
            }}
          >
            <LuPlus /> Add a warning
          </button>
        )}
      </section>

      {/* 6. Checklist */}
      <section className="pb-sec">
        <SectionHead n={6} title="Checklist for the reviewing advocate" />
        <textarea
          className="pb-input"
          rows={6}
          disabled={disabled}
          placeholder="One point per line"
          value={lines(spec.review_items)}
          onChange={(e) => set({ review_items: fromLines(e.target.value) })}
          aria-label="Checklist for the reviewing advocate"
        />
      </section>
    </div>
  );
};

/* ================================================================
   Read tab
   ================================================================ */
const ReadTab = ({ spec, categoryOptions, deadlineOptions }) => {
  const fields = arr(spec.fields);
  const dl = spec.deadlines?.rule ?? spec.deadlines?.engine;
  return (
    <div className="pb-read">
      <dl className="pb-dl">
        <dt>Title</dt>
        <dd>
          <b>{spec.title || "–"}</b> {spec.short_title && <span className="pb-muted">({spec.short_title})</span>}
        </dd>
        <dt>Kind · area</dt>
        <dd>
          {labelOf(categoryOptions, spec.category)} · {spec.matter_type || "–"}
        </dd>
        <dt>Advocate acts for</dt>
        <dd>{spec.side_label || "–"}</dd>
        <dt>Purpose</dt>
        <dd>{spec.purpose || "–"}</dd>
        <dt>Users can ask for it as</dt>
        <dd>{arr(spec.aliases).length ? arr(spec.aliases).join(" · ") : "—"}</dd>
        <dt>Documents the client has</dt>
        <dd>{arr(spec.documents_expected).length ? arr(spec.documents_expected).join(" · ") : "—"}</dd>
        <dt>Time limits</dt>
        <dd>{dl ? labelOf(deadlineOptions, dl) : "No deadline rule"}</dd>
        <dt>Important document</dt>
        <dd>{spec.high_impact ? "Yes — the reviewer always gets a checklist" : "No"}</dd>
      </dl>

      <h4 className="pb-read-h">Facts the draft needs ({fields.length})</h4>
      {fields.length ? (
        <div className="pb-table-wrap pb-table-wrap--inner">
          <table className="pb-table">
            <thead>
              <tr>
                <th>Fact</th>
                <th>What kind</th>
                <th>How important</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.key}>
                  <td data-label="Fact">
                    {f.label}
                    {f.type === "enum" && Object.keys(f.choices || {}).length > 0 && (
                      <span className="pb-choices">{Object.values(f.choices).join(" · ")}</span>
                    )}
                  </td>
                  <td data-label="What kind">{labelOf(FIELD_TYPES, f.type)}</td>
                  <td data-label="How important">
                    <span className={`pb-req pb-req--${f.required}`}>{labelOf(REQUIRED_OPTIONS, f.required)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="pb-muted">None</p>
      )}

      <h4 className="pb-read-h">Law</h4>
      {arr(spec.legal_rules).length ? (
        <ul className="pb-read-list">
          {spec.legal_rules.map((r, i) => (
            <li key={i}>
              <b>
                {r.act} s.{r.section}
              </b>{" "}
              — {r.use || "–"}
              <span className="pb-muted"> ({describeWhen(r.when, fields)})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pb-muted">None</p>
      )}

      <h4 className="pb-read-h">Paragraphs, in order</h4>
      {arr(spec.structure).length ? (
        <ol className="pb-read-list pb-read-ol">
          {spec.structure.map((p, i) => (
            <li key={p.key || i}>
              {p.heading && <b>{p.heading}: </b>}
              {p.guide}
              {p.mandatory === false && <span className="pb-tag">only when relevant</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="pb-muted">None</p>
      )}

      <h4 className="pb-read-h">Warnings for the advocate</h4>
      {arr(spec.risk_rules).length ? (
        <ul className="pb-read-list">
          {spec.risk_rules.map((r, i) => (
            <li key={r.id || i}>
              <span className={`pb-sev-tag pb-sev--${r.severity}`}>{labelOf(SEVERITY_OPTIONS, r.severity)}</span>{" "}
              <span className="pb-muted">When {describeWhen(r.when, fields)}:</span> {r.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="pb-muted">None</p>
      )}

      <h4 className="pb-read-h">Checklist for the reviewing advocate</h4>
      {arr(spec.review_items).length ? (
        <ul className="pb-read-list pb-read-checks">
          {spec.review_items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="pb-muted">None</p>
      )}
    </div>
  );
};

/* ================================================================
   Checks tab
   ================================================================ */
const ChecksTab = ({ checks, statutes, onRun, running, dirty }) => {
  const errors = arr(checks?.errors);
  const warnings = arr(checks?.warnings);
  const s = checks?.summary || {};
  const rows = statuteRows(statutes);
  return (
    <div className="pb-checks">
      {!checks ? (
        <p className="pb-note">Not checked yet — click Run checks.</p>
      ) : errors.length ? (
        <p className="pb-banner pb-banner--bad">
          <LuCircleAlert /> {errors.length} error{errors.length > 1 ? "s" : ""} — fix before sending for approval.
        </p>
      ) : (
        <p className="pb-banner pb-banner--good">
          <LuCircleCheck /> No errors — ready to send for approval
          {warnings.length ? `, ${warnings.length} thing${warnings.length > 1 ? "s" : ""} worth a look.` : "."}
        </p>
      )}
      {dirty && <p className="pb-note">You have unsaved changes — checks show the last saved version.</p>}

      {checks && (
        <p className="pb-summary">
          {s.facts ?? 0} facts ({s.critical_facts ?? 0} critical) · {s.law ?? 0} sections of law · {s.paragraphs ?? 0} paragraphs ·{" "}
          {s.warnings ?? 0} warnings · {s.review_items ?? 0} checklist points · deadline rule: {s.deadline_rule || "none"}
        </p>
      )}

      <div className="pb-issues">
        {errors.map((e, i) => (
          <div key={`e${i}`} className="pb-issue pb-issue--bad">
            <b>{e.where}</b> — {e.problem}
          </div>
        ))}
        {warnings.map((w, i) => (
          <div key={`w${i}`} className="pb-issue pb-issue--warn">
            <b>{w.where}</b> — {w.problem}
          </div>
        ))}
      </div>

      <h4 className="pb-read-h">Sections of law on IndiaCode</h4>
      <div className="pb-table-wrap pb-table-wrap--inner">
        <table className="pb-table">
          <thead>
            <tr>
              <th>Section</th>
              <th>Status</th>
              <th>Heading</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                <tr key={i}>
                  <td data-label="Section">{r.section}</td>
                  <td data-label="Status">
                    <span className={`pb-pill ${r.good ? "pb-pill--live" : "pb-pill--retired"}`}>{r.status}</span>
                  </td>
                  <td data-label="Heading">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer">
                        {r.heading || r.url}
                      </a>
                    ) : (
                      r.heading || "–"
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="pb-skel-row">
                <td colSpan={3} className="pb-muted">
                  No sections, or not checked yet — click Run checks.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <button type="button" className="pb-btn pb-btn--ghost" onClick={onRun} disabled={running}>
        {running ? <LuLoaderCircle className="pb-spin" /> : <LuRefreshCw />} Run checks again (with IndiaCode)
      </button>
    </div>
  );
};

/* ================================================================
   Try it tab
   ================================================================ */
const SKIP_KEYS = ["id", "run_id", "at", "by", "created_at", "mode", "matter", "version_id"];
const prettyKey = (k) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const ResultView = ({ data }) => {
  if (data == null) return null;
  if (typeof data !== "object") return <div className="pb-draft-text">{String(data)}</div>;
  const entries = Object.entries(data).filter(([k, v]) => !SKIP_KEYS.includes(k) && v !== null && v !== "" && !(Array.isArray(v) && !v.length));
  return (
    <div className="pb-result">
      {entries.map(([k, v]) => {
        if (typeof v === "string" && v.length > 140)
          return (
            <div key={k} className="pb-result-block">
              <span className="pb-result-k">{prettyKey(k)}</span>
              <div className="pb-draft-text">{v}</div>
            </div>
          );
        if (typeof v !== "object")
          return (
            <div key={k} className="pb-result-kv">
              <span className="pb-result-k">{prettyKey(k)}</span>
              <span>{String(v)}</span>
            </div>
          );
        if (Array.isArray(v) && v.every((x) => typeof x !== "object"))
          return (
            <div key={k} className="pb-result-block">
              <span className="pb-result-k">{prettyKey(k)}</span>
              <ul className="pb-read-list">
                {v.map((x, i) => (
                  <li key={i}>{String(x)}</li>
                ))}
              </ul>
            </div>
          );
        return (
          <div key={k} className="pb-result-block">
            <span className="pb-result-k">{prettyKey(k)}</span>
            <pre className="pb-json">{JSON.stringify(v, null, 2)}</pre>
          </div>
        );
      })}
    </div>
  );
};

const TryTab = ({ type, num, spec, runs, onRun }) => {
  const modes = arr(spec.modes).length ? spec.modes : ["professional", "quick"];
  const [matter, setMatter] = useState(SAMPLE_MATTER);
  const [mode, setMode] = useState(modes.includes("professional") ? "professional" : modes[0]);
  const [writeDraft, setWriteDraft] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [last, setLast] = useState(null);

  const run = async () => {
    if (!matter.trim()) return setError("Write a sample matter first.");
    setBusy(true);
    setError("");
    try {
      const res = await api("post", API.tryIt(type, num), {
        timeout: 0,
        data: { sample: matter.trim(), mode, generate: writeDraft },
      });
      setLast({ at: new Date().toISOString(), mode, result: res?.result ?? res?.run ?? res });
      onRun?.(res);
    } catch (err) {
      setError(errorText(err, "The try run failed."));
    } finally {
      setBusy(false);
    }
  };

  const history = arr(runs).slice().reverse();

  return (
    <div className="pb-try">
      <p className="pb-tip">Run this version on a made-up matter, exactly as a user would — without making it live. Nothing is shown to users.</p>
      <label className="pb-field">
        <span>Sample matter</span>
        <textarea className="pb-input" rows={5} value={matter} disabled={busy} onChange={(e) => setMatter(e.target.value)} />
      </label>
      <div className="pb-try-bar">
        <select className="pb-input pb-input--auto" value={mode} disabled={busy} onChange={(e) => setMode(e.target.value)} aria-label="Mode">
          {modes.map((m) => (
            <option key={m} value={m}>
              {prettyKey(m)}
            </option>
          ))}
        </select>
        <label className="pb-check">
          <input type="checkbox" checked={writeDraft} disabled={busy} onChange={(e) => setWriteDraft(e.target.checked)} />
          also write the draft
        </label>
        <button type="button" className="pb-btn pb-btn--primary pb-push" onClick={run} disabled={busy}>
          {busy ? <LuLoaderCircle className="pb-spin" /> : <LuPlay />} {busy ? "Running…" : "Try it"}
        </button>
      </div>
      {busy && <p className="pb-busy-note">This can take a minute when the draft is written too.</p>}
      {error && <p className="pb-form-error">{error}</p>}

      {last && (
        <div className="pb-run pb-run--new">
          <div className="pb-run-head">
            <b>Just now</b> · {prettyKey(last.mode)}
          </div>
          <ResultView data={last.result} />
        </div>
      )}
      {history.length > 0 && (
        <>
          <h4 className="pb-read-h">Earlier runs ({history.length})</h4>
          {history.map((r, i) => (
            <details key={r.id || r.run_id || i} className="pb-run">
              <summary className="pb-run-head">
                <b>{formatIST(r.at || r.created_at)}</b>
                {r.by?.name && ` · ${r.by.name}`}
                {r.mode && ` · ${prettyKey(r.mode)}`}
              </summary>
              {r.matter && <p className="pb-run-matter">{r.matter}</p>}
              <ResultView data={r.result ?? r} />
            </details>
          ))}
        </>
      )}
    </div>
  );
};

/* ================================================================
   Compare tab
   ================================================================ */
const ABOUT_KEYS = [
  ["title", "Full title"],
  ["short_title", "Short name"],
  ["category", "Kind of document"],
  ["matter_type", "Area of law"],
  ["side_label", "Advocate acts for"],
  ["purpose", "Purpose"],
  ["high_impact", "Important document"],
  ["aliases", "Other names"],
  ["documents_expected", "Documents the client has"],
  ["deadlines", "Time limits"],
];
const show = (v) => {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.join(" · ");
  if (typeof v === "object") return Object.keys(v).length ? JSON.stringify(v) : "—";
  return String(v);
};
// null, "", {} and [] all mean "nothing" — so {} vs missing is not a change
const blank = (v) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
const same = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const diffByKey = (oldList, newList, keyOf, nameOf, props) => {
  const items = [];
  const oldMap = new Map(arr(oldList).map((x, i) => [keyOf(x, i), x]));
  const newMap = new Map(arr(newList).map((x, i) => [keyOf(x, i), x]));
  newMap.forEach((x, k) => {
    if (!oldMap.has(k)) items.push({ kind: "added", text: nameOf(x) });
  });
  oldMap.forEach((x, k) => {
    if (!newMap.has(k)) items.push({ kind: "removed", text: nameOf(x) });
  });
  newMap.forEach((x, k) => {
    const o = oldMap.get(k);
    if (!o) return;
    props.forEach(([p, label, fmt]) => {
      if (!same(o[p], x[p])) items.push({ kind: "changed", text: `${nameOf(x)} — ${label}`, from: (fmt || show)(o[p]), to: (fmt || show)(x[p]) });
    });
  });
  return items;
};

const diffSpecs = (a, b) => {
  const about = ABOUT_KEYS.filter(([k]) => !same(a[k], b[k])).map(([k, label]) => ({ kind: "changed", text: label, from: show(a[k]), to: show(b[k]) }));
  const facts = diffByKey(a.fields, b.fields, (f) => f.key, (f) => f.label || f.key, [
    ["label", "wording"],
    ["type", "kind", (v) => labelOf(FIELD_TYPES, v)],
    ["required", "importance", (v) => labelOf(REQUIRED_OPTIONS, v)],
    ["choices", "choices", (v) => Object.values(v || {}).join(", ") || "—"],
    ["help", "hint"],
  ]);
  const lawKey = (r) => `${r.act}|${r.section}|${r.use}`;
  const law = diffByKey(a.legal_rules, b.legal_rules, lawKey, (r) => `${r.act} s.${r.section}${r.use ? ` — ${r.use.slice(0, 60)}${r.use.length > 60 ? "…" : ""}` : ""}`, [["when", "only when"]]);
  const paras = diffByKey(a.structure, b.structure, (p, i) => p.key || `#${i}`, (p) => p.heading || p.key || "paragraph", [
    ["heading", "heading"],
    ["guide", "what it says"],
    ["mandatory", "always include"],
  ]);
  const aOrder = arr(a.structure).map((p) => p.key).filter(Boolean).join();
  const bOrder = arr(b.structure).map((p) => p.key).filter(Boolean).join();
  if (aOrder !== bOrder && !paras.some((x) => x.kind !== "changed")) paras.push({ kind: "changed", text: "Paragraph order changed" });
  const warns = diffByKey(a.risk_rules, b.risk_rules, (r, i) => r.id || `#${i}`, (r) => r.message?.slice(0, 70) || r.id, [
    ["when", "when"],
    ["severity", "level", (v) => labelOf(SEVERITY_OPTIONS, v)],
    ["message", "text"],
  ]);
  const ra = arr(a.review_items);
  const rb = arr(b.review_items);
  const checklist = [
    ...rb.filter((x) => !ra.includes(x)).map((x) => ({ kind: "added", text: x })),
    ...ra.filter((x) => !rb.includes(x)).map((x) => ({ kind: "removed", text: x })),
  ];
  return [
    { title: "About this document", items: about },
    { title: "Facts the draft needs", items: facts },
    { title: "Law to cite", items: law },
    { title: "Paragraphs", items: paras },
    { title: "Warnings for the advocate", items: warns },
    { title: "Checklist", items: checklist },
  ];
};

/* ------------------------------------------------------------------
   Server diff: GET /versions/{num}/diff?against={other}
   { from, to, changed: { key: ... }, lists: { fields: { added, removed, changed, reordered }, ... } }
   The diff only names the items (keys / ids), so both specs are loaded too
   and used to show labels and what exactly changed in each item.
   ------------------------------------------------------------------ */
// GET /playbooks/{type}/versions/{n}/diff?against={m}
const diffPath = (type, n) => `/playbooks/${encodeURIComponent(type)}/versions/${n}/diff`;

const LIST_TITLES = {
  fields: "Facts the draft needs",
  legal_rules: "Law to cite",
  structure: "Paragraphs",
  risk_rules: "Warnings for the advocate",
  review_items: "Checklist",
  ingredients: "Ingredients",
  aliases: "Other names",
  documents_expected: "Documents the client has",
};
const ABOUT_LABELS = Object.fromEntries(ABOUT_KEYS);
const cut = (t, n = 90) => {
  const x = String(t ?? "");
  return x.length > n ? `${x.slice(0, n)}…` : x;
};

const LIST_SPECS = {
  fields: {
    find: (list, id) => list.find((f) => f.key === id),
    name: (f, id) => f?.label || id,
    props: [
      ["label", "Wording"],
      ["type", "Kind", (v) => labelOf(FIELD_TYPES, v)],
      ["required", "Importance", (v) => labelOf(REQUIRED_OPTIONS, v)],
      ["choices", "Choices", (v) => Object.values(v || {}).join(", ") || "—"],
      ["help", "Hint"],
    ],
  },
  legal_rules: {
    find: (list, id) => list.find((r) => `${r.act} s.${r.section}` === id || `${r.act}|${r.section}` === id),
    name: (r, id) => (r ? `${r.act} s.${r.section}` : id),
    props: [
      ["use", "Used for", (v) => cut(v, 200) || "—"],
      ["when", "Only when", (v, fields) => describeWhen(v, fields)],
      ["mandatory", "Must cite", show],
    ],
  },
  structure: {
    find: (list, id) => list.find((p) => p.key === id),
    name: (p, id) => p?.heading || (p?.guide ? cut(p.guide, 70) : id),
    props: [
      ["heading", "Heading"],
      ["guide", "What it says", (v) => cut(v, 200) || "—"],
      ["mandatory", "Always include", show],
    ],
  },
  risk_rules: {
    find: (list, id) => list.find((r) => r.id === id),
    name: (r, id) => (r?.message ? cut(r.message, 80) : id),
    props: [
      ["when", "When", (v, fields) => describeWhen(v, fields)],
      ["severity", "Level", (v) => labelOf(SEVERITY_OPTIONS, v)],
      ["message", "Text", (v) => cut(v, 200)],
    ],
  },
};

const settingChange = (key, val, oldSpec, newSpec) => {
  let from;
  let to;
  if (Array.isArray(val) && val.length === 2) [from, to] = val;
  else if (val && typeof val === "object" && ("before" in val || "after" in val || "old" in val || "new" in val || "from" in val || "to" in val)) {
    from = val.before ?? val.old ?? val.from;
    to = val.after ?? val.new ?? val.to;
  } else {
    from = oldSpec?.[key];
    to = newSpec?.[key];
  }
  const fmt = key === "category" ? (v) => v : show;
  return { kind: "changed", text: ABOUT_LABELS[key] || prettyKey(key), from: fmt(from), to: fmt(to) };
};

const buildServerDiff = (res, oldSpec, newSpec) => {
  const sections = [];
  const settings = Object.entries(res?.changed || {}).map(([k, v]) => settingChange(k, v, oldSpec, newSpec));
  sections.push({ key: "settings", title: "Changed settings", items: settings });

  Object.entries(res?.lists || {}).forEach(([listKey, d]) => {
    const cfg = LIST_SPECS[listKey];
    const oldList = arr(oldSpec?.[listKey]);
    const newList = arr(newSpec?.[listKey]);
    const fieldsForWhen = arr(newSpec?.fields);
    const name = (item, id) => (cfg ? cfg.name(item, id) : typeof id === "string" ? id : show(id));
    const find = (list, id) => (cfg ? cfg.find(list, id) : undefined);
    const items = [];

    arr(d?.added).forEach((id) => items.push({ kind: "added", text: name(find(newList, id), id), id }));
    arr(d?.removed).forEach((id) => items.push({ kind: "removed", text: name(find(oldList, id), id), id }));
    arr(d?.changed).forEach((id) => {
      const o = find(oldList, id);
      const n = find(newList, id);
      const props = [];
      if (cfg && o && n) {
        cfg.props.forEach(([p, label, fmt]) => {
          if (!same(o[p], n[p])) {
            const f = fmt || show;
            props.push({ label, from: f(o[p], fieldsForWhen), to: f(n[p], fieldsForWhen) });
          }
        });
        if (!props.length && !same(o, n)) {
          const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => !same(o[k], n[k]));
          keys.forEach((k) => props.push({ label: prettyKey(k), from: show(o[k]), to: show(n[k]) }));
        }
      }
      items.push({ kind: "changed", text: name(n || o, id), id, props, bothFound: Boolean(o && n) });
    });
    if (d?.reordered) items.push({ kind: "changed", text: "Order changed", props: [] });

    sections.push({ key: listKey, title: LIST_TITLES[listKey] || prettyKey(listKey), items });
  });
  return sections;
};

const DiffItem = ({ it }) => {
  const [open, setOpen] = useState(false);
  const props = arr(it.props);
  const many = props.length > 2;
  const shown = many && !open ? props.slice(0, 2) : props;
  return (
    <li className={`pb-diff-${it.kind}`}>
      <span className="pb-diff-mark">{it.kind === "added" ? "+" : it.kind === "removed" ? "−" : "~"}</span>
      <div className="pb-diff-body">
        <span className="pb-diff-name">
          {it.text}
          {it.id && it.id !== it.text && <code className="pb-diff-id">{it.id}</code>}
        </span>
        {it.from !== undefined && (
          <div className="pb-diff-vals">
            <del>{it.from}</del>
            <ins>{it.to}</ins>
          </div>
        )}
        {shown.map((p, i) => (
          <div key={i} className="pb-diff-prop">
            <span className="pb-diff-prop-k">{p.label}</span>
            <del>{p.from}</del>
            <span className="pb-diff-arrow" aria-hidden="true">
              →
            </span>
            <ins>{p.to}</ins>
          </div>
        ))}
        {many && (
          <button type="button" className="pb-link-btn pb-diff-more" onClick={() => setOpen((x) => !x)}>
            {open ? "Show less" : `+${props.length - 2} more`}
          </button>
        )}
        {it.kind === "changed" && it.bothFound && !props.length && it.from === undefined && (
          <span className="pb-diff-none">Only internal details changed</span>
        )}
      </div>
    </li>
  );
};

const CompareTab = ({ type, num, spec, versions }) => {
  const others = versions.filter((v) => v.number !== num);
  const defaultOther = others.find((v) => v.number < num)?.number ?? others[0]?.number ?? null;
  const [other, setOther] = useState(defaultOther);
  const [result, setResult] = useState(null); // { sections, raw, from, to }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [onlyKind, setOnlyKind] = useState("all");

  useEffect(() => {
    if (!other) return undefined;
    let alive = true;
    setLoading(true);
    setError("");
    setResult(null);
    (async () => {
      // the other version's spec gives labels + per-item details; failure is not fatal
      const otherReq = api("get", API.version(type, other))
        .then((r) => (r?.version ?? r)?.spec || null)
        .catch(() => null);
      try {
        const res = await api("get", diffPath(type, num), { params: { against: other } });
        const otherSpec = await otherReq;
        const from = res?.from ?? Math.min(num, other);
        const to = res?.to ?? Math.max(num, other);
        const oldSpec = from === num ? spec : otherSpec;
        const newSpec = to === num ? spec : otherSpec;
        if (alive) setResult({ sections: buildServerDiff(res, oldSpec, newSpec), raw: res, from, to });
      } catch (err) {
        if (err?.response?.status === 404 || err?.response?.status === 405) {
          // no diff endpoint -> compare the two specs in the browser
          const otherSpec = await otherReq;
          if (!otherSpec) {
            if (alive) setError(`Could not load v${other}.`);
          } else {
            const older = other < num;
            const sections = (older ? diffSpecs(otherSpec, spec) : diffSpecs(spec, otherSpec)).map((x) => ({ ...x, key: x.title }));
            if (alive) setResult({ sections, raw: null, from: Math.min(num, other), to: Math.max(num, other) });
          }
        } else if (alive) setError(errorText(err, `Could not compare with v${other}.`));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [type, num, other, spec]);

  if (!others.length) return <p className="pb-note">This is the only version — nothing to compare yet.</p>;

  const all = arr(result?.sections);
  const count = (k) => all.reduce((n, s) => n + s.items.filter((i) => i.kind === k && i.text !== "Order changed").length, 0);
  const totals = { added: count("added"), removed: count("removed"), changed: count("changed") };
  const total = totals.added + totals.removed + totals.changed + all.reduce((n, s) => n + s.items.filter((i) => i.text === "Order changed").length, 0);
  const sections = all
    .map((s) => ({ ...s, items: onlyKind === "all" ? s.items : s.items.filter((i) => i.kind === onlyKind) }))
    .filter((s) => s.items.length);

  return (
    <div className="pb-compare">
      <div className="pb-compare-bar">
        <span>
          <b>v{num}</b> compared with
        </span>
        <select className="pb-input pb-input--auto" value={other ?? ""} onChange={(e) => setOther(Number(e.target.value))} aria-label="Compare with">
          {others.map((v) => (
            <option key={v.number} value={v.number}>
              v{v.number} ({statusLabel(v.status)})
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="pb-note">Comparing with v{other}…</p>}
      {error && <p className="pb-form-error">{error}</p>}

      {!loading && !error && result && (
        <>
          <div className="pb-diff-summary">
            <span className="pb-muted">
              Changes from <b>v{result.from}</b> to <b>v{result.to}</b>:
            </span>
            {[
              ["all", `All ${total}`],
              ["added", `+${totals.added} added`],
              ["changed", `~${totals.changed} changed`],
              ["removed", `−${totals.removed} removed`],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`pb-diff-chip pb-diff-chip--${k}${onlyKind === k ? " is-active" : ""}`}
                onClick={() => setOnlyKind(k)}
                disabled={k !== "all" && !totals[k]}
              >
                {label}
              </button>
            ))}
          </div>

          {total === 0 && all.every((s) => !s.items.length) && <p className="pb-note">No differences between v{result.from} and v{result.to}.</p>}

          {all.some((s) => s.key === "settings") && !all.find((s) => s.key === "settings").items.length && onlyKind === "all" && total > 0 && (
            <p className="pb-note pb-diff-nosettings">Settings (title, kind, purpose…) are the same.</p>
          )}

          {sections.map((s) => (
            <div key={s.key || s.title} className="pb-diff-sec">
              <h4 className="pb-read-h">
                {s.title} <span className="pb-sec-count">({s.items.length})</span>
              </h4>
              <ul className="pb-diff">
                {s.items.map((it, i) => (
                  <DiffItem key={`${it.id || it.text}${i}`} it={it} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </div>
  );
};

/* ================================================================
   Comments tab
   ================================================================ */
const CommentsTab = ({ comments, onAdd, onResolve }) => {
  const [text, setText] = useState("");
  const [section, setSection] = useState("");
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(null);
  const list = arr(comments);
  const open = list.filter((c) => !c.resolved);
  const done = list.filter((c) => c.resolved);
  const sectionLabel = (s) => (s ? COMMENT_SECTIONS.find((o) => o.value === s)?.label || s : "The whole playbook");

  const add = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const ok = await onAdd({ text: text.trim(), section: section || null });
    setBusy(false);
    if (ok) setText("");
  };

  const renderComment = (c) => (
    <li key={c.comment_id || c.at} className={`pb-comment${c.resolved ? " is-resolved" : ""}${c.by?.role === "AI" ? " is-ai" : ""}`}>
      <div className="pb-comment-head">
        <span className="pb-avatar" aria-hidden="true">
          {c.by?.role === "AI" ? <LuSparkles /> : (c.by?.name || "?").slice(0, 1)}
        </span>
        <b>{c.by?.name || "Someone"}</b>
        <span className="pb-tag">{sectionLabel(c.section)}</span>
        <span className="pb-muted pb-comment-at">{formatIST(c.at)}</span>
      </div>
      <p>{c.text}</p>
      {!c.resolved && c.comment_id && (
        <button
          type="button"
          className="pb-link-btn"
          disabled={resolving === c.comment_id}
          onClick={async () => {
            setResolving(c.comment_id);
            await onResolve(c.comment_id);
            setResolving(null);
          }}
        >
          {resolving === c.comment_id ? "Resolving…" : "Mark resolved"}
        </button>
      )}
      {c.resolved && <span className="pb-resolved">Resolved</span>}
    </li>
  );

  return (
    <div className="pb-comments">
      {!list.length && <p className="pb-note">No comments yet.</p>}
      {open.length > 0 && <ul className="pb-comment-list">{open.map(renderComment)}</ul>}
      {done.length > 0 && (
        <details className="pb-done">
          <summary>{done.length} resolved</summary>
          <ul className="pb-comment-list">{done.map(renderComment)}</ul>
        </details>
      )}
      <div className="pb-comment-form">
        <label className="pb-field">
          <span>Comment</span>
          <textarea className="pb-input" rows={3} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="pb-comment-side">
          <label className="pb-field">
            <span>About</span>
            <select className="pb-input" value={section} disabled={busy} onChange={(e) => setSection(e.target.value)}>
              {COMMENT_SECTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="pb-btn pb-btn--primary pb-btn--block" disabled={busy || !text.trim()} onClick={add}>
            {busy && <LuLoaderCircle className="pb-spin" />} Add comment
          </button>
        </div>
      </div>
    </div>
  );
};

/* ================================================================
   History tab
   ================================================================ */
const HistoryTab = ({ events }) => {
  const list = arr(events)
    .slice()
    .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  if (!list.length) return <p className="pb-note">No history yet.</p>;
  return (
    <div className="pb-table-wrap pb-table-wrap--inner">
      <table className="pb-table">
        <thead>
          <tr>
            <th>When</th>
            <th>Who</th>
            <th>What</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {list.map((e, i) => (
            <tr key={i}>
              <td data-label="When" className="pb-nowrap">
                {formatIST(e.at)}
              </td>
              <td data-label="Who">{e.by?.name || "–"}</td>
              <td data-label="What">
                <span className="pb-event">{String(e.event || "–").replace(/_/g, " ")}</span>
              </td>
              <td data-label="Note">{e.note || <span className="pb-muted">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ================================================================
   Detail page
   ================================================================ */
// POST /playbooks/{type}/retire  { note }  (confirmed) — users stop being offered this document type
const retirePath = (type) => `/playbooks/${encodeURIComponent(type)}/retire`;

// readOnly + renderActions are used by the "Playbooks to approve" page:
// no editing, and the approver's buttons (Withdraw / Request changes / Approve) replace the author's.
const PlaybookDetail = ({ type, initialVersion, listMeta, reference, categoryOptions, onBack, onVersionChange, readOnly = false, renderActions, backLabel = "All playbooks" }) => {
  const [meta, setMeta] = useState(listMeta || null);
  const [versions, setVersions] = useState([]);
  const [pbLoading, setPbLoading] = useState(true);
  const [pbError, setPbError] = useState("");

  const [num, setNum] = useState(initialVersion);
  const [version, setVersion] = useState(null);
  const [vLoading, setVLoading] = useState(false);
  const [vError, setVError] = useState("");

  const [spec, setSpecState] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [tab, setTab] = useState("edit");

  const [action, setAction] = useState(null); // { kind: submit | discard | newdraft | leave, go? }
  const [actionNote, setActionNote] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const acts = useMemo(() => {
    const list = toOptions(reference?.acts ?? reference?.known_acts).map((o) => o.label);
    return list.length ? list : DEFAULT_ACTS;
  }, [reference]);
  const deadlineOptions = useMemo(
    () => toOptions(reference?.deadline_rules ?? reference?.deadlines ?? reference?.deadline_engines),
    [reference]
  );

  const setSpec = useCallback((updater) => {
    setSpecState((s) => (typeof updater === "function" ? updater(s) : updater));
    setDirty(true);
  }, []);

  /* ---------- load ---------- */
  const applyVersion = useCallback(
    (v) => {
      if (!v) return;
      setVersion(v);
      setSpecState(clone(v.spec || {}));
      setDirty(false);
      setNum(v.number);
      setVersions((list) => {
        const s = summariseVersion(v);
        const has = list.some((x) => x.number === v.number);
        const next = has ? list.map((x) => (x.number === v.number ? { ...x, ...s } : x)) : [...list, s];
        return next.sort((a, b) => b.number - a.number);
      });
    },
    []
  );

  const loadVersion = useCallback(
    async (n) => {
      setVLoading(true);
      setVError("");
      try {
        const res = await api("get", API.version(type, n));
        applyVersion(res?.version ?? res);
        onVersionChange?.(n);
      } catch (err) {
        setVError(errorText(err, `Could not load v${n}.`));
      } finally {
        setVLoading(false);
      }
    },
    [type, applyVersion, onVersionChange]
  );

  const loadPlaybook = useCallback(
    async (preferNumber) => {
      setPbLoading(true);
      setPbError("");
      let pbMeta = listMeta || null;
      let list = [];
      try {
        const res = await api("get", API.playbook(type));
        const pb = res?.playbook ?? res ?? {};
        pbMeta = { ...(listMeta || {}), ...pb };
        list = arr(res?.versions ?? pb.versions).map(summariseVersion);
      } catch (err) {
        if (!listMeta) {
          setPbError(errorText(err, "Could not load this playbook."));
          setPbLoading(false);
          return;
        }
      }
      // no versions list from the API -> fetch each version by number
      if (!list.length) {
        const latest = pbMeta?.latest_version ?? pbMeta?.latest?.number ?? preferNumber ?? 1;
        const got = await Promise.all(
          Array.from({ length: latest }, (_, i) => i + 1).map((n) =>
            api("get", API.version(type, n))
              .then((r) => summariseVersion(r?.version ?? r))
              .catch(() => null)
          )
        );
        list = got.filter(Boolean);
      }
      list.sort((a, b) => b.number - a.number);
      setMeta(pbMeta);
      setVersions(list);
      setPbLoading(false);
      const target = preferNumber && list.some((v) => v.number === preferNumber) ? preferNumber : list[0]?.number;
      if (target) loadVersion(target);
      else setPbError("This playbook has no versions.");
    },
    [type, listMeta, loadVersion]
  );

  useEffect(() => {
    loadPlaybook(initialVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  // keep listMeta fresh when the list finishes loading after us
  useEffect(() => {
    if (listMeta) setMeta((m) => ({ ...listMeta, ...(m || {}) }));
  }, [listMeta]);

  // a retired playbook can still have a draft worked on — only readOnly and the status decide
  const editable = Boolean(version && !readOnly && EDITABLE_STATUSES.includes(version.status));
  useEffect(() => {
    if (version && !editable && tab === "edit") setTab("read");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, version?.number]);

  // warn before closing the browser tab with unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const onBefore = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  const guard = (go) => (dirty ? setAction({ kind: "leave", go }) : go());

  /* ---------- actions ---------- */
  const save = async () => {
    if (!version || !spec) return;
    setSaving(true);
    const cleaned = cleanSpec(spec);
    try {
      const res = await api(SAVE_METHOD, API.save(type, version.number), {
        data: { spec: cleaned, note: note.trim() || null, expected_rev: version.rev },
      });
      const v = res?.version ?? res;
      applyVersion(v?.spec ? v : { ...version, ...(v || {}), spec: cleaned, rev: v?.rev ?? (version.rev ?? 0) + 1 });
      setNote("");
      toast.success("Saved.");
    } catch (err) {
      if (isConflict(err)) {
        toast.error("Someone else saved this version just now. Reloading — copy your changes first if you need them.");
        loadVersion(version.number);
      } else {
        toast.error(errorText(err, "Could not save."));
      }
    } finally {
      setSaving(false);
    }
  };

  const runChecks = async () => {
    if (!version) return;
    if (dirty) return toast.info("Save your changes first — checks run on the saved version.");
    setChecking(true);
    try {
      const res = await api("post", API.checks(type, version.number), { params: { statutes: true }, timeout: 0 });
      const v = res?.version ?? res;
      if (v?.spec && v?.number) applyVersion(v);
      else if (v?.checks || v?.statutes !== undefined)
        setVersion((cur) => ({ ...cur, checks: v.checks ?? cur.checks, statutes: v.statutes ?? cur.statutes }));
      else if (v?.errors) setVersion((cur) => ({ ...cur, checks: v }));
      setTab("checks");
      toast.success("Checks finished.");
    } catch (err) {
      toast.error(errorText(err, "Could not run the checks."));
    } finally {
      setChecking(false);
    }
  };

  const openAction = (kind) => {
    if ((kind === "submit" || kind === "discard") && dirty && kind === "submit") {
      return toast.info("Save your changes first.");
    }
    if (kind === "submit" && version?.checks && version.checks.ok === false) {
      setTab("checks");
      return toast.error("Fix the errors in Checks before sending for approval.");
    }
    setActionNote("");
    setActionError("");
    setAction({ kind });
  };

  const doAction = async () => {
    if (!action || !version) return;
    if (action.kind === "leave") {
      const go = action.go;
      setAction(null);
      setDirty(false);
      go();
      return;
    }
    setActionBusy(true);
    setActionError("");
    try {
      if (action.kind === "submit") {
        const res = await api("post", API.submit(type, version.number), { data: { note: actionNote.trim() || null, expected_rev: version.rev } });
        toast.success("Sent for approval.");
        const v = res?.version ?? res;
        if (v?.spec) applyVersion(v);
        else loadVersion(version.number);
        setMeta((m) => ({ ...(m || {}), latest: { ...(m?.latest || {}), status: v?.status || "in_review" } }));
      } else if (action.kind === "discard") {
        // DELETE /versions/{n}  -> { discarded: "type@vN" }
        await api("delete", API.discard(type, version.number));
        toast.success(`v${version.number} discarded.`);
        setDirty(false);
        const rest = versions.filter((v) => v.number !== version.number);
        if (!rest.length) {
          setAction(null);
          onBack();
          return;
        }
        loadPlaybook(rest[0].number);
      } else if (action.kind === "newdraft") {
        // POST /versions/{n}/copy  { note }  -> 201 + the new draft version
        const res = await api("post", API.newDraft(type, version.number), {
          data: { note: actionNote.trim() || `copied from version ${version.number}` },
        });
        const v = res?.version ?? res;
        toast.success(`v${v?.number ?? ""} draft created.`);
        if (v?.spec) {
          applyVersion(v);
          onVersionChange?.(v.number);
          setTab("edit");
        } else loadPlaybook();
      } else if (action.kind === "retire") {
        // POST /playbooks/{type}/retire  { note }  — note is required
        if (!actionNote.trim()) {
          setActionError("Write why this playbook is being retired.");
          setActionBusy(false);
          return;
        }
        await api("post", retirePath(type), { data: { note: actionNote.trim() } });
        toast.success("Playbook retired — users no longer get this document type.");
        setMeta((m) => ({ ...(m || {}), retired: true, retired_at: new Date().toISOString() }));
        loadPlaybook(version.number);
      }
      setAction(null);
    } catch (err) {
      setActionError(isConflict(err) ? "This version changed while you were looking at it. Close and try again." : errorText(err, "That did not work."));
    } finally {
      setActionBusy(false);
    }
  };

  const addComment = async ({ text, section }) => {
    try {
      const res = await api("post", API.comments(type, version.number), { data: { text, section } });
      if (Array.isArray(res?.comments)) setVersion((v) => ({ ...v, comments: res.comments }));
      else if (res?.version?.comments) setVersion((v) => ({ ...v, comments: res.version.comments }));
      else if (res?.comment_id || res?.text) setVersion((v) => ({ ...v, comments: [...arr(v.comments), res] }));
      else {
        const fresh = await api("get", API.version(type, version.number));
        setVersion((v) => ({ ...v, comments: (fresh?.version ?? fresh)?.comments ?? v.comments }));
      }
      return true;
    } catch (err) {
      toast.error(errorText(err, "Could not add the comment."));
      return false;
    }
  };

  const resolveComment = async (id) => {
    try {
      // PATCH /versions/{n}/comments/{id}  { resolved: true }  -> the updated comment
      const res = await api("patch", API.resolve(type, version.number, id), { data: { resolved: true } });
      const updated = res?.comment_id ? res : { resolved: true };
      setVersion((v) => ({ ...v, comments: arr(v.comments).map((c) => (c.comment_id === id ? { ...c, ...updated } : c)) }));
    } catch (err) {
      toast.error(errorText(err, "Could not resolve the comment."));
    }
  };

  /* ---------- render ---------- */
  const title = spec?.short_title || meta?.short_title || meta?.title || type;
  const errors = arr(version?.checks?.errors);
  const openComments = arr(version?.comments).filter((c) => !c.resolved).length;
  const latestDraft = versions.find((v) => EDITABLE_STATUSES.includes(v.status));

  const TABS = [
    ...(editable ? [{ key: "edit", label: "Edit", icon: LuPencil }] : []),
    { key: "read", label: "Read", icon: LuBookOpen },
    { key: "checks", label: "Checks", icon: errors.length ? LuTriangleAlert : LuShieldCheck, warn: errors.length > 0 },
    { key: "try", label: "Try it", icon: LuPlay },
    { key: "compare", label: "Compare", icon: LuGitCompareArrows },
    { key: "comments", label: openComments ? `Comments (${openComments})` : "Comments", icon: LuMessageSquare },
    { key: "history", label: "History", icon: LuHistory },
  ];

  return (
    <div className="pb-detail">
      <div className="pb-row pb-detail-top">
        <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => guard(onBack)}>
          <LuArrowLeft /> {backLabel}
        </button>
        <span className="pb-live-note">
          {meta?.retired ? (
            <>Retired — users don&apos;t see it</>
          ) : meta?.live_version ? (
            <>
              Users get: <b>v{meta.live_version}</b>
              {meta.source ? ` (${typeof meta.source === "string" ? meta.source : meta.source.kind})` : ""}
            </>
          ) : (
            <>Not live yet — users don&apos;t see it</>
          )}
        </span>
      </div>

      {pbError ? (
        <div className="pb-panel pb-empty pb-empty--error">
          <LuCircleAlert />
          <p>{pbError}</p>
          <button type="button" className="pb-btn pb-btn--ghost" onClick={() => loadPlaybook(num)}>
            Try again
          </button>
        </div>
      ) : (
        <div className="pb-detail-grid">
          {/* ---------- versions ---------- */}
          <aside className="pb-panel pb-versions">
            <h2 className="pb-versions-title" title={meta?.title}>
              {title}
            </h2>
            {pbLoading && !versions.length ? (
              <div className="pb-versions-list">
                <span className="pb-skel" />
                <span className="pb-skel" />
              </div>
            ) : (
              <ul className="pb-versions-list">
                {versions.map((v) => (
                  <li key={v.number}>
                    <button
                      type="button"
                      className={`pb-version${v.number === num ? " is-active" : ""}`}
                      onClick={() => v.number !== num && guard(() => loadVersion(v.number))}
                    >
                      <span className="pb-version-top">
                        <b>v{v.number}</b>
                        <StatusPill status={v.status} />
                        {meta?.live_version === v.number && v.status !== "live" && <span className="pb-pill pb-pill--live">Live</span>}
                      </span>
                      <span className="pb-version-meta">
                        {v.created_by?.name || "–"} · {formatIST(v.created_at)}
                      </span>
                      {v.note && <span className="pb-version-note">{v.note}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          {/* ---------- version panel ---------- */}
          <section className="pb-panel pb-main">
            {vError && (
              <div className="pb-empty pb-empty--error">
                <LuCircleAlert />
                <p>{vError}</p>
                <button type="button" className="pb-btn pb-btn--ghost" onClick={() => loadVersion(num)}>
                  Try again
                </button>
              </div>
            )}
            {!vError && (!version || !spec) && (
              <div className="pb-main-loading">
                <LuLoaderCircle className="pb-spin" /> Loading…
              </div>
            )}
            {!vError && version && spec && (
              <>
                <div className={`pb-main-head${vLoading ? " is-loading" : ""}`}>
                  <div className="pb-main-title">
                    <b>v{version.number}</b>
                    <StatusPill status={version.status} />
                    {version.rev != null && <span className="pb-muted">rev {version.rev}</span>}
                  </div>
                  <div className="pb-main-actions">
                    <button type="button" className="pb-btn pb-btn--ghost" onClick={runChecks} disabled={checking}>
                      {checking ? <LuLoaderCircle className="pb-spin" /> : <LuShieldCheck />} Run checks
                    </button>
                    {renderActions &&
                      renderActions({ type, version, meta, applyVersion, reload: () => loadPlaybook(version.number), setTab })}
                    {!renderActions && editable && (
                      <>
                        <button type="button" className="pb-btn pb-btn--primary" onClick={() => openAction("submit")}>
                          <LuSend /> Send for approval
                        </button>
                        <button type="button" className="pb-btn pb-btn--danger-ghost" onClick={() => openAction("discard")}>
                          <LuTrash2 /> Discard
                        </button>
                      </>
                    )}
                    {!renderActions && !readOnly && !editable && !latestDraft && (
                      <button type="button" className="pb-btn pb-btn--primary" onClick={() => openAction("newdraft")}>
                        <LuCopyPlus /> New draft from v{version.number}
                      </button>
                    )}
                    {!renderActions && !readOnly && !meta?.retired && (version.status === "live" || meta?.live_version === version.number) && (
                      <button type="button" className="pb-btn pb-btn--danger-ghost" onClick={() => openAction("retire")}>
                        <LuArchive /> Retire
                      </button>
                    )}
                  </div>
                </div>

                {meta?.retired && (
                  <p className="pb-banner pb-banner--info pb-banner--inset">
                    This playbook is retired — users are not offered it. A new version going live brings it back.
                  </p>
                )}

                {version.review_note && (
                  <p className="pb-banner pb-banner--good pb-banner--inset">
                    <span>
                      <b>
                        {version.status === "live" || version.status === "approved" || version.status === "superseded" ? "Approval note" : "Reviewer's note"}
                        {version.reviewed_by?.name ? ` by ${version.reviewed_by.name}` : ""}:
                      </b>{" "}
                      {version.review_note}
                    </span>
                  </p>
                )}

                {!readOnly && !editable && latestDraft && latestDraft.number !== version.number && (
                  <p className="pb-banner pb-banner--info pb-banner--inset">
                    v{latestDraft.number} is the draft being worked on.
                    <button type="button" className="pb-link-btn" onClick={() => loadVersion(latestDraft.number)}>
                      Open v{latestDraft.number}
                    </button>
                  </p>
                )}

                <nav className="pb-tabs" role="tablist">
                  {TABS.map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.key}
                        className={`pb-tab${tab === t.key ? " is-active" : ""}${t.warn ? " is-warn" : ""}`}
                        onClick={() => setTab(t.key)}
                      >
                        <Icon aria-hidden="true" /> {t.label}
                      </button>
                    );
                  })}
                </nav>

                <div className="pb-tab-body">
                  {tab === "edit" && editable && (
                    <>
                      {errors.length > 0 && (
                        <div className="pb-fixbox">
                          <b>Fix before sending for approval:</b>
                          <ul>
                            {errors.map((e, i) => (
                              <li key={i}>
                                {e.where} — {e.problem}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <EditTab
                        spec={spec}
                        setSpec={setSpec}
                        categoryOptions={categoryOptions}
                        deadlineOptions={deadlineOptions}
                        acts={acts}
                        disabled={saving}
                      />
                    </>
                  )}
                  {tab === "read" && <ReadTab spec={version.spec || {}} categoryOptions={categoryOptions} deadlineOptions={deadlineOptions} />}
                  {tab === "checks" && (
                    <ChecksTab checks={version.checks} statutes={version.statutes} onRun={runChecks} running={checking} dirty={dirty} />
                  )}
                  {tab === "try" && (
                    <TryTab
                      key={version.number}
                      type={type}
                      num={version.number}
                      spec={version.spec || {}}
                      runs={version.try_runs}
                      onRun={(res) => {
                        if (Array.isArray(res?.try_runs)) setVersion((v) => ({ ...v, try_runs: res.try_runs }));
                      }}
                    />
                  )}
                  {tab === "compare" && <CompareTab key={version.number} type={type} num={version.number} spec={version.spec || {}} versions={versions} />}
                  {tab === "comments" && <CommentsTab comments={version.comments} onAdd={addComment} onResolve={resolveComment} />}
                  {tab === "history" && <HistoryTab events={version.events} />}
                </div>

                {tab === "edit" && editable && (
                  <div className="pb-savebar">
                    <span className={`pb-save-state${dirty ? " is-dirty" : ""}`}>{saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}</span>
                    <input
                      className="pb-input"
                      value={note}
                      placeholder="What did you change? (optional)"
                      aria-label="What did you change?"
                      onChange={(e) => setNote(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && dirty && save()}
                    />
                    <button type="button" className="pb-btn pb-btn--primary" onClick={save} disabled={saving || !dirty}>
                      {saving && <LuLoaderCircle className="pb-spin" />} Save
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* ---------- confirm dialogs ---------- */}
      {action && (
        <Modal
          title={
            action.kind === "submit"
              ? `Send v${version?.number} for approval?`
              : action.kind === "discard"
              ? `Discard v${version?.number}?`
              : action.kind === "newdraft"
              ? `Start a new draft from v${version?.number}?`
              : action.kind === "retire"
              ? "Retire this playbook"
              : "Leave without saving?"
          }
          busy={actionBusy}
          onClose={() => setAction(null)}
          footer={
            <>
              <button type="button" className="pb-btn pb-btn--ghost" onClick={() => setAction(null)} disabled={actionBusy}>
                {action.kind === "leave" ? "Stay" : "Cancel"}
              </button>
              <button
                type="button"
                className={`pb-btn ${action.kind === "discard" || action.kind === "leave" || action.kind === "retire" ? "pb-btn--danger" : "pb-btn--primary"}`}
                onClick={doAction}
                disabled={actionBusy}
              >
                {actionBusy && <LuLoaderCircle className="pb-spin" />}
                {action.kind === "submit"
                  ? "Send for approval"
                  : action.kind === "discard"
                  ? "Discard"
                  : action.kind === "newdraft"
                  ? "Create draft"
                  : action.kind === "retire"
                  ? "Retire"
                  : "Leave"}
              </button>
            </>
          }
        >
          <p className="pb-modal-text">
            {action.kind === "submit" &&
              "The senior lawyer reviews it. You can't edit this version while it waits; users keep getting the live version until it's approved."}
            {action.kind === "discard" && "This draft and its comments go away. The live version doesn't change."}
            {action.kind === "newdraft" && "A copy of this version becomes a new draft you can edit. Users keep getting the live version."}
            {action.kind === "retire" && "Users will no longer be offered this document type."}
            {action.kind === "leave" && "Your unsaved changes to this version will be lost."}
          </p>
          {action.kind !== "leave" && action.kind !== "discard" && (
            <label className="pb-field">
              <span>
                {action.kind === "retire" ? "Why are you retiring it?" : "Note"} {action.kind !== "retire" && <em>(optional)</em>}
              </span>
              <textarea className="pb-input" rows={2} value={actionNote} disabled={actionBusy} onChange={(e) => setActionNote(e.target.value)} />
            </label>
          )}
          {actionError && <p className="pb-form-error">{actionError}</p>}
        </Modal>
      )}
    </div>
  );
};

export default PlaybookDetail;