import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { LuCircleAlert, LuCircleCheck, LuLoaderCircle, LuUndo2, LuMessageSquareWarning, LuBadgeCheck, LuRefreshCw } from "react-icons/lu";
import { API, api, setStaffId, formatIST, errorText, isConflict, toOptions, labelOf, CATEGORY_OPTIONS } from "./playbookApi";
import PlaybookDetail from "./playbookDetail";
import { Modal, StatusPill } from "./playbookUi";
import "./playbook.css";
import "./playbookApprove.css";

/* ------------------------------------------------------------------
   Approver actions — POST /playbooks/{type}/versions/{n}/<action>  { note }
   withdraw is confirmed from the Network tab; approve / request-changes (?)
   ------------------------------------------------------------------ */
const vPath = (type, n) => `/playbooks/${encodeURIComponent(type)}/versions/${n}`;
const REVIEW_API = {
  withdraw: (type, n) => `${vPath(type, n)}/withdraw`,              // POST { note }  (confirmed)
  approve: (type, n) => `${vPath(type, n)}/approve`,                // POST { note }  (?)
  requestChanges: (type, n) => `${vPath(type, n)}/request-changes`, // POST { note }  (?)
};

// statuses that mean "sent for approval, not decided yet"
const WAITING = ["in_review", "submitted", "pending_approval", "awaiting_approval", "review", "pending_review"];
const isWaiting = (s) => WAITING.includes(String(s || "").toLowerCase());

const DIALOGS = {
  withdraw: {
    title: "Withdraw from approval",
    text: "It goes back to draft so you can edit it.",
    label: "Note",
    optional: true,
    button: "Withdraw",
    btnClass: "pb-btn--primary",
    done: "Withdrawn — it's a draft again.",
  },
  requestChanges: {
    title: "Request changes",
    text: "The author is e-mailed and the version goes back to draft.",
    label: "What needs to change",
    optional: false,
    button: "Send back",
    btnClass: "pb-btn--danger",
    done: "Sent back to the author.",
  },
  approve: {
    title: "Approve",
    text: "Users will get this version from their next draft. The previous live version is kept as superseded.",
    label: "Note",
    optional: true,
    button: "Approve — make live",
    btnClass: "pa-btn--approve",
    done: "Approved — this version is live.",
  },
};

const PlaybookApprove = () => {
  const location = useLocation();
  setStaffId(location.state?.id ?? null);

  const [params, setParams] = useSearchParams();
  const openType = params.get("type");
  const openVersion = params.get("v");

  const [rows, setRows] = useState([]); // [{ meta, number, status, sentBy, since }]
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reference, setReference] = useState(null);

  // approver dialog
  const [dialog, setDialog] = useState(null); // { kind, ctx }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const noteRef = useRef(null);

  /* ---------- waiting list ---------- */
  const loadList = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError("");
    try {
      const res = await api("get", API.list);
      const all = Array.isArray(res) ? res : res?.playbooks ?? [];
      const waiting = all.filter((p) => !p.retired && isWaiting(p.latest?.status));
      // each waiting version tells who sent it and when
      const detailed = await Promise.all(
        waiting.map(async (p) => {
          const number = p.latest?.number ?? p.latest_version;
          let v = null;
          try {
            const r = await api("get", API.version(p.document_type, number));
            v = r?.version ?? r;
          } catch (e) {
            v = null;
          }
          return {
            meta: p,
            number,
            status: v?.status ?? p.latest?.status,
            sentBy: v?.submitted_by?.name ?? p.latest?.created_by?.name ?? "–",
            since: v?.submitted_at ?? p.latest?.updated_at ?? p.updated_at,
            sentNote: [...(v?.events || [])].reverse().find((e) => e.event === "submitted")?.note || "",
          };
        })
      );
      detailed.sort((a, b) => new Date(a.since || 0) - new Date(b.since || 0)); // oldest first
      setRows(detailed);
    } catch (err) {
      setLoadError(errorText(err, "Could not load playbooks waiting for approval."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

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

  /* ---------- approver dialog ---------- */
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

  const openDialog = (kind, ctx) => {
    setNote("");
    setDialogError("");
    setDialog({ kind, ctx });
  };

  const runDialog = async () => {
    if (!dialog) return;
    const cfg = DIALOGS[dialog.kind];
    const text = note.trim();
    if (!cfg.optional && !text) {
      setDialogError("Tell the author what needs to change.");
      return;
    }
    const { type, version, applyVersion, reload } = dialog.ctx;
    setBusy(true);
    setDialogError("");
    try {
      const res = await api("post", REVIEW_API[dialog.kind](type, version.number), { data: { note: text || null } });
      toast.success(cfg.done);
      setDialog(null);
      const v = res?.version ?? res;
      if (v?.spec && v?.number) applyVersion(v);
      reload(); // refresh the version list (status pills, live version)
      loadList({ quiet: true });
    } catch (err) {
      setDialogError(
        isConflict(err) ? "This version changed while you were reading it. Close, reload and try again." : errorText(err, "That did not work.")
      );
    } finally {
      setBusy(false);
    }
  };

  const renderActions = (ctx) => {
    if (!isWaiting(ctx.version?.status)) return null;
    return (
      <>
        <button type="button" className="pb-btn pb-btn--ghost" onClick={() => openDialog("withdraw", ctx)}>
          <LuUndo2 /> Withdraw
        </button>
        <button type="button" className="pb-btn pb-btn--danger-ghost" onClick={() => openDialog("requestChanges", ctx)}>
          <LuMessageSquareWarning /> Request changes
        </button>
        <button type="button" className="pb-btn pa-btn--approve" onClick={() => openDialog("approve", ctx)}>
          <LuBadgeCheck /> Approve — make live
        </button>
      </>
    );
  };

  const cfg = dialog ? DIALOGS[dialog.kind] : null;
  const dialogNode = dialog && (
    <Modal
      title={dialog.kind === "approve" ? `Approve v${dialog.ctx.version.number}` : cfg.title}
      busy={busy}
      onClose={() => setDialog(null)}
      footer={
        <>
          <button type="button" className="pb-btn pb-btn--ghost" onClick={() => setDialog(null)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={`pb-btn ${cfg.btnClass}`} onClick={runDialog} disabled={busy}>
            {busy && <LuLoaderCircle className="pb-spin" />} {cfg.button}
          </button>
        </>
      }
    >
      <p className="pb-modal-text">{cfg.text}</p>
      <label className="pb-field">
        <span>
          {cfg.label} {cfg.optional && <em>(optional)</em>}
        </span>
        <textarea
          ref={noteRef}
          className="pb-input"
          rows={3}
          value={note}
          disabled={busy}
          onChange={(e) => setNote(e.target.value)}
          placeholder={cfg.optional ? "" : "e.g. Add s.482 only if the custody period qualifies; fix the prayer paragraph."}
        />
      </label>
      {dialogError && <p className="pb-form-error">{dialogError}</p>}
    </Modal>
  );

  /* ---------- review view ---------- */
  if (openType) {
    const meta = rows.find((r) => r.meta.document_type === openType)?.meta;
    return (
      <div className="pb pa">
        <ToastContainer position="top-right" />
        <PlaybookDetail
          key={openType}
          type={openType}
          initialVersion={openVersion ? Number(openVersion) : null}
          listMeta={meta}
          reference={reference}
          categoryOptions={categoryOptions}
          readOnly
          renderActions={renderActions}
          backLabel="Playbooks to approve"
          onBack={() => {
            setParams({});
            loadList({ quiet: true });
          }}
          onVersionChange={(n) => setParams({ type: openType, v: String(n) }, { replace: true })}
        />
        {dialogNode}
      </div>
    );
  }

  /* ---------- waiting list ---------- */
  return (
    <div className="pb pa">
      <ToastContainer position="top-right" />

      <header className="pb-row pb-head">
        <div>
          <h1 className="inboxhead">
            Playbooks to approve {!loading && rows.length > 0 && <span className="pa-count">{rows.length}</span>}
          </h1>
        </div>
        <button type="button" className="pb-btn pb-btn--ghost" onClick={() => loadList()} disabled={loading}>
          <LuRefreshCw className={loading ? "pb-spin" : ""} /> Refresh
        </button>
      </header>

      <p className="pb-row pb-tip pa-tip">
        You are the senior lawyer: open a playbook, read it, then <b>Approve</b> (it goes live for users) or <b>Request changes</b>.
      </p>

      <section className="pb-row pb-panel">
        <div className="pb-table-wrap">
          <table className="pb-table pb-table--list">
            <thead>
              <tr>
                <th>Playbook</th>
                <th>Version</th>
                <th>Sent by</th>
                <th>Waiting since</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={`sk${i}`} className="pb-skel-row">
                    <td colSpan={4}>
                      <span className="pb-skel" />
                    </td>
                  </tr>
                ))}

              {!loading && loadError && (
                <tr className="pb-skel-row">
                  <td colSpan={4}>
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

              {!loading && !loadError && rows.length === 0 && (
                <tr className="pb-skel-row">
                  <td colSpan={4}>
                    <div className="pb-empty pa-empty">
                      <LuCircleCheck />
                      <p>Nothing is waiting for approval.</p>
                    </div>
                  </td>
                </tr>
              )}

              {!loading &&
                !loadError &&
                rows.map((r) => {
                  const open = () => setParams({ type: r.meta.document_type, v: String(r.number) });
                  return (
                    <tr
                      key={r.meta.document_type}
                      className="pb-click-row"
                      tabIndex={0}
                      onClick={open}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          open();
                        }
                      }}
                    >
                      <td className="pb-cell-name" data-label="Playbook">
                        <strong>{r.meta.short_title || r.meta.title}</strong>
                        <code className="pa-type">{r.meta.document_type}</code>
                        <span className="pa-cat">{labelOf(categoryOptions, r.meta.category)}</span>
                      </td>
                      <td data-label="Version" className="pb-nowrap">
                        <span className="pb-ver">v{r.number}</span>
                        <StatusPill status={r.status} />
                        {r.meta.live_version && <span className="pa-live">Live now: v{r.meta.live_version}</span>}
                      </td>
                      <td data-label="Sent by">
                        {r.sentBy}
                        {r.sentNote && <span className="pa-note">“{r.sentNote}”</span>}
                      </td>
                      <td data-label="Waiting since" className="pb-date">
                        {formatIST(r.since)}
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

export default PlaybookApprove;