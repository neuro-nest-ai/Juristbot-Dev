import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { LuRefreshCw, LuChevronRight, LuSearch, LuX, LuCopy, LuInbox, LuHourglass, LuCircleAlert, LuCircleCheck } from "react-icons/lu";
import axios from "axios";
import "./billingsync.css";

// Python backend — set in .env.local / .env.dev / .env.prod:
//   VITE_PYTHON_PATH=http://...
//   VITE_BILLING_INTERNAL_KEY=...
// WARNING: every VITE_ variable is bundled into the browser JS, so this key is
// readable by anyone who opens the admin site. Use a test key only (see notes).
const baseURL = import.meta.env.VITE_PYTHON_PATH;
const INTERNAL_KEY = import.meta.env.VITE_BILLING_INTERNAL_KEY;
const INTERNAL_KEY_HEADER = "X-Internal-Key"; // change if the Python API expects another header name

const billingApi = (method, path, { params, data } = {}) =>
  axios({
    method,
    url: `${baseURL}${path}`,
    params,
    data,
    headers: { [INTERNAL_KEY_HEADER]: INTERNAL_KEY },
  });

const API = {
  list: "/credits/internal/usage",                                  // GET ?status=pending,failed  (one call, tabs filter locally)
  checkNow: null,                                                   // no endpoint yet — "Check now" just reloads
  resend: (turnId) => `/credits/internal/usage/${turnId}/resend`,   // POST
  waive: (turnId) => `/credits/internal/usage/${turnId}/ack`,       // POST { status: "waived", reason }
};

// fetched once; Pending / Failed / user filter are applied in the browser
const LIST_STATUS = "pending,failed";

const AUTO_REFRESH_MS = 60_000; // the safety job runs every minute
const TABS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "failed", label: "Failed" },
];

/* ---------------- helpers ---------------- */
const num = (v) => (v === null || v === undefined || v === "" ? "–" : Number(v).toLocaleString("en-IN"));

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

const pick = (obj, ...keys) => {
  for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  return undefined;
};

const normaliseRow = (r) => {
  const usage = r.usage || {};
  const total = usage.total || {};
  const models = Array.isArray(usage.models) ? usage.models : [];
  // main model = the one with the most tokens (embeddings etc. come after)
  const sortedModels = [...models].sort((a, b) => (b.total_tokens || 0) - (a.total_tokens || 0));
  return {
    turnId: String(pick(r, "turn_id", "turnId", "id", "_id") ?? ""),
    userId: pick(r, "user_id", "userId"),
    username: pick(r, "username", "user_name"),
    createdAt: pick(r, "created_at", "createdAt", "timestamp"),
    model: sortedModels[0]?.model || pick(r, "model"),
    extraModels: sortedModels.slice(1),
    models: sortedModels,
    tokensIn: pick(total, "input_tokens") ?? pick(r, "input_tokens", "tokens_in"),
    tokensCached: pick(total, "cache_read_tokens") ?? pick(r, "cached_tokens", "cache_read_tokens"),
    tokensOut: pick(total, "output_tokens") ?? pick(r, "output_tokens", "tokens_out"),
    callCount: Array.isArray(usage.calls) ? usage.calls.length : undefined,
    externalCost: usage.external_apis?.cost_inr,
    credits: pick(r, "credits", "amount", "cost"),
    status: String(pick(r, "status") || "pending").toLowerCase(),
    attempts: pick(r, "attempts", "retry_count"),
    lastError: pick(r, "last_error", "error", "error_message"),
    sessionId: pick(r, "session_id"),
    messageId: pick(r, "message_id"),
    source: pick(r, "source"),
    turnStatus: pick(r, "turn_status"),
    billingMode: pick(r, "billing_mode"),
    ackUrl: pick(r, "ack_url"),
    raw: r,
  };
};

const normaliseList = (data) => {
  const arr = Array.isArray(data) ? data : data?.reports || data?.data || data?.rows || [];
  return arr.map(normaliseRow);
};

const normaliseSummary = (d = {}) => ({
  pending: pick(d, "pending", "pending_count", "waiting"),
  failed: pick(d, "failed", "failed_count"),
});



const STATUS_LABEL = { pending: "Pending", failed: "Failed", waived: "Waived", synced: "Synced", acked: "Synced" };

/* ================================================================== */

const BillingSync = () => {
  const [tab, setTab] = useState("all");
  const [userFilter, setUserFilter] = useState("");
  const [allRows, setAllRows] = useState([]); // everything from the one API call
  const [summary, setSummary] = useState(normaliseSummary());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState({}); // { [turnId]: "resend" | "waive" }
  const [expanded, setExpanded] = useState(null);
  const [waiveRow, setWaiveRow] = useState(null);
  const [waiveReason, setWaiveReason] = useState("");
  const reasonRef = useRef(null);

  const userQuery = userFilter.trim();

  // one request; tabs and the user filter never hit the API
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError("");
    try {
      const { data } = await billingApi("get", API.list, { params: { status: LIST_STATUS } });
      setAllRows(normaliseList(data));
      const body = data && !Array.isArray(data) ? data : {};
      setSummary(normaliseSummary(body.summary || body));
    } catch (err) {
      console.error("Billing sync load failed:", err);
      const status = err.response?.status;
      const detail = err.response?.data?.detail || err.response?.data?.message;
      setLoadError(
        status === 401 || status === 403
          ? `The billing API rejected the internal key (${status}${detail ? `: ${detail}` : ""}). Check VITE_BILLING_INTERNAL_KEY.`
          : status
          ? `The server returned ${status}${detail ? `: ${detail}` : ""}.`
          : "Couldn't reach the billing server. Check VITE_PYTHON_PATH and your connection."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // quiet auto-refresh, paused while the tab is hidden
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") load({ quiet: true });
    }, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  /* ---------------- actions ---------------- */
  const handleCheckNow = async () => {
    setChecking(true);
    try {
      if (API.checkNow) {
        const { data } = await billingApi("post", API.checkNow);
        const cleared = pick(data || {}, "cleared", "synced", "acked");
        toast.success(cleared !== undefined ? `Check finished — ${cleared} cleared` : "Check finished");
      }
      await load({ quiet: true });
    } catch (err) {
      toast.error("Check failed. Try again in a minute.");
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async (row) => {
    setBusy((b) => ({ ...b, [row.turnId]: "resend" }));
    try {
      await billingApi("post", API.resend(row.turnId));
      toast.success(`Resent ${row.turnId.slice(0, 8)} to Node`);
      await load({ quiet: true });
    } catch (err) {
      toast.error(err.response?.data?.detail || err.response?.data?.message || "Resend failed. Node didn't accept the usage.");
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[row.turnId];
        return n;
      });
    }
  };

  const openWaive = (row) => {
    setWaiveRow(row);
    setWaiveReason("");
  };

  const confirmWaive = async () => {
    if (!waiveRow || !waiveReason.trim()) return;
    const row = waiveRow;
    setBusy((b) => ({ ...b, [row.turnId]: "waive" }));
    try {
      await billingApi("post", row.ackUrl || API.waive(row.turnId), {
        data: { status: "waived", reason: waiveReason.trim() },
      });
      toast.success(`Waived ${row.turnId.slice(0, 8)}`);
      setWaiveRow(null);
      await load({ quiet: true });
    } catch (err) {
      toast.error(err.response?.data?.detail || err.response?.data?.message || "Waive failed.");
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[row.turnId];
        return n;
      });
    }
  };

  // waive dialog: focus the reason box, Esc closes
  useEffect(() => {
    if (!waiveRow) return undefined;
    reasonRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && setWaiveRow(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [waiveRow]);

  const copy = (text) => {
    try {
      navigator.clipboard.writeText(text);
      toast.info("Copied");
    } catch (e) {
      /* clipboard blocked */
    }
  };

  /* ---------------- derived ---------------- */
  const userRows = useMemo(
    () => (userQuery ? allRows.filter((r) => String(r.userId ?? "").includes(userQuery)) : allRows),
    [allRows, userQuery]
  );
  const rows = useMemo(
    () => (tab === "all" ? userRows : userRows.filter((r) => r.status === tab)),
    [userRows, tab]
  );
  const tabCount = {
    all: userRows.length,
    pending: userRows.filter((r) => r.status === "pending").length,
    failed: userRows.filter((r) => r.status === "failed").length,
  };
  const pendingCount = summary.pending ?? allRows.filter((r) => r.status === "pending").length;
  const failedCount = summary.failed ?? allRows.filter((r) => r.status === "failed").length;

  const emptyText = useMemo(() => {
    if (userQuery) return `No ${tab === "all" ? "" : tab + " "}turns for user ${userQuery}.`;
    if (tab === "pending") return "Nothing waiting. Every answer has been confirmed by Node.";
    if (tab === "failed") return "No failed payments.";
    return "Nothing to sync. Every answer has been confirmed by Node.";
  }, [tab, userQuery]);

  return (
    <div className="bs">
      <ToastContainer position="top-right" />

      {/* ---------- header ---------- */}
      <header className="bs-row bs-head">
        <div>
          <h1 className="inboxhead">Billing sync</h1>
        </div>
        <button type="button" className="bs-btn bs-btn--primary" onClick={handleCheckNow} disabled={checking}>
          <LuRefreshCw className={checking ? "bs-spin" : ""} aria-hidden="true" />
          {checking ? "Checking…" : "Check now"}
        </button>
      </header>

      {/* ---------- stats (click a card to filter the table) ---------- */}
      <div className="bs-row bs-stats">
        {[
          {
            id: "pending",
            label: "Waiting for Node",
            value: pendingCount,
            tone: "amber",
            Icon: LuHourglass,
            hint: "Pending answers · user is blocked at 3",
            clear: "Every answer has been confirmed",
          },
          {
            id: "failed",
            label: "Payment failed",
            value: failedCount,
            tone: "red",
            Icon: LuCircleAlert,
            hint: 'User sees "payment due"',
            clear: "No failed payments",
          },
        ].map(({ id, label, value, tone, Icon, hint, clear }) => {
          const isClear = !loading && !loadError && Number(value) === 0;
          const StatIcon = isClear ? LuCircleCheck : Icon;
          return (
            <button
              key={id}
              type="button"
              className={`bs-stat bs-stat--${isClear ? "clear" : tone} ${tab === id ? "is-active" : ""}`}
              onClick={() => {
                setTab(tab === id ? "all" : id);
                setExpanded(null);
              }}
              aria-pressed={tab === id}
              title={tab === id ? "Show all" : `Show only ${label.toLowerCase()}`}
            >
              <span className="bs-stat-icon" aria-hidden="true">
                <StatIcon />
              </span>
              <span className="bs-stat-body">
                <span className="bs-stat-label">{label}</span>
                <span className="bs-stat-value">{loading ? "…" : num(value)}</span>
                <span className="bs-stat-hint">{isClear ? clear : hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* ---------- table ---------- */}
      <section className="bs-row bs-panel">
        <div className="bs-toolbar">
          <div className="bs-tabs" role="tablist" aria-label="Filter by status">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`bs-tab ${tab === t.id ? "is-on" : ""}`}
                onClick={() => {
                  setTab(t.id);
                  setExpanded(null);
                }}
              >
                {t.label}
                {!loading && !loadError && <span className="bs-tab-count">{tabCount[t.id]}</span>}
              </button>
            ))}
          </div>
          <label className="bs-filter">
            <span>User ID</span>
            <span className="bs-filter-input">
              <LuSearch aria-hidden="true" />
              <input
                type="text"
                inputMode="numeric"
                placeholder="all users"
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
              />
              {userFilter && (
                <button type="button" aria-label="Clear user filter" onClick={() => setUserFilter("")}>
                  <LuX />
                </button>
              )}
            </span>
          </label>
        </div>

        <div className="bs-table-wrap">
          <table className="bs-table">
            <thead>
              <tr>
                <th>Turn</th>
                <th>User</th>
                <th>When (IST)</th>
                <th>Model</th>
                <th>Tokens: in · cached · out</th>
                <th>Status</th>
                <th className="bs-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={`sk-${i}`} className="bs-skel-row">
                    {Array.from({ length: 7 }).map((__, j) => (
                      <td key={j}>
                        <span className="bs-skel" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : loadError ? (
                <tr>
                  <td colSpan={7}>
                    <div className="bs-empty bs-empty--error">
                      <p>{loadError}</p>
                      <button type="button" className="bs-btn bs-btn--ghost" onClick={() => load()}>
                        Try again
                      </button>
                    </div>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="bs-empty">
                      <LuInbox aria-hidden="true" />
                      <p>{emptyText}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const open = expanded === row.turnId;
                  const canAct = row.status === "pending" || row.status === "failed";
                  const rowBusy = busy[row.turnId];
                  return (
                    <React.Fragment key={row.turnId}>
                      <tr className={open ? "is-open" : ""}>
                        <td data-label="Turn" className="bs-cell-turn">
                          <button
                            type="button"
                            className="bs-turn"
                            onClick={() => setExpanded(open ? null : row.turnId)}
                            aria-expanded={open}
                            title={row.turnId}
                          >
                            <LuChevronRight className="bs-caret" aria-hidden="true" />
                            {row.turnId.slice(0, 8)}
                          </button>
                        </td>
                        <td data-label="User" className="bs-strong">{row.userId ?? "–"}</td>
                        <td data-label="When (IST)" className="bs-when">{formatIST(row.createdAt)}</td>
                        <td data-label="Model" className="bs-mono">
                          {row.model || "–"}
                          {row.extraModels.length > 0 && (
                            <span
                              className="bs-more"
                              title={row.extraModels.map((m) => m.model).join(", ")}
                            >
                              +{row.extraModels.length}
                            </span>
                          )}
                        </td>
                        <td data-label="Tokens: in · cached · out" className="bs-tokens">
                          {num(row.tokensIn)} · {num(row.tokensCached)} · {num(row.tokensOut)}
                        </td>
                        <td data-label="Status" className="bs-cell-status">
                          <span className={`bs-pill bs-pill--${row.status}`}>
                            {STATUS_LABEL[row.status] || row.status}
                          </span>
                        </td>
                        <td className="bs-right bs-cell-actions">
                          {canAct ? (
                            <div className="bs-actions">
                              <button
                                type="button"
                                className="bs-btn bs-btn--outline"
                                onClick={() => handleResend(row)}
                                disabled={!!rowBusy}
                              >
                                {rowBusy === "resend" ? "Sending…" : "Resend"}
                              </button>
                              <button
                                type="button"
                                className="bs-btn bs-btn--ghost"
                                onClick={() => openWaive(row)}
                                disabled={!!rowBusy}
                              >
                                Waive…
                              </button>
                            </div>
                          ) : (
                            <span className="bs-muted">—</span>
                          )}
                        </td>
                      </tr>
                      {open && (
                        <tr className="bs-detail-row">
                          <td colSpan={7}>
                            <dl className="bs-detail">
                              <div>
                                <dt>Turn ID</dt>
                                <dd className="bs-mono">
                                  {row.turnId}
                                  <button type="button" className="bs-copy" onClick={() => copy(row.turnId)} aria-label="Copy turn ID">
                                    <LuCopy />
                                  </button>
                                </dd>
                              </div>
                              {row.username && (
                                <div>
                                  <dt>User</dt>
                                  <dd>{row.username}</dd>
                                </div>
                              )}
                              {row.sessionId && (
                                <div>
                                  <dt>Session</dt>
                                  <dd className="bs-mono">{row.sessionId}</dd>
                                </div>
                              )}
                              {row.messageId && (
                                <div>
                                  <dt>Message ID</dt>
                                  <dd className="bs-mono">{row.messageId}</dd>
                                </div>
                              )}
                              {(row.source || row.billingMode) && (
                                <div>
                                  <dt>Source · billing mode</dt>
                                  <dd>
                                    {row.source || "–"} · {row.billingMode || "–"}
                                  </dd>
                                </div>
                              )}
                              {row.turnStatus && (
                                <div>
                                  <dt>Answer status</dt>
                                  <dd>{row.turnStatus}</dd>
                                </div>
                              )}
                              {row.callCount !== undefined && (
                                <div>
                                  <dt>Model calls</dt>
                                  <dd>{num(row.callCount)}</dd>
                                </div>
                              )}
                              {row.externalCost !== undefined && (
                                <div>
                                  <dt>External API cost</dt>
                                  <dd>₹{Number(row.externalCost).toFixed(2)}</dd>
                                </div>
                              )}
                              {row.models.length > 0 && (
                                <div className="bs-detail-wide">
                                  <dt>Tokens by model (in · cached · out)</dt>
                                  <dd className="bs-model-list">
                                    {row.models.map((m) => (
                                      <span key={m.model} className="bs-model-item">
                                        <span className="bs-mono">{m.model}</span>
                                        <span className="bs-muted">
                                          {num(m.input_tokens)} · {num(m.cache_read_tokens)} · {num(m.output_tokens)}
                                          {m.calls ? ` · ${m.calls} call${m.calls > 1 ? "s" : ""}` : ""}
                                        </span>
                                      </span>
                                    ))}
                                  </dd>
                                </div>
                              )}
                              {row.credits !== undefined && (
                                <div>
                                  <dt>Credits to deduct</dt>
                                  <dd>{num(row.credits)}</dd>
                                </div>
                              )}
                              {row.attempts !== undefined && (
                                <div>
                                  <dt>Attempts</dt>
                                  <dd>{num(row.attempts)}</dd>
                                </div>
                              )}
                              <div className="bs-detail-wide">
                                <dt>Last error</dt>
                                <dd className={row.lastError ? "bs-error-text" : "bs-muted"}>
                                  {row.lastError || "No error recorded"}
                                </dd>
                              </div>
                            </dl>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------- waive dialog ---------- */}
      {waiveRow &&
        createPortal(
          <div className="bs-modal-backdrop" onMouseDown={() => setWaiveRow(null)}>
            <div
              className="bs-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="bs-waive-title"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <h2 id="bs-waive-title" className="bs-modal-title">
                Waive this answer?
              </h2>
              <p className="bs-modal-text">
                Turn <span className="bs-mono">{waiveRow.turnId.slice(0, 8)}</span> for user{" "}
                {waiveRow.userId ?? "–"} will not be charged. This can't be undone.
              </p>
              <label className="bs-modal-label" htmlFor="bs-waive-reason">
                Reason
              </label>
              <textarea
                id="bs-waive-reason"
                ref={reasonRef}
                className="bs-modal-input"
                rows={3}
                placeholder="e.g. test message, goodwill credit"
                value={waiveReason}
                onChange={(e) => setWaiveReason(e.target.value)}
              />
              <div className="bs-modal-actions">
                <button type="button" className="bs-btn bs-btn--ghost" onClick={() => setWaiveRow(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="bs-btn bs-btn--dark"
                  onClick={confirmWaive}
                  disabled={!waiveReason.trim() || busy[waiveRow.turnId] === "waive"}
                >
                  {busy[waiveRow.turnId] === "waive" ? "Waiving…" : "Waive"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default BillingSync;