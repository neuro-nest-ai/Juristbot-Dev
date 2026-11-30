import React, { useState, useEffect, useRef } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import axiosInstance from "../config/config";
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Pagination from '@mui/material/Pagination';
import RichBlock from './RichBlock';
import { extractRichBlocks } from './parseBlocks';
import './adminChat.css';

/* Date range picker — same library the Dashboard uses */
import { DateRange } from "react-date-range";
import { format } from "date-fns";
import { enUS } from 'date-fns/locale';
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";

/* ═══════════════════════════════════════════════════════════════════════
   Message parsing — a read-only copy of the chat parser.
   Kept local on purpose so the admin view never imports Scenario.js.
   ═══════════════════════════════════════════════════════════════════════ */

const WRITING_BLOCK_RE = /:::(writing|placeholders)\{([^}]*)\}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*:::/g;
const SECTION_BLOCK_RE = /:{3,}\s*section\{([^}]*)\}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*:{3,}/g;

const extractAttr = (attrString, attrName) => {
  const match = attrString.match(new RegExp(`${attrName}="([^"]+)"`));
  return match ? match[1] : null;
};

const parseSectionBody = (body = "") => {
  const fields = {};
  let key = null;

  body.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*\*\*\s*(.+?)\s*:?\s*\*\*\s*:?\s*(.*)$/);
    if (m) {
      key = m[1].trim().toLowerCase();
      fields[key] = m[2].trim();
    } else if (key && line.trim()) {
      fields[key] += "\n" + line.trim();
    }
  });

  return {
    name: fields["section name"] || fields["name"] || fields["title"] || "",
    description: fields["description"] || "",
    punishment: fields["punishment"] || "",
    classification: fields["classification"] || "",
  };
};


const parseStoredAnswer = (raw) => {
  if (!raw || typeof raw !== "string") {
    return { cleaned: raw || "", sections: {}, blocks: {}, documents: {} };
  }

  const sections = {};
  const documents = {};
  let src = raw;

  // 1. Law-section cards
  let secCount = 0;
  SECTION_BLOCK_RE.lastIndex = 0;
  src = src.replace(SECTION_BLOCK_RE, (full, attrs, body) => {
    const id = `sec-${secCount++}`;
    sections[id] = {
      id,
      act: extractAttr(attrs, "act") || "",
      number: extractAttr(attrs, "number") || "",
      ...parseSectionBody(body),
    };
    return `\n\n[[SECTION_CARD:${id}]]\n\n`;
  });

  // 2. Diagrams / mind maps / kanban / checklists
  const { text: withBlocks, blocks } = extractRichBlocks(src);
  src = withBlocks;

  // 3. Drafted documents (placeholder schemas mean nothing to a reader)
  WRITING_BLOCK_RE.lastIndex = 0;
  const cleaned = src.replace(WRITING_BLOCK_RE, (full, type, attrs, body) => {
    if (type === "placeholders") return "";
    const id = extractAttr(attrs, "id");
    if (!id) return full;
    documents[id] = { id, content: body.trim() };
    return `\n\n[[DOC_CARD:${id}]]\n\n`;
  });

  return { cleaned, sections, blocks, documents };
};

/* ═══════════════════════════════════════════════════════════════════════
   Helpers
   ═══════════════════════════════════════════════════════════════════════ */

const formatDate = (iso) => {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

/* ── Uploaded-file links ─────────────────────────────────────────────────
   Stored prompts can contain S3 object keys like:
     clients/7/2026-09-03/sess_rk436lc8/<uuid>-<original-name>.<ext>
   The public file URL is simply S3_BASE_URL + key.
   If your bucket is PRIVATE, replace the href with a presigned-URL call to
   your backend.
   ──────────────────────────────────────────────────────────────────────── */
const S3_BASE_URL = 'https://jurist-bot.s3.ap-south-1.amazonaws.com/';

const FILE_PATH_RE   = /(clients\/[^\s•]+\.[a-z0-9]{2,5})/i;
const UUID_PREFIX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i;

/* Full path -> nice file name (drop the folders + the uuid prefix) */
const prettyFileName = (path) => {
  const base = path.split('/').pop() || path;
  return base.replace(UUID_PREFIX_RE, '');
};

/* Pick an icon by extension */
const fileIcon = (name = '') => {
  const ext = name.split('.').pop().toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return '🖼️';
  if (ext === 'pdf') return '📕';
  if (['doc', 'docx'].includes(ext)) return '📘';
  return '📄';
};

/* Renders the user's prompt. If it contains uploaded file paths,
   each one becomes a clickable "View" chip. Otherwise renders as plain text. */
const UserPrompt = ({ text = '' }) => {
  if (!FILE_PATH_RE.test(text)) {
    return <span style={{ whiteSpace: 'pre-wrap' }}>{text}</span>;
  }

  const lines = text.split(/\r?\n/);
  return (
    <div className="admin-prompt">
      {lines.map((line, i) => {
        const stripped = line.replace(/^\s*[•\-*]\s*/, '').trim(); // remove bullet
        const match = stripped.match(FILE_PATH_RE);

        if (match) {
          const path = match[1];
          const name = prettyFileName(path);
          return (
            <a
              key={i}
              href={S3_BASE_URL + encodeURI(path)}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-file-chip"
              title={name}
            >
              <span>{fileIcon(name)}</span>
              <span className="admin-file-name">{name}</span>
              <span className="admin-file-view">View ↗</span>
            </a>
          );
        }

        if (!line.trim()) return null;
        return <div key={i} className="admin-prompt-line">{line}</div>;
      })}
    </div>
  );
};

/* Footnote links are in-page anchors: scroll to them rather than letting the
   browser navigate, which would jump the whole admin page. */
const scrollToAnchor = (href) => {
  if (!href) return;
  const id = decodeURIComponent(href.slice(1));
  const el = document.getElementById(id) || document.getElementsByName(id)[0];
  if (!el) return;

  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("fn-flash");
  window.setTimeout(() => el.classList.remove("fn-flash"), 1200);
};

const mdComponents = {
  h1: ({ children }) => <h5 style={{ fontWeight: 700, marginTop: 8 }}>{children}</h5>,
  h2: ({ children }) => <h6 style={{ fontWeight: 700, marginTop: 6 }}>{children}</h6>,
  h3: ({ children }) => <strong style={{ display: 'block', marginTop: 4 }}>{children}</strong>,
  p:  ({ children }) => <p style={{ margin: '4px 0' }}>{children}</p>,
  ul: ({ children }) => <ul style={{ paddingLeft: 18, margin: '4px 0' }}>{children}</ul>,
  ol: ({ children }) => <ol style={{ paddingLeft: 18, margin: '4px 0' }}>{children}</ol>,
  li: ({ children }) => <li style={{ marginBottom: 2 }}>{children}</li>,
  hr: () => <hr style={{ border: 'none', borderTop: '1px dashed var(--line-strong)', margin: '4px 0' }} />,
  strong: ({ children }) => <strong style={{ fontWeight: 600 }}>{children}</strong>,
  a: ({ node, ...props }) => {
    const href = props.href || '';
    if (href.startsWith('#')) {
      return (
        <a
          {...props}
          onClick={(e) => { e.preventDefault(); scrollToAnchor(href); }}
        >
          {props.children}
        </a>
      );
    }
    return <a href={href} target="_blank" rel="noopener noreferrer">{props.children}</a>;
  },
  table: ({ node, ...props }) => (
    <div className="table-responsive">
      <table className="table table-bordered" {...props} />
    </div>
  ),
};

/* ═══════════════════════════════════════════════════════════════════════
   Law-section accordion (read-only)
   ═══════════════════════════════════════════════════════════════════════ */
const SectionAccordion = ({ items }) => {
  const [openId, setOpenId] = useState(items[0]?.id ?? null);
  if (!items.length) return null;

  return (
    <div className="admin-sec">
      {items.map((s) => {
        const isOpen = openId === s.id;
        const hasPunishment =
          s.punishment && s.punishment.trim().toLowerCase() !== 'not applicable';

        return (
          <div key={s.id} className={`admin-sec-item${isOpen ? ' open' : ''}`}>
            <button
              type="button"
              className="admin-sec-head"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : s.id)}
            >
              {s.act && <span className="admin-sec-badge">{s.act}</span>}
              {s.number && <span className="admin-sec-num">§ {s.number}</span>}
              <span className="admin-sec-title">{s.name || 'Untitled section'}</span>
              <span className="admin-sec-caret" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
            </button>

            {isOpen && (
              <div className="admin-sec-body">
                {s.description && (
                  <>
                    <div className="admin-sec-label">DESCRIPTION</div>
                    <p className="admin-sec-text">{s.description}</p>
                  </>
                )}
                {hasPunishment && (
                  <>
                    <div className="admin-sec-label">PUNISHMENT</div>
                    <p className="admin-sec-text">{s.punishment}</p>
                  </>
                )}
                {s.classification && (
                  <>
                    <div className="admin-sec-label">CLASSIFICATION</div>
                    <span className="admin-sec-chip">{s.classification}</span>
                  </>
                )}
                {!s.description && !hasPunishment && !s.classification && (
                  <p className="admin-sec-text">No details available.</p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════════
   One assistant answer
   ═══════════════════════════════════════════════════════════════════════ */
const BotAnswer = ({ text, msgIndex = 0 }) => {
  if (typeof text !== 'string' || !text.trim()) {
    return <span className="text-muted">No answer.</span>;
  }

  const { cleaned, sections, blocks, documents } = parseStoredAnswer(text);
  const rawParts = cleaned.split(
    /(\[\[(?:DOC_CARD|SECTION_CARD|RICH_BLOCK):[^\]]+\]\])/g
  );

  const parts = [];
  rawParts.forEach((part) => {
    const secMatch = part.match(/^\[\[SECTION_CARD:([^\]]+)\]\]$/);
    if (secMatch) {
      const last = parts[parts.length - 1];
      if (last?.type === 'sections') last.ids.push(secMatch[1]);
      else parts.push({ type: 'sections', ids: [secMatch[1]] });
      return;
    }

    const blockMatch = part.match(/^\[\[RICH_BLOCK:([^\]]+)\]\]$/);
    if (blockMatch) {
      parts.push({ type: 'block', id: blockMatch[1] });
      return;
    }

    const docMatch = part.match(/^\[\[DOC_CARD:([^\]]+)\]\]$/);
    if (docMatch) {
      parts.push({ type: 'doc', id: docMatch[1] });
      return;
    }

    if (!part || !part.trim()) return;
    parts.push({ type: 'text', value: part });
  });

  return (
    <div className="admin-chat">
      {parts.map((p, i) => {
        if (p.type === 'sections') {
          const items = p.ids.map((id) => sections[id]).filter(Boolean);
          if (!items.length) return null;
          return <SectionAccordion key={`sec-${i}`} items={items} />;
        }

        if (p.type === 'block') {
          return <RichBlock key={`blk-${i}`} block={blocks[p.id]} />;
        }

        /* There is no side panel here, so a drafted document is shown inline —
           reviewing a conversation means seeing what was actually produced. */
        if (p.type === 'doc') {
          const doc = documents[p.id];
          if (!doc?.content) return null;
          return (
            <div key={`doc-${i}`} className="admin-doc">
              <div className="admin-doc-label">DRAFTED DOCUMENT</div>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                {doc.content}
              </ReactMarkdown>
            </div>
          );
        }

        return (
          <ReactMarkdown
            key={`txt-${i}`}
            remarkPlugins={[remarkGfm]}
            /* Namespaces footnote ids per message so footnote 1 in message 5
               doesn't collide with footnote 1 in message 1. */
            remarkRehypeOptions={{ clobberPrefix: `am${msgIndex}-` }}
            components={mdComponents}
          >
            {p.value}
          </ReactMarkdown>
        );
      })}
    </div>
  );
};

/* ---------- Chat Modal ---------- */
/* `row` is the list row (no messages). `detail` is the full chat loaded on open. */
const ChatModal = ({ row, detail, loading, error, onClose }) => {
  if (!row) return null;
  const messages = detail?.messages || [];

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.45)',
          zIndex: 1040,
        }}
      />

      {/* Modal panel */}
      <div
        style={{
          position: 'fixed',
          top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'min(1480px, 95vw)',
          maxHeight: '85vh',
          background: 'var(--surface)',
          borderRadius: 12,
          boxShadow: '0 8px 40px rgba(0,0,0,0.18)',
          zIndex: 1050,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Modal header */}
        <div
          style={{
            background: '#1a1a2e',
            color: '#fff',
            padding: '14px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>🤖 JuristBot AI</div>
            {row.title && (
              <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>{row.title}</div>
            )}
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: 'none',
              color: '#fff',
              borderRadius: '50%',
              width: 30, height: 30,
              cursor: 'pointer',
              fontSize: 16,
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* Chat messages */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 16px',
            background: 'var(--surface-2)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-primary" role="status" />
            </div>
          ) : error ? (
            <div className="alert alert-danger m-0">{error}</div>
          ) : messages.length > 0 ? messages.map((msg, mIdx) => (
            <React.Fragment key={msg.message_id || mIdx}>
              {/* User bubble */}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <div>
                  <div
                    style={{
                      background: '#0d6efd',
                      color: '#fff',
                      borderRadius: '16px 16px 4px 16px',
                      padding: '10px 14px',
                      maxWidth: 760,
                      fontSize: 13,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    <UserPrompt text={msg.prompt} />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 3, textAlign: 'right' }}>
                    {formatDate(msg.timestamp)}
                  </div>
                </div>
              </div>

              {/* Bot bubble */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', minWidth: 0 }}>
                <div
                  style={{
                    width: 34, height: 34, borderRadius: '50%',
                    background: '#1a1a2e',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 16, flexShrink: 0,
                  }}
                >
                  🤖
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--text)', marginBottom: 3 }}>
                    JuristBot AI
                  </div>
                  <div
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--line)',
                      borderRadius: '4px 16px 16px 16px',
                      padding: '10px 14px',
                      maxWidth: 860,
                      fontSize: 13,
                      lineHeight: 1.6,
                    }}
                  >
                    <BotAnswer text={msg.answer} msgIndex={mIdx} />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 3 }}>
                    {formatDate(msg.timestamp)}
                  </div>
                </div>
              </div>
            </React.Fragment>
          )) : (
            <div className="text-center text-muted py-4">No messages.</div>
          )}
        </div>

        {/* Modal footer */}
        <div
          style={{
            padding: '10px 16px',
            borderTop: '1px solid var(--line)',
            background: 'var(--surface)',
            fontSize: 12,
            color: 'var(--text-3)',
            flexShrink: 0,
          }}
        >
          {detail ? messages.length : (row.message_count ?? 0)} message(s) · {formatDate(row.Date)}
        </div>
      </div>
    </>
  );
};

/* ---------- Main Component ---------- */
const PER_PAGE = 15;

const ChatHistory = () => {
  /* list (server-paginated) */
  const [rows, setRows] = useState([]);
  const [totalDocs, setTotalDocs] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [pagingCounter, setPagingCounter] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  /* search — debounced so we don't hit the API on every key press */
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  /* modal */
  const [selectedRow, setSelectedRow] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  /* ── Date range filter (dropdown style, same as Dashboard) ── */
  const today = new Date();
  const [dateRange, setDateRange] = useState([
    { startDate: today, endDate: today, key: 'selection' }
  ]);
  const [dateFilterActive, setDateFilterActive] = useState(false); // off until user picks
  const [showPicker, setShowPicker] = useState(false);
  const pickerRef = useRef(null);

  const formatForLabel = (dateObj) => format(dateObj, 'dd MMM yy', { locale: enUS });

  // When the user drags/selects a range → turn the filter on
  const handleRangeChange = (ranges) => {
    const { startDate, endDate } = ranges.selection;
    setDateRange([{ startDate, endDate, key: 'selection' }]);
    setDateFilterActive(true);
    setCurrentPage(1);
  };

  // Reset back to "All dates"
  const clearDateFilter = () => {
    setDateFilterActive(false);
    setDateRange([{ startDate: today, endDate: today, key: 'selection' }]);
    setShowPicker(false);
    setCurrentPage(1);
  };

  // Close the dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) {
        setShowPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounce search input (400ms) and go back to page 1
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setCurrentPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Whole-day boundaries in the admin's local time, sent to the server as ISO
  const { startDate, endDate } = dateRange[0];
  const fromIso = dateFilterActive
    ? new Date(new Date(startDate).setHours(0, 0, 0, 0)).toISOString()
    : null;
  const toIso = dateFilterActive
    ? new Date(new Date(endDate).setHours(23, 59, 59, 999)).toISOString()
    : null;

  // Fetch one page from the server
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    axiosInstance
      .get('/adminhistory/commonhistory', {
        params: {
          page: currentPage,
          limit: PER_PAGE,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(fromIso ? { from: fromIso, to: toIso } : {}),
        },
      })
      .then((res) => {
        if (cancelled) return;
        const r = res.data?.result || {};
        setRows(Array.isArray(r.docs) ? r.docs : []);
        setTotalDocs(r.totalDocs || 0);
        setTotalPages(r.totalPages || 0);
        setPagingCounter(r.pagingCounter || 0);
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [currentPage, debouncedSearch, fromIso, toIso]);

  // Open the modal and load that chat's messages
  const openChat = (row) => {
    setSelectedRow(row);
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);

    axiosInstance
      .get(`/adminhistory/commonhistory/${row._id}`)
      .then((res) => setDetail(res.data?.result || null))
      .catch(() => setDetailError('Failed to load this chat.'))
      .finally(() => setDetailLoading(false));
  };

  const closeChat = () => {
    setSelectedRow(null);
    setDetail(null);
    setDetailError('');
  };

  const hasFilters = Boolean(debouncedSearch) || dateFilterActive;

  return (
    <div className="Teams">
      <div className='d-flex justify-content-between align-items-center mb-3'>
        <h1 className="usertitle">Chat History</h1>
        <div className='button-group-ul d-flex align-items-center gap-2'>
          {/* ── From / To date range picker ── */}
          <div
            className="date-range-wrapper"
            ref={pickerRef}
            style={{ position: 'relative' }}
          >
            <button
              type="button"
              className="form-control d-flex justify-content-between align-items-center"
              style={{ minWidth: 210, background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer' }}
              onClick={() => setShowPicker((prev) => !prev)}
            >
              <span>
                {dateFilterActive
                  ? `${formatForLabel(startDate)} – ${formatForLabel(endDate)}`
                  : 'All dates'}
              </span>
              <span style={{ marginLeft: 8 }}>{showPicker ? '▲' : '▼'}</span>
            </button>

            {showPicker && (
              <div
                style={{
                  position: 'absolute',
                  top: '110%',
                  right: 0,
                  zIndex: 1000,
                  boxShadow: 'var(--shadow-pop)',
                  border: '1px solid var(--line)',
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: 'var(--surface)',
                }}
              >
                <DateRange
                  editableDateInputs={true}
                  onChange={handleRangeChange}
                  moveRangeOnFirstSelection={false}
                  ranges={dateRange}
                  maxDate={today}
                  rangeColors={['#ffb81c']}
                />
                <div
                  style={{
                    padding: 8,
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: 8,
                    borderTop: '1px solid var(--line)',
                  }}
                >
                  {dateFilterActive && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={clearDateFilter}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setShowPicker(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          <input
            type='search'
            className='form-control search-bar-ul'
            placeholder='Search mobile no or username'
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="common-overall-container">
        {error && <div className="alert alert-danger">{error}</div>}

        {!error && !loading && totalDocs === 0 && !hasFilters && (
          <div className="text-center text-muted py-4">No history found.</div>
        )}

        {!error && (loading || totalDocs > 0 || hasFilters) && (
          <div className="table-responsive">
            <table className="table table-bordered">
              <thead className="table-th">
                <tr>
                  <th className="text-center" style={{ width: 60 }}>S.no</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>mobile_no</th>
                  <th>Title</th>
                  <th style={{ width: 200 }}>Date</th>
                  <th className="text-center" style={{ width: 80 }}>View</th>
                </tr>
              </thead>
              <tbody className="tbody-responsive">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="text-center py-4">
                      <div className="spinner-border text-primary" role="status" />
                    </td>
                  </tr>
                ) : rows.length > 0 ? rows.map((row, idx) => (
                  <tr key={row._id || idx}>
                    <td className="text-center">{pagingCounter + idx}</td>
                    <td>{row.username || '-'}</td>
                    <td>{row.role || '-'}</td>
                    <td>{row.mobile_no || '-'}</td>
                    <td>{row.title || '-'}</td>
                    <td>{formatDate(row.Date)}</td>
                    <td className="text-center">
                      <button
                        className="chatview-btn"
                        onClick={() => openChat(row)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={7} className="text-center text-muted py-4">
                      No records match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalDocs > 0 && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <div className="text-muted" style={{ fontSize: 13 }}>
            {pagingCounter} to {pagingCounter + rows.length - 1} of {totalDocs} entries
          </div>
          {totalPages > 1 && (
            <Pagination
              count={totalPages}
              page={currentPage}
              onChange={(e, val) => setCurrentPage(val)}
              color="primary"
              siblingCount={1}
              boundaryCount={1}
              disabled={loading}
            />
          )}
        </div>
      )}

      {/* Chat Modal */}
      <ChatModal
        row={selectedRow}
        detail={detail}
        loading={detailLoading}
        error={detailError}
        onClose={closeChat}
      />
    </div>
  );
};

export default ChatHistory;