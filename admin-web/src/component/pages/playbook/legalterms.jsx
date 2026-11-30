import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import axios from "axios";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { LuSearch, LuX, LuPlus, LuPencil, LuTrash2, LuHistory, LuInbox, LuSparkles, LuChevronDown } from "react-icons/lu";
import "./legalterm.css";

/* ------------------------------------------------------------------
   API — Python playbook builder.  Base: VITE_PYTHON_PATH + /playbook-builder
   Paths marked (?) are guesses — change them to the real ones.
   ------------------------------------------------------------------ */
const BASE = `${import.meta.env.VITE_PYTHON_PATH}/playbook-builder`;

const API = {
  list: "/terms",                                              // GET
  save: (term) => `/terms/${encodeURIComponent(term)}`,        // PUT { category, meaning, plain, expected_rev }  (add + edit)
  remove: (term) => `/terms/${encodeURIComponent(term)}`,      // DELETE { note, expected_rev }
  history: (term) => `/terms/${encodeURIComponent(term)}/history`, // GET
  suggestions: "/terms/suggestions",                           // GET ?limit=   (?)
  settings: "/terms-settings",                                 // PUT { max_hereinafter } -> { max_hereinafter, rev }
};
const SAVE_METHOD = "put"; // (?) change to "post" / "patch" if the API expects it

// Internal key — same one Billing sync uses (VITE_BILLING_INTERNAL_KEY in .env).
// WARNING: VITE_ variables are bundled into the browser JS; use a test key only.
const INTERNAL_KEY = import.meta.env.VITE_BILLING_INTERNAL_KEY;
const INTERNAL_KEY_HEADER = "X-Internal-Key"; // same header name as Billing sync

// Signed-in staff member — login.jsx saves the admin's id as localStorage "userId".
// A page can also pass it in router state: navigate("/legal-terms", { state: { id } })
let currentStaffId = null;
const readStoredStaffId = () => {
  try {
    return localStorage.getItem("userId");
  } catch (e) {
    return null;
  }
};

const staffHeaders = () => {
  const staffId = currentStaffId ?? readStoredStaffId();
  return {
    [INTERNAL_KEY_HEADER]: INTERNAL_KEY,
    ...(staffId ? { "X-Staff-Id": String(staffId) } : {}),
  };
};

const api = (method, path, { params, data } = {}) =>
  axios({ method, url: `${BASE}${path}`, params, data, headers: staffHeaders() });

/* ---------------- helpers ---------------- */
const CATEGORY_ORDER = ["essential", "useful", "legalese"];
const FALLBACK_LABELS = {
  essential: "Essential legal term — keep it when it is legally relevant",
  useful: "Useful term — only where technically appropriate",
  legalese: "Legalese — avoid; the draft check flags it",
};
const EMPTY_FORM = { term: "", category: "essential", meaning: "", plain: "" };

const formatIST = (value) => {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

const errorText = (err, fallback) => {
  const d = err?.response?.data;
  if (typeof d?.detail === "string") return d.detail;
  if (Array.isArray(d?.detail)) return d.detail.map((x) => x.msg || String(x)).join(", ");
  return d?.message || fallback;
};

const isConflict = (err) => err?.response?.status === 409 || err?.response?.status === 412;

const sourceLabel = (t) => {
  if (t.source === "file") return t.updated_by ? `file, edited by ${t.updated_by.name}` : "file";
  if (t.source === "admin") return t.updated_by ? `admin · ${t.updated_by.name}` : "admin";
  return t.source || "–";
};

const normaliseSuggestion = (s) => ({
  term: s.term ?? s.name ?? "",
  drafts: s.drafts ?? s.draft_count ?? s.count ?? s.uses,
  docTypes: s.document_types ?? s.doc_types ?? s.documents ?? [],
  why: s.why ?? s.reason ?? s.context ?? s.explanation ?? "",
  category: s.category,
  meaning: s.meaning,
});

/* ================================================================== */

const LegalTerms = () => {
  const location = useLocation();
  // router state id (if a page navigated here with one) wins over the stored login id
  currentStaffId = location.state?.id ?? readStoredStaffId();

  const [tab, setTab] = useState("register");

  // register
  const [data, setData] = useState({ terms: [], categories: FALLBACK_LABELS, counts: {}, rev: undefined, max_hereinafter: undefined });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  // max hereinafter setting
  const [hereinafter, setHereinafter] = useState("");
  const [savingSetting, setSavingSetting] = useState(false);

  // suggestions
  const [suggestions, setSuggestions] = useState([]);
  const [sugLoading, setSugLoading] = useState(false);
  const [sugError, setSugError] = useState("");
  const [sugLoaded, setSugLoaded] = useState(false);

  // dialogs
  const [form, setForm] = useState(null); // { mode: "add" | "edit", original?, values }
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null); // term object
  const [removeNote, setRemoveNote] = useState("");
  const [busyRemove, setBusyRemove] = useState(false);
  const [historyFor, setHistoryFor] = useState(null); // { term, loading, rows, error }

  const firstFieldRef = useRef(null);

  /* ---------------- data ---------------- */
  const loadTerms = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError("");
    try {
      const { data: d } = await api("get", API.list);
      setData({
        terms: Array.isArray(d?.terms) ? d.terms : [],
        categories: d?.categories || FALLBACK_LABELS,
        counts: d?.counts || {},
        rev: d?.rev,
        max_hereinafter: d?.max_hereinafter,
        version: d?.version,
      });
      setHereinafter(d?.max_hereinafter ?? "");
    } catch (err) {
      console.error("Legal terms load failed:", err);
      const status = err.response?.status;
      const body = err.response?.data;
      setLoadError(
        body?.error === "FORBIDDEN" && /staff/i.test(body?.message || "")
          ? "Your staff id wasn't sent. Log out and log in again, then reopen this page."
          : status === 401 || status === 403
          ? `The playbook API rejected the internal key (${status}: ${errorText(err, "unauthorized")}). Check VITE_BILLING_INTERNAL_KEY.`
          : status
          ? `The server returned ${status}. ${errorText(err, "")}`
          : "Couldn't reach the playbook server. Check VITE_PYTHON_PATH and your connection."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    setSugLoading(true);
    setSugError("");
    try {
      const { data: d } = await api("get", API.suggestions, { params: { limit: 50 } });
      const arr = Array.isArray(d) ? d : d?.suggestions || d?.terms || d?.data || [];
      setSuggestions(arr.map(normaliseSuggestion));
      setSugLoaded(true);
    } catch (err) {
      console.error("Suggestions load failed:", err);
      setSugError(err.response ? `The server returned ${err.response.status}.` : "Couldn't load suggestions.");
    } finally {
      setSugLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTerms();
  }, [loadTerms]);

  useEffect(() => {
    if (tab === "suggested" && !sugLoaded) loadSuggestions();
  }, [tab, sugLoaded, loadSuggestions]);

  // keep the local rev in step with every write
  const bumpRev = (rev) => {
    if (rev !== undefined) setData((d) => ({ ...d, rev }));
  };

  /* ---------------- derived ---------------- */
  const categoryKeys = useMemo(() => {
    const keys = Object.keys(data.categories || {});
    return [...CATEGORY_ORDER.filter((k) => keys.includes(k)), ...keys.filter((k) => !CATEGORY_ORDER.includes(k))];
  }, [data.categories]);

  const counts = useMemo(() => {
    const c = {};
    categoryKeys.forEach((k) => (c[k] = data.terms.filter((t) => t.category === k).length));
    return c;
  }, [data.terms, categoryKeys]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.terms.filter((t) => {
      if (category !== "all" && t.category !== category) return false;
      if (!q) return true;
      return [t.term, t.meaning, t.plain].some((v) => String(v ?? "").toLowerCase().includes(q));
    });
  }, [data.terms, search, category]);

  const knownTerms = useMemo(() => new Set(data.terms.map((t) => String(t.term).toLowerCase())), [data.terms]);
  const newSuggestions = suggestions.filter((s) => !knownTerms.has(String(s.term).toLowerCase()));
  const visibleSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return newSuggestions;
    return newSuggestions.filter((s) => [s.term, s.why].some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [newSuggestions, search]);

  /* ---------------- add / edit ---------------- */
  const openAdd = (preset = {}) => {
    setFormError("");
    setForm({
      mode: "add",
      values: { ...EMPTY_FORM, ...preset, plain: preset.plain ?? "", meaning: preset.meaning ?? "" },
    });
  };

  const openEdit = (t) => {
    setFormError("");
    setForm({
      mode: "edit",
      original: t,
      values: { term: t.term, category: t.category, meaning: t.meaning || "", plain: t.plain || "" },
    });
  };

  const setField = (k, v) => setForm((f) => ({ ...f, values: { ...f.values, [k]: v } }));

  const submitForm = async () => {
    const v = form.values;
    const term = v.term.trim();
    if (!term) return setFormError("Enter the term.");
    if (!v.meaning.trim()) return setFormError("Enter the meaning users will see.");
    if (v.category === "legalese" && !v.plain.trim())
      return setFormError("Legalese needs the plain words to use instead.");
    if (form.mode === "add" && knownTerms.has(term.toLowerCase()))
      return setFormError(`"${term}" is already in the register. Edit it instead.`);

    setSaving(true);
    setFormError("");
    try {
      const payload = {
        category: v.category,
        meaning: v.meaning.trim(),
        plain: v.plain.trim() || null,
        expected_rev: data.rev,
      };
      // renaming a term = save under the new name, then remove the old one
      const renamed = form.mode === "edit" && term.toLowerCase() !== String(form.original.term).toLowerCase();
      const { data: saved } = await api(SAVE_METHOD, API.save(term), { data: payload });
      bumpRev(saved?.rev);
      if (renamed) {
        const { data: del } = await api("delete", API.remove(form.original.term), {
          data: { note: `Renamed to "${term}"`, expected_rev: saved?.rev ?? data.rev },
        });
        bumpRev(del?.rev);
      }
      toast.success(form.mode === "add" ? `Added "${term}"` : `Saved "${term}"`);
      setForm(null);
      await loadTerms({ quiet: true });
      if (form.mode === "add" && sugLoaded) setSuggestions((s) => s.filter((x) => x.term.toLowerCase() !== term.toLowerCase()));
    } catch (err) {
      console.error("Save term failed:", err);
      if (isConflict(err)) {
        setFormError("Someone else changed the register just now. The list has been reloaded — check it and save again.");
        loadTerms({ quiet: true });
      } else {
        setFormError(errorText(err, "Couldn't save the term."));
      }
    } finally {
      setSaving(false);
    }
  };

  /* ---------------- remove ---------------- */
  const confirmRemove = async () => {
    setBusyRemove(true);
    try {
      const { data: res } = await api("delete", API.remove(removing.term), {
        data: { note: removeNote.trim() || null, expected_rev: data.rev },
      });
      bumpRev(res?.rev);
      toast.success(`Removed "${removing.term}"`);
      setRemoving(null);
      await loadTerms({ quiet: true });
    } catch (err) {
      console.error("Remove term failed:", err);
      if (isConflict(err)) {
        toast.error("The register changed just now. Reloaded — try again.");
        loadTerms({ quiet: true });
      } else {
        toast.error(errorText(err, "Couldn't remove the term."));
      }
    } finally {
      setBusyRemove(false);
    }
  };

  /* ---------------- history ---------------- */
  const openHistory = async (t) => {
    setHistoryFor({ term: t.term, loading: true, rows: [], error: "" });
    try {
      const { data: d } = await api("get", API.history(t.term));
      setHistoryFor({ term: t.term, loading: false, rows: Array.isArray(d?.history) ? d.history : [], error: "" });
    } catch (err) {
      setHistoryFor({ term: t.term, loading: false, rows: [], error: errorText(err, "Couldn't load the history.") });
    }
  };

  /* ---------------- max "hereinafter" ---------------- */
  const saveHereinafter = async () => {
    const n = Number(hereinafter);
    if (hereinafter === "" || Number.isNaN(n) || n < 0) {
      setHereinafter(data.max_hereinafter ?? "");
      return;
    }
    if (n === data.max_hereinafter) return;
    setSavingSetting(true);
    try {
      const { data: res } = await api("put", API.settings, { data: { max_hereinafter: n } });
      const saved = res?.max_hereinafter ?? n;
      bumpRev(res?.rev);
      setData((d) => ({ ...d, max_hereinafter: saved }));
      setHereinafter(saved);
      toast.success(`Max "hereinafter" per draft set to ${saved}`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't save the setting."));
      setHereinafter(data.max_hereinafter ?? "");
    } finally {
      setSavingSetting(false);
    }
  };

  /* ---------------- dialogs: Esc closes, focus first field ---------------- */
  const anyDialog = form || removing || historyFor;
  useEffect(() => {
    if (!anyDialog) return undefined;
    setTimeout(() => firstFieldRef.current?.focus(), 30);
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setForm(null);
      setRemoving(null);
      setHistoryFor(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [anyDialog]);

  const labelFor = (k) => data.categories?.[k] || FALLBACK_LABELS[k] || k;

  /* ================================================================ */
  return (
    <div className="lt">
      <ToastContainer position="top-right" />

      {/* ---------- header ---------- */}
      <header className="lt-row lt-head">
        <div>
          <h1 className="inboxhead">Legal terms</h1>
        </div>
        <div className="lt-head-actions">
          <label className="lt-search">
            <LuSearch aria-hidden="true" />
            <input
              type="text"
              placeholder={tab === "register" ? "Search terms or meanings" : "Search suggested terms"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                <LuX />
              </button>
            )}
          </label>
          <button type="button" className="lt-btn lt-btn--primary" onClick={() => openAdd()}>
            <LuPlus aria-hidden="true" /> Add term
          </button>
        </div>
      </header>

      <section className="lt-row lt-panel">
        {/* ---------- tabs (left) + type filter & setting (right) ---------- */}
        <div className="lt-tabbar">
        <div className="lt-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "register"}
            className={`lt-tab ${tab === "register" ? "is-on" : ""}`}
            onClick={() => setTab("register")}
          >
            Register
            {!loading && <span className="lt-count">{data.terms.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "suggested"}
            className={`lt-tab ${tab === "suggested" ? "is-on" : ""}`}
            onClick={() => setTab("suggested")}
          >
            <LuSparkles aria-hidden="true" /> Suggested by drafts
            {sugLoaded && <span className="lt-count">{newSuggestions.length}</span>}
          </button>
        </div>

        {tab === "register" ? (
          <div className="lt-tabbar-right">
            <label className={`lt-select lt-select--${category}`}>
              <span className="lt-visually-hidden">Filter by type</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={loading}>
                <option value="all">All ({data.terms.length})</option>
                {categoryKeys.map((k) => (
                  <option key={k} value={k}>
                    {k.charAt(0).toUpperCase() + k.slice(1)} ({counts[k] ?? 0})
                  </option>
                ))}
              </select>
              <LuChevronDown className="lt-select-caret" aria-hidden="true" />
            </label>

            <div className="lt-setting">
              <label htmlFor="lt-hereinafter">
                Max "hereinafter" per draft
                {data.rev !== undefined && <span className="lt-rev">rev {data.rev}</span>}
              </label>
              <input
                id="lt-hereinafter"
                type="number"
                min="0"
                value={hereinafter}
                onChange={(e) => setHereinafter(e.target.value)}
                onBlur={saveHereinafter}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                disabled={savingSetting || loading}
              />
            </div>
          </div>
        ) : (
          <p className="lt-tabbar-note">
            Terms the AI used in users' drafts that aren't in the register yet, most used first. Add the ones that
            matter.
          </p>
        )}
        </div>

        {tab === "register" ? (
          <>
            {/* ---------- register table ---------- */}
            <div className="lt-table-wrap">
              <table className="lt-table">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>Type</th>
                    <th>Meaning</th>
                    <th>Use instead</th>
                    <th>From</th>
                    <th className="lt-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="lt-skel-row">
                        {Array.from({ length: 6 }).map((__, j) => (
                          <td key={j}>
                            <span className="lt-skel" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : loadError ? (
                    <tr>
                      <td colSpan={6}>
                        <div className="lt-empty lt-empty--error">
                          <p>{loadError}</p>
                          <button type="button" className="lt-btn lt-btn--ghost" onClick={() => loadTerms()}>
                            Try again
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <div className="lt-empty">
                          <LuInbox aria-hidden="true" />
                          <p>
                            {search.trim()
                              ? `No ${category === "all" ? "" : category + " "}terms match "${search.trim()}".`
                              : "No terms of this type yet. Use Add term to create one."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filtered.map((t) => {
                      const hasHistory = t.source !== "file" || !!t.updated_by;
                      return (
                        <tr key={t.term}>
                          <td className="lt-term" data-label="Term">
                            {t.term}
                          </td>
                          <td data-label="Type" className="lt-cell-type">
                            <span className={`lt-pill lt-pill--${t.category}`} title={labelFor(t.category)}>
                              {t.category}
                            </span>
                          </td>
                          <td className="lt-meaning" data-label="Meaning">
                            {t.meaning || <span className="lt-muted">–</span>}
                          </td>
                          <td data-label="Use instead">{t.plain || <span className="lt-muted">–</span>}</td>
                          <td className="lt-from" data-label="From">
                            {sourceLabel(t)}
                            {t.updated_at && <span className="lt-from-date">{formatIST(t.updated_at)}</span>}
                          </td>
                          <td className="lt-right lt-cell-actions">
                            <div className="lt-actions">
                              <button type="button" className="lt-icon-btn" onClick={() => openEdit(t)} title="Edit" aria-label={`Edit ${t.term}`}>
                                <LuPencil />
                              </button>
                              {hasHistory && (
                                <button type="button" className="lt-icon-btn" onClick={() => openHistory(t)} title="History" aria-label={`History of ${t.term}`}>
                                  <LuHistory />
                                </button>
                              )}
                              <button
                                type="button"
                                className="lt-icon-btn lt-icon-btn--danger"
                                onClick={() => {
                                  setRemoving(t);
                                  setRemoveNote("");
                                }}
                                title="Remove"
                                aria-label={`Remove ${t.term}`}
                              >
                                <LuTrash2 />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          /* ---------- suggestions ---------- */
          <>
            <div className="lt-table-wrap">
              <table className="lt-table lt-table--sug">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>Drafts</th>
                    <th>Document types</th>
                    <th>Why the AI used it</th>
                    <th className="lt-right" />
                  </tr>
                </thead>
                <tbody>
                  {sugLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="lt-skel-row">
                        {Array.from({ length: 5 }).map((__, j) => (
                          <td key={j}>
                            <span className="lt-skel" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : sugError ? (
                    <tr>
                      <td colSpan={5}>
                        <div className="lt-empty lt-empty--error">
                          <p>{sugError}</p>
                          <button type="button" className="lt-btn lt-btn--ghost" onClick={loadSuggestions}>
                            Try again
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : visibleSuggestions.length === 0 ? (
                    <tr>
                      <td colSpan={5}>
                        <div className="lt-empty">
                          <LuSparkles aria-hidden="true" />
                          <p>
                            {search.trim()
                              ? `No suggested terms match "${search.trim()}".`
                              : "No new terms from drafts. Everything the AI used is already in the register."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    visibleSuggestions.map((s) => (
                      <tr key={s.term}>
                        <td className="lt-term" data-label="Term">
                          {s.term}
                        </td>
                        <td data-label="Drafts" className="lt-num">
                          {s.drafts ?? "–"}
                        </td>
                        <td data-label="Document types" className="lt-doc-types">
                          {(Array.isArray(s.docTypes) ? s.docTypes : [s.docTypes]).filter(Boolean).map((d) => (
                            <span key={d} className="lt-doc">
                              {d}
                            </span>
                          ))}
                        </td>
                        <td className="lt-meaning" data-label="Why the AI used it">
                          {s.why || <span className="lt-muted">–</span>}
                        </td>
                        <td className="lt-right lt-cell-actions">
                          <button
                            type="button"
                            className="lt-btn lt-btn--outline"
                            onClick={() => openAdd({ term: s.term, category: s.category || "useful", meaning: s.meaning || "" })}
                          >
                            <LuPlus aria-hidden="true" /> Add
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* ---------- add / edit dialog ---------- */}
      {form &&
        createPortal(
          <div className="lt-modal-backdrop" onMouseDown={() => !saving && setForm(null)}>
            <div className="lt-modal" role="dialog" aria-modal="true" aria-labelledby="lt-form-title" onMouseDown={(e) => e.stopPropagation()}>
              <div className="lt-modal-head">
                <h2 id="lt-form-title">{form.mode === "add" ? "Add a legal term" : `Edit "${form.original.term}"`}</h2>
                <button type="button" className="lt-icon-btn" onClick={() => setForm(null)} aria-label="Close">
                  <LuX />
                </button>
              </div>
              <form
                className="lt-modal-body"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitForm();
                }}
              >
                <label className="lt-field">
                  <span>Term</span>
                  <input ref={firstFieldRef} type="text" value={form.values.term} onChange={(e) => setField("term", e.target.value)} />
                </label>

                <div className="lt-field">
                  <span>Type</span>
                  <div className="lt-type-options" role="radiogroup">
                    {categoryKeys.map((k) => (
                      <label key={k} className={`lt-type-option lt-type-option--${k} ${form.values.category === k ? "is-on" : ""}`}>
                        <input
                          type="radio"
                          name="lt-category"
                          value={k}
                          checked={form.values.category === k}
                          onChange={() => setField("category", k)}
                        />
                        <span className="lt-type-name">{k}</span>
                        <span className="lt-type-desc">{labelFor(k).split("—").slice(1).join("—").trim() || labelFor(k)}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="lt-field">
                  <span>Meaning (users see this when they tap the term)</span>
                  <textarea rows={3} value={form.values.meaning} onChange={(e) => setField("meaning", e.target.value)} />
                </label>

                <label className="lt-field">
                  <span>
                    Plain words to use instead
                    {form.values.category === "legalese" ? <em className="lt-req"> required for legalese</em> : <em> optional</em>}
                  </span>
                  <input type="text" value={form.values.plain} onChange={(e) => setField("plain", e.target.value)} />
                </label>

                {formError && <p className="lt-form-error">{formError}</p>}

                <div className="lt-modal-actions">
                  <button type="button" className="lt-btn lt-btn--ghost" onClick={() => setForm(null)} disabled={saving}>
                    Cancel
                  </button>
                  <button type="submit" className="lt-btn lt-btn--primary" disabled={saving}>
                    {saving ? "Saving…" : form.mode === "add" ? "Add term" : "Save changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* ---------- remove dialog ---------- */}
      {removing &&
        createPortal(
          <div className="lt-modal-backdrop" onMouseDown={() => !busyRemove && setRemoving(null)}>
            <div className="lt-modal lt-modal--sm" role="dialog" aria-modal="true" aria-labelledby="lt-remove-title" onMouseDown={(e) => e.stopPropagation()}>
              <div className="lt-modal-head">
                <h2 id="lt-remove-title">Remove "{removing.term}"?</h2>
                <button type="button" className="lt-icon-btn" onClick={() => setRemoving(null)} aria-label="Close">
                  <LuX />
                </button>
              </div>
              <div className="lt-modal-body">
                <p className="lt-modal-text">
                  Drafts stop using its meaning and the terminology check stops flagging it. It stays in the history.
                </p>
                <label className="lt-field">
                  <span>
                    Note <em>optional</em>
                  </span>
                  <textarea ref={firstFieldRef} rows={3} value={removeNote} onChange={(e) => setRemoveNote(e.target.value)} />
                </label>
                <div className="lt-modal-actions">
                  <button type="button" className="lt-btn lt-btn--ghost" onClick={() => setRemoving(null)} disabled={busyRemove}>
                    Cancel
                  </button>
                  <button type="button" className="lt-btn lt-btn--danger" onClick={confirmRemove} disabled={busyRemove}>
                    {busyRemove ? "Removing…" : "Remove"}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ---------- history dialog ---------- */}
      {historyFor &&
        createPortal(
          <div className="lt-modal-backdrop" onMouseDown={() => setHistoryFor(null)}>
            <div className="lt-modal lt-modal--wide" role="dialog" aria-modal="true" aria-labelledby="lt-history-title" onMouseDown={(e) => e.stopPropagation()}>
              <div className="lt-modal-head">
                <h2 id="lt-history-title">History — {historyFor.term}</h2>
                <button ref={firstFieldRef} type="button" className="lt-icon-btn" onClick={() => setHistoryFor(null)} aria-label="Close">
                  <LuX />
                </button>
              </div>
              <div className="lt-modal-body">
                {historyFor.loading ? (
                  <p className="lt-muted">Loading history…</p>
                ) : historyFor.error ? (
                  <p className="lt-form-error">{historyFor.error}</p>
                ) : historyFor.rows.length === 0 ? (
                  <p className="lt-muted">No changes recorded yet.</p>
                ) : (
                  <ol className="lt-timeline">
                    {[...historyFor.rows].reverse().map((h, i) => (
                      <li key={i} className="lt-timeline-item">
                        <div className="lt-timeline-head">
                          <span className={`lt-change lt-change--${h.change}`}>{h.change}</span>
                          <span className="lt-timeline-who">{h.by?.name || "Unknown"}</span>
                          {h.by?.role && <span className="lt-muted">· {h.by.role}</span>}
                          <span className="lt-timeline-when">{formatIST(h.at)}</span>
                        </div>
                        {h.note && <p className="lt-timeline-note">"{h.note}"</p>}
                        {h.before && (
                          <div className="lt-before">
                            <span className="lt-before-label">Before</span>
                            <span className={`lt-pill lt-pill--${h.before.category}`}>{h.before.category}</span>
                            <span>{h.before.meaning}</span>
                            {h.before.plain && <span className="lt-muted">→ use "{h.before.plain}"</span>}
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
                <div className="lt-modal-actions">
                  <button type="button" className="lt-btn lt-btn--ghost" onClick={() => setHistoryFor(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default LegalTerms;