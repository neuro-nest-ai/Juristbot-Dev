import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { LuSearch, LuX, LuSparkles, LuFilePlus, LuInbox, LuLoaderCircle, LuCircleCheck, LuCircleAlert, LuPaperclip } from "react-icons/lu";
import {
  API,
  api,
  setStaffId,
  formatIST,
  errorText,
  slugify,
  sideKey,
  toOptions,
  labelOf,
  readSampleFile,
  CATEGORY_OPTIONS,
} from "./playbookApi";
import PlaybookDetail from "./playbookDetail";
import { Modal, StatusPill } from "./playbookUi";
import "./playbook.css";

const EMPTY_BLANK = { title: "", short_title: "", category: "legal_notice", matter_type: "", side_label: "", purpose: "" };
const EMPTY_AI = { description: "", document_type: "", title: "" };

// A "draft" is any playbook whose latest version is still being worked on
const WORKING_STATUSES = ["draft", "in_review", "submitted", "pending_approval", "changes_requested", "returned"];

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "live", label: "Live" },
  { value: "retired", label: "Retired" },
];

const matchesStatus = (r, f) => {
  if (f === "retired") return Boolean(r.retired);
  if (f === "live") return !r.retired && Boolean(r.live_version);
  if (f === "draft") return WORKING_STATUSES.includes(r.latest?.status);
  return true;
};

/* ================================================================== */

const Playbook = () => {
  const location = useLocation();
  setStaffId(location.state?.id ?? null);

  const [params, setParams] = useSearchParams();
  const openType = params.get("type");
  const openVersion = params.get("v");

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reference, setReference] = useState(null);

  // dialogs
  const [blank, setBlank] = useState(null); // form values
  const [aiForm, setAiForm] = useState(null); // form values
  const [samples, setSamples] = useState([]); // [{ name, text, error, loading }]
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const firstFieldRef = useRef(null);

  const loadList = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError("");
    try {
      const res = await api("get", API.list);
      setRows(Array.isArray(res) ? res : res?.playbooks ?? []);
    } catch (err) {
      setLoadError(errorText(err, "Could not load playbooks."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // reference data (acts, kinds, deadline rules) — optional; defaults are used if it fails
  useEffect(() => {
    let alive = true;
    api("get", API.reference)
      .then((res) => alive && setReference(res || {}))
      .catch(() => alive && setReference({}));
    return () => {
      alive = false;
    };
  }, []);

  const categoryOptions = useMemo(() => {
    const fromRef = toOptions(reference?.categories ?? reference?.kinds);
    return fromRef.length ? fromRef : CATEGORY_OPTIONS;
  }, [reference]);

  const openPlaybook = (type, number) => {
    const next = { type };
    if (number) next.v = String(number);
    setParams(next);
  };
  const closePlaybook = () => {
    setParams({});
    loadList({ quiet: true });
  };

  const statusCounts = useMemo(() => {
    const c = {};
    STATUS_FILTERS.forEach((f) => {
      c[f.value] = rows.filter((r) => matchesStatus(r, f.value)).length;
    });
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => matchesStatus(r, statusFilter))
      .filter((r) =>
        !q
          ? true
          : [r.title, r.short_title, r.document_type, r.category].some((x) => String(x ?? "").toLowerCase().includes(q))
      )
      .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
  }, [rows, search, statusFilter]);

  /* ---------------- dialogs ---------------- */
  const anyDialog = Boolean(blank || aiForm);
  useEffect(() => {
    if (!anyDialog) return undefined;
    const t = setTimeout(() => firstFieldRef.current?.focus(), 30);
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        setBlank(null);
        setAiForm(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [anyDialog, busy]);

  const openBlank = () => {
    setFormError("");
    setBlank({ ...EMPTY_BLANK });
  };
  const openAi = () => {
    setFormError("");
    setSamples([]);
    setAiForm({ ...EMPTY_AI });
  };

  const blankType = slugify(blank?.title);
  const blankTaken = blank && rows.some((r) => r.document_type === blankType);

  const createBlank = async (e) => {
    e?.preventDefault();
    if (!blank) return;
    const title = blank.title.trim();
    if (!title) return setFormError("Give the playbook a full title.");
    if (!blankType) return setFormError("The title needs at least one letter or number.");
    if (blankTaken) return setFormError(`A playbook with the type "${blankType}" already exists. Change the title.`);
    const side = blank.side_label.trim();
    const spec = {
      document_type: blankType,
      title,
      short_title: blank.short_title.trim() || title,
      category: blank.category,
      matter_type: blank.matter_type.trim() || null,
      side_label: side || null,
      sides: side ? [sideKey(side)] : [],
      purpose: blank.purpose.trim() || null,
      fields: [],
      structure: [],
    };
    setBusy(true);
    setFormError("");
    try {
      const res = await api("post", API.create, { data: { spec, note: "started from a blank form" } });
      toast.success("Playbook created — fill in the rest.");
      setBlank(null);
      openPlaybook(res?.document_type || blankType, res?.number || 1);
    } catch (err) {
      setFormError(errorText(err, "Could not create the playbook."));
    } finally {
      setBusy(false);
    }
  };

  const pickSamples = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const start = files.map((f) => ({ name: f.name, text: "", loading: true, error: "" }));
    setSamples(start);
    const done = await Promise.all(
      files.map(async (f) => {
        try {
          const text = (await readSampleFile(f)).trim();
          if (!text) return { name: f.name, text: "", error: "no text found (scanned file?)" };
          return { name: f.name, text, error: "" };
        } catch (err) {
          return { name: f.name, text: "", error: err?.message || "could not read this file" };
        }
      })
    );
    setSamples(done);
  };

  const createAi = async (e) => {
    e?.preventDefault();
    if (!aiForm) return;
    const description = aiForm.description.trim();
    if (description.length < 15) return setFormError("Describe the document in a sentence or two.");
    if (samples.some((s) => s.loading)) return setFormError("Wait for the files to finish reading.");
    const docType = slugify(aiForm.document_type);
    if (docType && rows.some((r) => r.document_type === docType)) {
      return setFormError(`A playbook with the type "${docType}" already exists.`);
    }
    setBusy(true);
    setFormError("");
    try {
      const res = await api("post", API.aiDraft, {
        timeout: 0, // the AI can take a minute or two
        data: {
          description,
          document_type: docType || null,
          title: aiForm.title.trim() || null,
          samples: samples.filter((s) => s.text).map((s) => ({ name: s.name, text: s.text })),
        },
      });
      toast.success("AI draft ready — check it before sending for approval.");
      setAiForm(null);
      setSamples([]);
      if (res?.document_type) openPlaybook(res.document_type, res.number || 1);
      else loadList({ quiet: true });
    } catch (err) {
      setFormError(errorText(err, "The AI could not draft this playbook."));
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- detail view ---------------- */
  if (openType) {
    const meta = rows.find((r) => r.document_type === openType);
    return (
      <div className="pb">
        <ToastContainer position="top-right" />
        <PlaybookDetail
          key={openType}
          type={openType}
          initialVersion={openVersion ? Number(openVersion) : null}
          listMeta={meta}
          reference={reference}
          categoryOptions={categoryOptions}
          onBack={closePlaybook}
          onVersionChange={(n) => setParams({ type: openType, v: String(n) }, { replace: true })}
        />
      </div>
    );
  }

  /* ---------------- list view ---------------- */
  return (
    <div className="pb">
      <ToastContainer position="top-right" />

      <header className="pb-row pb-head">
        <div>
          <h1 className="inboxhead">Playbooks</h1>
        </div>
        <div className="pb-head-actions">
          <button type="button" className="pb-btn pb-btn--ghost" onClick={openBlank}>
            <LuFilePlus aria-hidden="true" /> Start from a blank form
          </button>
          <button type="button" className="pb-btn pb-btn--primary" onClick={openAi}>
            <LuSparkles aria-hidden="true" /> New playbook with AI
          </button>
        </div>
      </header>

      <section className="pb-row pb-panel">
        <div className="pb-toolbar">
          <label className="pb-search">
            <LuSearch aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by name or document type"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search playbooks"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                <LuX />
              </button>
            )}
          </label>

          <div className="pb-toolbar-right">
            <div className="pb-seg" role="group" aria-label="Filter by status">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className={`pb-seg-btn${statusFilter === f.value ? " is-active" : ""}`}
                  aria-pressed={statusFilter === f.value}
                  onClick={() => setStatusFilter(f.value)}
                >
                  {f.label} <span className="pb-seg-n">{statusCounts[f.value]}</span>
                </button>
              ))}
            </div>
            <span className="pb-count">
              {filtered.length} of {rows.length}
            </span>
          </div>
        </div>

        <div className="pb-table-wrap">
          <table className="pb-table pb-table--list">
            <thead>
              <tr>
                <th>Playbook</th>
                <th>Document type</th>
                <th>Latest version</th>
                <th>Live</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk${i}`} className="pb-skel-row">
                    <td colSpan={5}>
                      <span className="pb-skel" />
                    </td>
                  </tr>
                ))}

              {!loading && loadError && (
                <tr className="pb-skel-row">
                  <td colSpan={5}>
                    <div className="pb-empty pb-empty--error">
                      <LuCircleAlert />
                      <p>{loadError}</p>
                      <button type="button" className="pb-btn pb-btn--ghost" onClick={() => loadList()}>
                        Try again
                      </button>
                    </div>
                  </td>
                </tr>
              )}

              {!loading && !loadError && filtered.length === 0 && (
                <tr className="pb-skel-row">
                  <td colSpan={5}>
                    <div className="pb-empty">
                      <LuInbox />
                      <p>{search || statusFilter !== "all" ? "No playbook matches your filters." : "No playbooks yet."}</p>
                    </div>
                  </td>
                </tr>
              )}

              {!loading &&
                !loadError &&
                filtered.map((r) => (
                  <tr
                    key={r.document_type}
                    className={`pb-click-row${r.retired ? " is-retired" : ""}`}
                    tabIndex={0}
                    onClick={() => openPlaybook(r.document_type, r.latest_version)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openPlaybook(r.document_type, r.latest_version);
                      }
                    }}
                  >
                    <td className="pb-cell-name" data-label="Playbook">
                      <strong>{r.short_title || r.title}</strong>
                      {r.title && r.title !== r.short_title && <span>{r.title}</span>}
                    </td>
                    <td data-label="Document type">
                      <code className="pb-code">{r.document_type}</code>
                      <span className="pb-cat">{labelOf(categoryOptions, r.category)}</span>
                    </td>
                    <td data-label="Latest version" className="pb-nowrap">
                      {/* the real status of the latest version — a retired playbook can still have a draft */}
                      <span className="pb-ver">v{r.latest_version ?? r.latest?.number ?? "–"}</span>
                      <StatusPill status={r.latest?.status} />
                    </td>
                    <td data-label="Live">
                      {r.live_version ? (
                        <span className="pb-ver pb-ver--live">v{r.live_version}</span>
                      ) : r.retired ? (
                        <StatusPill status="retired" />
                      ) : (
                        <span className="pb-muted">—</span>
                      )}
                    </td>
                    <td data-label="Updated" className="pb-date">
                      {formatIST(r.updated_at)}
                      {r.latest?.created_by?.name && <span>{r.latest.created_by.name}</span>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------- start from a blank form ---------- */}
      {blank && (
        <Modal
          title="New playbook"
          onClose={() => setBlank(null)}
          busy={busy}
          wide
          footer={
            <>
              <button type="button" className="pb-btn pb-btn--ghost" onClick={() => setBlank(null)} disabled={busy}>
                Cancel
              </button>
              <button type="submit" form="pb-blank-form" className="pb-btn pb-btn--primary" disabled={busy}>
                {busy && <LuLoaderCircle className="pb-spin" />} Create and fill in
              </button>
            </>
          }
        >
          <form id="pb-blank-form" onSubmit={createBlank}>
            <p className="pb-tip">
              Tip: <LuSparkles className="pb-tip-icon" /> <b>New playbook with AI</b> fills everything in from a description and
              your firm&apos;s past drafts. Use this form to start from nothing.
            </p>
            <label className="pb-field">
              <span>Full title</span>
              <input
                ref={firstFieldRef}
                type="text"
                value={blank.title}
                placeholder="Application for regular bail"
                onChange={(e) => setBlank({ ...blank, title: e.target.value })}
              />
              {blankType && (
                <small className={blankTaken ? "pb-hint pb-hint--bad" : "pb-hint"}>
                  Document type: <code>{blankType}</code>
                  {blankTaken && " — already used"}
                </small>
              )}
            </label>
            <div className="pb-grid-2">
              <label className="pb-field">
                <span>Short name (shown to users)</span>
                <input
                  type="text"
                  value={blank.short_title}
                  placeholder="Regular bail"
                  onChange={(e) => setBlank({ ...blank, short_title: e.target.value })}
                />
              </label>
              <label className="pb-field">
                <span>Kind of document</span>
                <select value={blank.category} onChange={(e) => setBlank({ ...blank, category: e.target.value })}>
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
                  type="text"
                  value={blank.matter_type}
                  placeholder="bail"
                  onChange={(e) => setBlank({ ...blank, matter_type: e.target.value })}
                />
              </label>
              <label className="pb-field">
                <span>Who the advocate acts for</span>
                <input
                  type="text"
                  value={blank.side_label}
                  placeholder="Accused"
                  onChange={(e) => setBlank({ ...blank, side_label: e.target.value })}
                />
              </label>
            </div>
            <label className="pb-field">
              <span>What this document is for</span>
              <textarea
                rows={3}
                value={blank.purpose}
                placeholder="Seek regular bail for an accused in custody."
                onChange={(e) => setBlank({ ...blank, purpose: e.target.value })}
              />
            </label>
            {formError && <p className="pb-form-error">{formError}</p>}
          </form>
        </Modal>
      )}

      {/* ---------- new playbook with AI ---------- */}
      {aiForm && (
        <Modal
          title="Draft a playbook with AI"
          onClose={() => setAiForm(null)}
          busy={busy}
          wide
          footer={
            <>
              <button type="button" className="pb-btn pb-btn--ghost" onClick={() => setAiForm(null)} disabled={busy}>
                Cancel
              </button>
              <button type="submit" form="pb-ai-form" className="pb-btn pb-btn--primary" disabled={busy}>
                {busy ? <LuLoaderCircle className="pb-spin" /> : <LuSparkles />} {busy ? "Drafting…" : "Draft it"}
              </button>
            </>
          }
        >
          <form id="pb-ai-form" onSubmit={createAi}>
            <label className="pb-field">
              <span>What document is this?</span>
              <textarea
                ref={firstFieldRef}
                rows={4}
                value={aiForm.description}
                disabled={busy}
                placeholder="e.g. Regular bail application before the Sessions Court for an accused in custody under BNSS."
                onChange={(e) => setAiForm({ ...aiForm, description: e.target.value })}
              />
            </label>
            <div className="pb-grid-2">
              <label className="pb-field">
                <span>
                  Document type <em>(optional)</em>
                </span>
                <input
                  type="text"
                  value={aiForm.document_type}
                  disabled={busy}
                  placeholder="regular_bail_application"
                  onChange={(e) => setAiForm({ ...aiForm, document_type: e.target.value })}
                  onBlur={(e) => setAiForm((f) => f && { ...f, document_type: slugify(e.target.value) })}
                />
              </label>
              <label className="pb-field">
                <span>
                  Title <em>(optional)</em>
                </span>
                <input
                  type="text"
                  value={aiForm.title}
                  disabled={busy}
                  placeholder="Application for regular bail"
                  onChange={(e) => setAiForm({ ...aiForm, title: e.target.value })}
                />
              </label>
            </div>

            <div className="pb-field">
              <span>
                Your firm&apos;s past drafts <em>(optional — .pdf, .docx, .txt)</em>
              </span>
              <label className={`pb-upload${busy ? " is-disabled" : ""}`}>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt"
                  disabled={busy}
                  onChange={(e) => {
                    pickSamples(e.target.files);
                    e.target.value = "";
                  }}
                />
                <LuPaperclip aria-hidden="true" />
                <span>{samples.length ? "Choose other files" : "Choose files"}</span>
              </label>
              {samples.length > 0 && (
                <ul className="pb-samples">
                  {samples.map((s, i) => (
                    <li key={`${s.name}${i}`} className={s.error ? "is-bad" : ""}>
                      {s.loading ? <LuLoaderCircle className="pb-spin" /> : s.error ? <LuCircleAlert /> : <LuCircleCheck />}
                      <span className="pb-sample-name">{s.name}</span>
                      <span className="pb-sample-meta">
                        {s.loading ? "reading…" : s.error ? s.error : `${s.text.length.toLocaleString("en-IN")} characters`}
                      </span>
                      {!s.loading && !busy && (
                        <button
                          type="button"
                          aria-label={`Remove ${s.name}`}
                          onClick={() => setSamples((list) => list.filter((_, j) => j !== i))}
                        >
                          <LuX />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="pb-tip">
              The AI writes a <b>draft</b> playbook. Nothing reaches users until a lawyer checks it and the senior lawyer approves
              it.
            </p>
            {busy && <p className="pb-busy-note">Drafting usually takes a minute or two. Keep this window open.</p>}
            {formError && <p className="pb-form-error">{formError}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
};

export default Playbook;