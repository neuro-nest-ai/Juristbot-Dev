import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useSearchParams } from "react-router-dom";
import axios from "axios";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  LuArrowLeft,
  LuX,
  LuRefreshCw,
  LuInbox,
  LuCircleAlert,
  LuLoaderCircle,
  LuPencil,
  LuBadgeCheck,
  LuMessageSquareWarning,
  LuHand,
  LuFileDown,
  LuChevronDown,
} from "react-icons/lu";
import "./advocatereview.css";

/* ------------------------------------------------------------------
   Advocate review API — Python service.  Base: VITE_PYTHON_PATH + /playbook-review
   Confirmed from the Network tab: summary, queue, drafts/{id}.
   Paths marked (?) are guesses — change only the string if they differ.
   ------------------------------------------------------------------ */
const BASE = `${import.meta.env.VITE_PYTHON_PATH}/playbook-review`;
const enc = encodeURIComponent;
const API = {
  summary: "/summary",                                            // GET  { counts, waiting, labels }
  queue: "/queue",                                                // GET  ?status=a,b&limit=100 -> { drafts }
  draft: (id) => `/drafts/${enc(id)}`,                            // GET  full draft
  claim: (id) => `/drafts/${enc(id)}/claim`,                      // POST {}              (?)
  approve: (id) => `/drafts/${enc(id)}/approve`,                  // POST { note }        (?)
  requestChanges: (id) => `/drafts/${enc(id)}/request-changes`,   // POST { note }        (?)
  section: (id, key) => `/drafts/${enc(id)}/sections/${enc(key)}`, // PATCH { paragraphs } (?)
  download: (id) => `/drafts/${enc(id)}/download`,                // GET  ?format=docx|pdf (?)
};
const SECTION_METHOD = "patch"; // (?)

// Same internal key + staff id as the Playbook pages.
// WARNING: VITE_ variables are bundled into the browser JS; use a test key only.
const INTERNAL_KEY = import.meta.env.VITE_BILLING_INTERNAL_KEY;
let currentStaffId = null;
const readStoredStaffId = () => {
  try {
    return localStorage.getItem("userId");
  } catch (e) {
    return null;
  }
};
const staffId = () => currentStaffId ?? readStoredStaffId();
const headers = () => ({
  "X-Internal-Key": INTERNAL_KEY,
  ...(staffId() ? { "X-Staff-Id": String(staffId()) } : {}),
});
const api = (method, path, { params, data, responseType } = {}) =>
  axios({ method, url: `${BASE}${path}`, params, data, responseType, headers: headers() }).then((r) => r.data);

/* ---------------- helpers ---------------- */
const TABS = [
  { key: "waiting", label: "Waiting", statuses: ["requested", "in_review"] },
  { key: "new", label: "New", statuses: ["requested"] },
  { key: "reviewing", label: "Being reviewed", statuses: ["in_review"] },
  { key: "sent_back", label: "Sent back", statuses: ["changes_requested"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
];
const DEFAULT_LABELS = {
  requested: "Waiting for advocate",
  in_review: "Advocate reviewing",
  changes_requested: "Changes requested",
  approved: "Approved",
  cancelled: "Review cancelled",
  edited_after_approval: "Edited after approval",
};
const OPEN = ["requested", "in_review"];
const PLACEHOLDER_RE = /(\[DETAIL REQUIRED:[^\]]*\])/g;

const arr = (x) => (Array.isArray(x) ? x : []);

const formatIST = (value) => {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
};

const waitingText = (min) => {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h ${m % 60} min`;
  const d = Math.floor(m / 1440);
  return `${d} d ${Math.floor((m % 1440) / 60)} h`;
};

const errorText = (err, fallback = "Something went wrong.") => {
  const d = err?.response?.data;
  if (typeof d?.detail === "string") return d.detail;
  if (Array.isArray(d?.detail))
    return d.detail.map((x) => (Array.isArray(x?.loc) ? `${x.loc.filter((l) => l !== "body").join(".")}: ${x.msg}` : x?.msg || String(x))).join(", ");
  if (typeof d?.message === "string") return d.message;
  if (typeof d?.error === "string") return d.error;
  if (!err?.response && err?.message) return err.message;
  return fallback;
};

const countPlaceholders = (sections) =>
  arr(sections).reduce((n, s) => n + arr(s.paragraphs).reduce((m, p) => m + (String(p).match(PLACEHOLDER_RE) || []).length, 0), 0);

const Highlight = ({ text }) =>
  String(text)
    .split(PLACEHOLDER_RE)
    .map((part, i) => (PLACEHOLDER_RE.test(part) ? <mark key={i}>{part}</mark> : <React.Fragment key={i}>{part}</React.Fragment>));

const StatusPill = ({ status, label }) => <span className={`ar-pill ar-pill--${status || "none"}`}>{label || DEFAULT_LABELS[status] || status || "–"}</span>;

const CheckChip = ({ status }) => <span className={`ar-chip ar-chip--${String(status || "na").toLowerCase()}`}>{status || "NA"}</span>;

/* ---------------- small modal ---------------- */
const Modal = ({ title, onClose, busy, children, footer }) =>
  createPortal(
    <div className="ar-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="ar-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ar-modal-head">
          <h2>{title}</h2>
          <button type="button" className="ar-icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <LuX />
          </button>
        </div>
        <div className="ar-modal-body">{children}</div>
        <div className="ar-modal-foot">{footer}</div>
      </div>
    </div>,
    document.body
  );

/* ================================================================
   Section card — read / edit one section of the draft
   ================================================================ */
const SectionCard = ({ section, canEdit, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const paras = arr(section.paragraphs);

  const start = () => {
    setText(paras.join("\n\n"));
    setEditing(true);
  };
  const save = async () => {
    const next = text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    setSaving(true);
    const ok = await onSave(section.key, next);
    setSaving(false);
    if (ok) setEditing(false);
  };

  return (
    <div className={`ar-sec${editing ? " is-editing" : ""}`}>
      <div className="ar-sec-head">
        <code>{section.key}</code>
        {section.heading && <span className="ar-sec-heading">{section.heading}</span>}
        {section.edited_by_user && <span className="ar-tag">edited by user</span>}
        {canEdit && !editing && (
          <button type="button" className="ar-btn ar-btn--ghost ar-btn--xs ar-push" onClick={start}>
            <LuPencil /> Edit
          </button>
        )}
      </div>
      {editing ? (
        <>
          <textarea
            className="ar-input ar-sec-edit"
            value={text}
            rows={Math.min(16, Math.max(4, text.split("\n").length + 1))}
            disabled={saving}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Edit ${section.key}`}
            autoFocus
          />
          <div className="ar-sec-editbar">
            <span className="ar-muted">Blank line = new paragraph.</span>
            <button type="button" className="ar-btn ar-btn--ghost ar-btn--sm" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="ar-btn ar-btn--primary ar-btn--sm" onClick={save} disabled={saving}>
              {saving && <LuLoaderCircle className="ar-spin" />} Save paragraph
            </button>
          </div>
        </>
      ) : (
        <div className="ar-sec-body">
          {paras.length ? (
            paras.map((p, i) => (
              <p key={i}>
                <Highlight text={p} />
              </p>
            ))
          ) : (
            <p className="ar-muted">Empty</p>
          )}
        </div>
      )}
    </div>
  );
};

/* ================================================================
   Draft review page
   ================================================================ */
const DraftView = ({ draftId, labels, onBack, onChanged }) => {
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // "approve" | "changes"
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [downloading, setDownloading] = useState("");
  const [openCheck, setOpenCheck] = useState(null);
  const noteRef = useRef(null);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true);
      setError("");
      try {
        setD(await api("get", API.draft(draftId)));
      } catch (err) {
        setError(errorText(err, "Could not load this draft."));
      } finally {
        setLoading(false);
      }
    },
    [draftId]
  );
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!dialog) return undefined;
    const t = setTimeout(() => noteRef.current?.focus(), 30);
    const onKey = (e) => e.key === "Escape" && !busy && setDialog(null);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [dialog, busy]);

  if (loading && !d)
    return (
      <div className="ar-loading">
        <LuLoaderCircle className="ar-spin" /> Loading draft…
      </div>
    );
  if (error && !d)
    return (
      <div className="ar-panel ar-empty ar-empty--error">
        <LuCircleAlert />
        <p>{error}</p>
        <div className="ar-row-btns">
          <button type="button" className="ar-btn ar-btn--ghost" onClick={onBack}>
            <LuArrowLeft /> Queue
          </button>
          <button type="button" className="ar-btn ar-btn--ghost" onClick={() => load()}>
            Try again
          </button>
        </div>
      </div>
    );

  const rr = d.review_request || d.queue?.review || {};
  const status = rr.status || d.review_flag?.status;
  const label = d.review_flag?.label || labels[status] || DEFAULT_LABELS[status];
  const reviewer = rr.reviewer;
  const me = staffId();
  const mine = reviewer && String(reviewer.staff_id) === String(me);
  const open = OPEN.includes(status);
  const canEdit = status === "in_review" && mine;
  const sections = arr(d.sections);
  const placeholders = countPlaceholders(sections);
  const dashboard = arr(d.dashboard);
  const facts = arr(d.facts_used).length ? arr(d.facts_used) : arr(d.matter?.facts);
  const statutes = arr(d.statutes);
  const reviewItems = arr(d.validation?.review_items);
  const log = arr(rr.log);

  const claim = async () => {
    setClaiming(true);
    try {
      const res = await api("post", API.claim(draftId), { data: {} });
      toast.success(reviewer && !mine ? `You took over from ${reviewer.name}.` : "You are reviewing this draft.");
      if (res?.sections) setD(res);
      else load({ quiet: true });
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "Could not take this review."));
    } finally {
      setClaiming(false);
    }
  };

  const saveSection = async (key, paragraphs) => {
    try {
      const res = await api(SECTION_METHOD, API.section(draftId, key), { data: { paragraphs } });
      if (res?.sections) setD(res);
      else setD((cur) => ({ ...cur, sections: arr(cur.sections).map((s) => (s.key === key ? { ...s, paragraphs } : s)) }));
      toast.success("Paragraph saved.");
      return true;
    } catch (err) {
      toast.error(errorText(err, "Could not save the paragraph."));
      return false;
    }
  };

  const decide = async () => {
    const text = note.trim();
    if (dialog === "changes" && !text) return setDialogError("Tell the user what needs to change.");
    setBusy(true);
    setDialogError("");
    try {
      const path = dialog === "approve" ? API.approve(draftId) : API.requestChanges(draftId);
      const res = await api("post", path, { data: { note: text || null } });
      toast.success(dialog === "approve" ? "Approved — the user is e-mailed." : "Sent back to the user.");
      setDialog(null);
      if (res?.sections) setD(res);
      else load({ quiet: true });
      onChanged();
    } catch (err) {
      setDialogError(errorText(err, "That did not work."));
    } finally {
      setBusy(false);
    }
  };

  const download = async (format) => {
    setDownloading(format);
    try {
      const blob = await api("get", API.download(draftId), { params: { format }, responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(d.title || draftId).replace(/[^\w\- ]+/g, "").slice(0, 80) || draftId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      toast.error(errorText(err, `Could not download the ${format === "docx" ? "Word" : "PDF"} file.`));
    } finally {
      setDownloading("");
    }
  };

  return (
    <div className="ar-detail">
      <div className="ar-row ar-detail-top">
        <button type="button" className="ar-btn ar-btn--ghost ar-btn--sm" onClick={onBack}>
          <LuArrowLeft /> Queue
        </button>
        <div className="ar-row-btns">
          <button type="button" className="ar-btn ar-btn--ghost ar-btn--sm" onClick={() => download("docx")} disabled={!!downloading}>
            {downloading === "docx" ? <LuLoaderCircle className="ar-spin" /> : <LuFileDown />} Word
          </button>
          <button type="button" className="ar-btn ar-btn--ghost ar-btn--sm" onClick={() => download("pdf")} disabled={!!downloading}>
            {downloading === "pdf" ? <LuLoaderCircle className="ar-spin" /> : <LuFileDown />} PDF
          </button>
        </div>
      </div>

      {/* ---------- header card ---------- */}
      <section className="ar-row ar-panel ar-head-card">
        <div className="ar-head-title">
          <div>
            <h2>{d.title}</h2>
            <code className="ar-ids">
              {d.draft_id || draftId} · {d.document_type} · {d.mode} · version {d.version}
            </code>
          </div>
          <StatusPill status={status} label={label} />
        </div>

        <div className="ar-head-grid">
          <dl className="ar-dl">
            <dt>User</dt>
            <dd>
              {rr.user_name || "–"} {rr.user_email && <span className="ar-muted">&lt;{rr.user_email}&gt;</span>}
            </dd>
            <dt>Chat</dt>
            <dd>{rr.chat_title || "–"}</dd>
            <dt>Sent</dt>
            <dd>
              {formatIST(rr.requested_at)} · round {rr.round ?? 1}
            </dd>
            <dt>Reviewer</dt>
            <dd>{reviewer?.name || <span className="ar-muted">Nobody yet</span>}</dd>
          </dl>
          <div className="ar-notes">
            {rr.user_note && (
              <p className="ar-note">
                <b>User&apos;s note:</b> {rr.user_note}
              </p>
            )}
            {rr.reviewer_note && (
              <p className={`ar-note ${status === "approved" ? "ar-note--good" : "ar-note--bad"}`}>
                <b>Reviewer&apos;s note:</b> {rr.reviewer_note}
              </p>
            )}
          </div>
        </div>

        <div className="ar-actionbar">
          {!open && <span className="ar-muted">This review is closed.</span>}
          {open && status === "requested" && (
            <>
              <button type="button" className="ar-btn ar-btn--ghost" onClick={claim} disabled={claiming}>
                {claiming ? <LuLoaderCircle className="ar-spin" /> : <LuHand />} Take this review
              </button>
              <span className="ar-muted">Take it to edit paragraphs, then approve or send it back.</span>
            </>
          )}
          {open && status === "in_review" && !mine && (
            <>
              <button type="button" className="ar-btn ar-btn--ghost" onClick={claim} disabled={claiming}>
                {claiming ? <LuLoaderCircle className="ar-spin" /> : <LuHand />} Take over from {reviewer?.name || "reviewer"}
              </button>
              <span className="ar-muted">Edit any paragraph below, then approve or send it back.</span>
            </>
          )}
          {open && canEdit && <span className="ar-muted">You are reviewing. Edit any paragraph below, then approve or send it back.</span>}
          {open && (
            <div className="ar-push ar-row-btns">
              <button
                type="button"
                className="ar-btn ar-btn--danger-ghost"
                onClick={() => {
                  setNote("");
                  setDialogError("");
                  setDialog("changes");
                }}
              >
                <LuMessageSquareWarning /> Request changes
              </button>
              <button
                type="button"
                className="ar-btn ar-btn--approve"
                onClick={() => {
                  setNote("");
                  setDialogError("");
                  setDialog("approve");
                }}
              >
                <LuBadgeCheck /> Approve
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ---------- body ---------- */}
      <div className="ar-grid">
        <section className="ar-panel ar-draft">
          <div className="ar-card-head">
            <h3>The draft</h3>
            <span className={placeholders ? "ar-warn-text" : "ar-muted"}>{placeholders} [DETAIL REQUIRED] left</span>
          </div>
          <div className="ar-sections">
            {sections.map((s) => (
              <SectionCard key={s.key} section={s} canEdit={canEdit} onSave={saveSection} />
            ))}
            {!sections.length && <p className="ar-muted">This draft has no sections.</p>}
          </div>
        </section>

        <aside className="ar-side">
          {/* checks */}
          <section className="ar-panel">
            <div className="ar-card-head">
              <h3>Checks</h3>
              {d.validation?.status && <span className={`ar-pill ar-pill--val-${String(d.validation.status).toLowerCase()}`}>{d.validation.status_text || d.validation.status}</span>}
            </div>
            <ul className="ar-checks">
              {dashboard.map((c, i) => {
                const hasDetails = arr(c.details).length > 0;
                const isOpen = openCheck === i;
                return (
                  <li key={i}>
                    <button
                      type="button"
                      className={`ar-check${hasDetails ? " has-details" : ""}`}
                      onClick={() => hasDetails && setOpenCheck(isOpen ? null : i)}
                      aria-expanded={hasDetails ? isOpen : undefined}
                    >
                      <CheckChip status={c.status} />
                      <span>
                        <b>{c.label}</b> — {c.value}
                      </span>
                      {hasDetails && <LuChevronDown className={`ar-caret${isOpen ? " is-open" : ""}`} />}
                    </button>
                    {hasDetails && isOpen && (
                      <ul className="ar-check-details">
                        {c.details.map((x, j) => (
                          <li key={j}>{x}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
              {!dashboard.length && <li className="ar-muted">No checks.</li>}
            </ul>
          </section>

          {/* facts */}
          <section className="ar-panel">
            <div className="ar-card-head">
              <h3>Facts ({facts.length})</h3>
            </div>
            <ul className="ar-facts">
              {facts.map((f) => (
                <li key={f.fact_id || f.key || f.label}>
                  <b>{f.label}:</b> {f.value ?? "–"}
                  <span className="ar-fact-meta">
                    {" · "}
                    <span className={`ar-class ar-class--${String(f.classification || "").toLowerCase()}`}>{f.classification}</span>
                    {f.source_document && ` · ${f.source_document}${f.page ? ` p.${f.page}` : ""}`}
                  </span>
                </li>
              ))}
              {!facts.length && <li className="ar-muted">No facts.</li>}
            </ul>
          </section>

          {/* law */}
          <section className="ar-panel">
            <div className="ar-card-head">
              <h3>Law</h3>
            </div>
            <ul className="ar-law">
              {statutes.map((s, i) => (
                <li key={i}>
                  <span className={`ar-chip ar-chip--${/^verified$/i.test(s.status) ? "pass" : /unknown|fail|not/i.test(s.status) ? "fail" : "warn"}`}>
                    {s.status}
                  </span>{" "}
                  <b>{s.short || `s.${s.section} ${s.act}`}</b>
                  {s.short && <span className="ar-muted"> {s.act}</span>}
                  {s.note && <span className="ar-law-note">{s.note}</span>}
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noreferrer" className="ar-law-note">
                      Open on IndiaCode
                    </a>
                  )}
                </li>
              ))}
              {!statutes.length && <li className="ar-muted">No sections cited.</li>}
            </ul>
          </section>

          {/* advocate checklist */}
          {reviewItems.length > 0 && (
            <section className="ar-panel">
              <details className="ar-details">
                <summary className="ar-card-head">
                  <h3>Advocate checklist ({reviewItems.length})</h3>
                  <LuChevronDown className="ar-caret" />
                </summary>
                <ul className="ar-checklist">
                  {reviewItems.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </details>
            </section>
          )}

          {/* review log */}
          {log.length > 0 && (
            <section className="ar-panel">
              <div className="ar-card-head">
                <h3>Review history</h3>
              </div>
              <ol className="ar-log">
                {log
                  .slice()
                  .reverse()
                  .map((e, i) => (
                    <li key={i}>
                      <b>{String(e.event || "").replace(/_/g, " ")}</b>
                      <span className="ar-muted">
                        {" "}
                        · {typeof e.by === "string" ? e.by : e.by?.name || "–"} · {formatIST(e.at)}
                      </span>
                      {e.note && <span className="ar-log-note">“{e.note}”</span>}
                    </li>
                  ))}
              </ol>
            </section>
          )}
        </aside>
      </div>

      {dialog && (
        <Modal
          title={dialog === "approve" ? "Approve this draft" : "Request changes"}
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button type="button" className="ar-btn ar-btn--ghost" onClick={() => setDialog(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className={`ar-btn ${dialog === "approve" ? "ar-btn--approve" : "ar-btn--danger"}`} onClick={decide} disabled={busy}>
                {busy && <LuLoaderCircle className="ar-spin" />} {dialog === "approve" ? "Approve" : "Send back"}
              </button>
            </>
          }
        >
          <p className="ar-modal-text">
            {dialog === "approve"
              ? "The user is e-mailed and their chat is flagged as approved."
              : "The user is e-mailed and the draft goes back to them."}
            {dialog === "approve" && placeholders > 0 && (
              <span className="ar-warn-text"> {placeholders} [DETAIL REQUIRED] still in the draft.</span>
            )}
          </p>
          <label className="ar-field">
            <span>
              {dialog === "approve" ? "Note to the user" : "What needs to change"} {dialog === "approve" && <em>(optional)</em>}
            </span>
            <textarea ref={noteRef} className="ar-input" rows={3} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
          </label>
          {dialogError && <p className="ar-form-error">{dialogError}</p>}
        </Modal>
      )}
    </div>
  );
};

/* ================================================================
   Queue page
   ================================================================ */
const AdvocateReview = () => {
  const location = useLocation();
  currentStaffId = location.state?.id ?? readStoredStaffId();

  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get("tab")) || TABS[0];
  const openDraft = params.get("draft");

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const labels = useMemo(() => ({ ...DEFAULT_LABELS, ...(summary?.labels || {}) }), [summary]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await api("get", API.summary));
    } catch (e) {
      /* counts are optional */
    }
  }, []);

  const loadQueue = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true);
      setError("");
      try {
        const res = await api("get", API.queue, { params: { status: tab.statuses.join(","), limit: 100 } });
        setRows(arr(res?.drafts));
      } catch (err) {
        setError(errorText(err, "Could not load the review queue."));
      } finally {
        setLoading(false);
      }
    },
    [tab]
  );

  useEffect(() => {
    if (openDraft) return;
    loadQueue();
    loadSummary();
  }, [loadQueue, loadSummary, openDraft]);

  // refresh the queue every minute while it is on screen
  useEffect(() => {
    if (openDraft) return undefined;
    const id = setInterval(() => {
      loadQueue({ quiet: true });
      loadSummary();
    }, 60000);
    return () => clearInterval(id);
  }, [loadQueue, loadSummary, openDraft]);

  const countFor = (t) => (summary?.counts ? t.statuses.reduce((n, s) => n + (summary.counts[s] || 0), 0) : null);

  if (openDraft) {
    return (
      <div className="ar">
        <ToastContainer position="top-right" />
        <DraftView
          key={openDraft}
          draftId={openDraft}
          labels={labels}
          onBack={() => setParams({ tab: tab.key })}
          onChanged={loadSummary}
        />
      </div>
    );
  }

  return (
    <div className="ar">
      <ToastContainer position="top-right" />

      <header className="ar-row ar-head">
        <h1 className="inboxhead">
          Advocate review {summary?.waiting > 0 && <span className="ar-count">{summary.waiting}</span>}
        </h1>
        <button type="button" className="ar-btn ar-btn--ghost" onClick={() => (loadQueue(), loadSummary())} disabled={loading}>
          <LuRefreshCw className={loading ? "ar-spin" : ""} /> Refresh
        </button>
      </header>

      <div className="ar-row ar-tabbar">
        <div className="ar-tabs" role="tablist">
          {TABS.map((t) => {
            const n = countFor(t);
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab.key === t.key}
                className={`ar-tab${tab.key === t.key ? " is-active" : ""}`}
                onClick={() => setParams({ tab: t.key })}
              >
                {t.label}
                {n != null && <span className="ar-tab-n">{n}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <section className="ar-row ar-panel">
        <div className="ar-table-wrap">
          <table className="ar-table">
            <thead>
              <tr>
                <th>Draft</th>
                <th>User / chat</th>
                <th>Status</th>
                <th>Checks</th>
                <th>{OPEN.some((s) => tab.statuses.includes(s)) ? "Waiting" : "Decided"}</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={`sk${i}`} className="ar-skel-row">
                    <td colSpan={5}>
                      <span className="ar-skel" />
                    </td>
                  </tr>
                ))}
              {!loading && error && (
                <tr className="ar-skel-row">
                  <td colSpan={5}>
                    <div className="ar-empty ar-empty--error">
                      <LuCircleAlert />
                      <p>{error}</p>
                      <button type="button" className="ar-btn ar-btn--ghost" onClick={() => loadQueue()}>
                        Try again
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!loading && !error && rows.length === 0 && (
                <tr className="ar-skel-row">
                  <td colSpan={5}>
                    <div className="ar-empty">
                      <LuInbox />
                      <p>Nothing in “{tab.label}”.</p>
                    </div>
                  </td>
                </tr>
              )}
              {!loading &&
                !error &&
                rows.map((r) => {
                  const rv = r.review || {};
                  const isOpen = OPEN.includes(rv.status);
                  const go = () => setParams({ tab: tab.key, draft: r.draft_id });
                  return (
                    <tr
                      key={r.draft_id}
                      className="ar-click-row"
                      tabIndex={0}
                      onClick={go}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          go();
                        }
                      }}
                    >
                      <td className="ar-cell-draft" data-label="Draft">
                        <strong>{r.title}</strong>
                        <code>
                          {r.document_type} · {r.mode} · v{r.version}
                        </code>
                        {rv.user_note && <span className="ar-quote">“{rv.user_note}”</span>}
                      </td>
                      <td data-label="User / chat">
                        {rv.user_name || "–"}
                        {rv.chat_title && <span className="ar-sub">{rv.chat_title}</span>}
                      </td>
                      <td data-label="Status">
                        <StatusPill status={rv.status} label={rv.label || labels[rv.status]} />
                        {(rv.reviewer?.name || rv.round > 1) && (
                          <span className="ar-sub">
                            {rv.reviewer?.name}
                            {rv.round > 1 && ` · round ${rv.round}`}
                          </span>
                        )}
                      </td>
                      <td data-label="Checks">
                        {r.validation && <span className={`ar-pill ar-pill--val-${String(r.validation).toLowerCase()}`}>{String(r.validation).toLowerCase()}</span>}
                        {r.placeholders > 0 && <span className="ar-sub ar-warn-text">{r.placeholders} detail(s) required</span>}
                      </td>
                      <td data-label={isOpen ? "Waiting" : "Decided"} className="ar-when">
                        {isOpen ? waitingText(r.waiting_minutes) : formatIST(rv.decided_at || rv.updated_at)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default AdvocateReview;