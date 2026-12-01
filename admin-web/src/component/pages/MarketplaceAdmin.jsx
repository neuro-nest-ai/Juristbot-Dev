import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import axiosInstance, { baseURL } from "../config/config";
import "../style/marketplace-admin.css";

const API = baseURL || "http://localhost:3002";

const money = (value) => `Rs ${Number(value || 0).toLocaleString("en-IN")}`;
const statusLabel = (value) => String(value || "pending").replaceAll("_", " ");

const request = async (path) => {
  const response = await axiosInstance.get(path, { baseURL: API });
  return Array.isArray(response.data) ? response.data : response.data?.value || response.data?.data || response.data || [];
};

function SummaryCard({ label, value, hint, tone }) {
  return <article className={`marketplace-admin-summary-card ${tone}`}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>;
}

function DataTable({ title, columns, rows, empty }) {
  const columnClass = `marketplace-admin-columns-${columns.length}`;
  return <section className="marketplace-admin-panel"><div className="marketplace-admin-panel-heading"><h2>{title}</h2><span>{rows.length} records</span></div>{rows.length ? <div className="marketplace-admin-table"><div className={`marketplace-admin-table-row marketplace-admin-table-head ${columnClass}`}>{columns.map((column) => <span key={column.key}>{column.label}</span>)}</div>{rows.map((row, index) => <div className={`marketplace-admin-table-row ${columnClass}`} key={row.id || row.reference || index}>{columns.map((column) => <span key={column.key} className={column.className ? column.className(row) : ""}>{column.render ? column.render(row) : row[column.key] || "-"}</span>)}</div>)}</div> : <div className="marketplace-admin-empty">{empty}</div>}</section>;
}

function ViewTabs({ activeView, onChange }) {
  return <aside className="marketplace-admin-subnav" aria-label="Marketplace admin sections">
    <p>Marketplace</p>
    {[['overview', 'Overview'], ['review', 'Advocate review'], ['posts', 'Draft posts'], ['workers', 'Workers'], ['transactions', 'Transactions']].map(([key, label]) => <button key={key} type="button" className={activeView === key ? "active" : ""} onClick={() => onChange(key)}>{label}</button>)}
  </aside>;
}

function MarketplaceAdminReview({ records, query, onSettle }) {
  const visible = records.filter((record) => `${record.advocate_name || record.worker_name || ""} ${record.title || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <DataTable title="Advocate review" columns={[{ key: "advocate_name", label: "Advocate", render: (row) => row.advocate_name || row.worker_name || "Awaiting advocate" }, { key: "title", label: "Practice / draft", render: (row) => row.title || "Marketplace draft" }, { key: "gross_amount", label: "Payout", render: (row) => money(row.gross_amount || row.amount) }, { key: "status", label: "Status", render: (row) => row.refund_request_id || row.refund_request ? "Refund requested" : row.settlement_ready ? "Ready for settlement" : "Payment held" }, { key: "action", label: "Action", render: (row) => <button type="button" className="marketplace-admin-action" onClick={() => onSettle(row)}>{row.refund_request_id || row.refund_request ? "Review refund" : "Pay advocate"}</button> }]} rows={visible} empty="No advocate review records found." />;
}

function MarketplaceAdminDraftPosts({ records, query }) {
  const visible = records.filter((record) => `${record.title || ""} ${record.requester_name || ""} ${record.user_id || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <DataTable title="Draft posts" columns={[{ key: "id", label: "ID", render: (row) => row.id ? `DR-${row.id}` : "-" }, { key: "title", label: "Request title", render: (row) => row.title || row.legal_service || "Marketplace draft" }, { key: "requester_name", label: "Requester", render: (row) => row.requester_name || `User #${row.user_id || "-"}` }, { key: "status", label: "Status", render: (row) => statusLabel(row.status) }]} rows={visible} empty="No draft posts found." />;
}

function MarketplaceAdminWorkers({ records, query }) {
  const visible = records.filter((record) => `${record.advocate_name || record.worker_name || ""} ${record.title || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <DataTable title="Workers" columns={[{ key: "worker_name", label: "Worker", render: (row) => row.worker_name || row.advocate_name || "Awaiting worker" }, { key: "title", label: "Draft", render: (row) => row.title || "Marketplace draft" }, { key: "payout_amount", label: "Payout", render: (row) => money(row.payout_amount || row.gross_amount || row.amount) }, { key: "status", label: "Status", render: (row) => statusLabel(row.status || (row.settlement_ready ? "ready" : "in progress")) }]} rows={visible} empty="No marketplace workers found." />;
}

function MarketplaceAdminTransactions({ transactions, query }) {
  const visible = transactions.filter((transaction) => `${transaction.legal_service || transaction.title || ""} ${transaction.requester_name || ""} ${transaction.advocate_name || ""} ${transaction.payment_id || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <DataTable title="Transactions" columns={[{ key: "date", label: "Date", render: (row) => row.date || row.created_at ? new Date(row.date || row.created_at).toLocaleDateString("en-IN") : "-" }, { key: "legal_service", label: "Legal service", render: (row) => row.legal_service || row.title || "Marketplace draft" }, { key: "amount", label: "Amount", render: (row) => money(row.amount || row.payment_amount || row.gross_amount) }, { key: "status", label: "Status", render: (row) => statusLabel(row.status) }]} rows={visible} empty="No marketplace transactions found." />;
}

function SettlementPopup({ settlement, loading, message, onClose, onConfirm }) {
  if (!settlement) return null;
  const refund = Boolean(settlement.refund_request_id || settlement.refund_request);
  return <div className="marketplace-admin-modal-backdrop" role="presentation" onClick={onClose}><section className="marketplace-admin-modal" role="dialog" aria-modal="true" aria-labelledby="settlement-title" onClick={(event) => event.stopPropagation()}><button type="button" className="marketplace-admin-modal-close" onClick={onClose} aria-label="Close payment popup">x</button><p className="marketplace-admin-eyebrow">Marketplace settlement</p><h2 id="settlement-title">{refund ? "Review refund" : "Pay advocate"}</h2><p>{settlement.title || settlement.legal_service || "Marketplace draft"}</p><dl><div><dt>Advocate</dt><dd>{settlement.advocate_name || settlement.worker_name || "Assigned advocate"}</dd></div><div><dt>Amount</dt><dd>{money(settlement.gross_amount || settlement.amount || settlement.payment_amount)}</dd></div><div><dt>Status</dt><dd>{statusLabel(settlement.status || "payment held")}</dd></div></dl>{message && <div className="marketplace-admin-message" role="alert">{message}</div>}<div className="marketplace-admin-modal-actions"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="marketplace-admin-primary-action" disabled={loading} onClick={() => onConfirm(refund ? "approve_refund" : "release")}>{loading ? "Processing..." : refund ? "Approve refund" : "Release payment"}</button></div></section></div>;
}

export default function MarketplaceAdmin() {
  const location = useLocation();
  const [records, setRecords] = useState([]);
  const [users, setUsers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [query, setQuery] = useState("");
  const requestedView = new URLSearchParams(window.location.search).get("view");
  const [activeView, setActiveView] = useState(["overview", "review", "posts", "workers", "transactions"].includes(requestedView) ? requestedView : "overview");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [selectedSettlement, setSelectedSettlement] = useState(null);
  const [settling, setSettling] = useState(false);
  const [settlementMessage, setSettlementMessage] = useState("");

  useEffect(() => {
    const nextView = new URLSearchParams(location.search).get("view");
    setActiveView(["overview", "review", "posts", "workers", "transactions"].includes(nextView) ? nextView : "overview");
  }, [location.search]);

  const load = async () => {
    setLoading(true);
    setMessage("");
    try {
      const [settlements, marketplaceUsers, marketplaceWorkers, marketplaceRequirements, marketplaceTransactions] = await Promise.all([
        request("/marketplace/admin/settlements"),
        request("/marketplace/admin/users").catch(() => []),
        request("/marketplace/admin/workers"),
        request("/marketplace/admin/requirements"),
        request("/marketplace/admin/transactions"),
      ]);
      setRecords(Array.isArray(settlements) && settlements.length ? settlements : [...(Array.isArray(marketplaceWorkers) ? marketplaceWorkers : []), ...(Array.isArray(marketplaceRequirements) ? marketplaceRequirements : [])]);
      setUsers(Array.isArray(marketplaceUsers) ? marketplaceUsers : []);
      setTransactions(Array.isArray(marketplaceTransactions) ? marketplaceTransactions : []);
    } catch (error) {
      setMessage(error.response?.data?.message || "Marketplace data could not be loaded.");
      setRecords([]);
      setUsers([]);
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  };

  const settle = async (action) => {
    if (!selectedSettlement?.requirement_id && !selectedSettlement?.id) return;
    setSettling(true);
    setSettlementMessage("");
    try {
      const id = selectedSettlement.requirement_id || selectedSettlement.id;
      const response = await axiosInstance.post(`/marketplace/admin/settlements/${id}/action`, { action, confirmed: true }, { baseURL: API });
      setSettlementMessage(response.data?.message || "Settlement completed.");
      await load();
    } catch (error) {
      setSettlementMessage(error.response?.data?.message || "Settlement could not be completed.");
    } finally {
      setSettling(false);
    }
  };

  useEffect(() => { load(); }, []);

  const visibleUsers = useMemo(() => users.filter((user) => `${user.name || user.full_name || ""} ${user.email || ""} ${user.role || ""}`.toLowerCase().includes(query.trim().toLowerCase())), [users, query]);
  const visibleTransactions = useMemo(() => transactions.filter((transaction) => `${transaction.legal_service || transaction.title || ""} ${transaction.requester_name || ""} ${transaction.advocate_name || ""}`.toLowerCase().includes(query.trim().toLowerCase())), [transactions, query]);
  const completed = records.filter((record) => ["completed", "settled", "settlement_completed"].includes(String(record.status).toLowerCase())).length;
  const pending = records.length - completed;
  const totalValue = records.reduce((sum, record) => sum + Number(record.gross_amount || record.amount || record.payment_amount || 0), 0);

  return <div className="marketplace-admin-page">
    <header className="marketplace-admin-header"><div><p className="marketplace-admin-eyebrow">Legal Marketplace / Admin</p><h1>Marketplace overview</h1><p>Review users, drafts, transactions, and settlement readiness from one screen.</p></div><div className="marketplace-admin-header-actions"><label><span>Search</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search marketplace data" /></label><button type="button" onClick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button></div></header>
    <main className="marketplace-admin-workspace">
        {message && <div className="marketplace-admin-message" role="alert">{message}</div>}
        {activeView === "overview" && <><section className="marketplace-admin-summary"><SummaryCard label="Marketplace records" value={records.length} hint="Current settlement records" tone="gold" /><SummaryCard label="Completed work" value={completed} hint="Ready or already settled" tone="green" /><SummaryCard label="Pending action" value={pending} hint="Needs workflow attention" tone="blue" /><SummaryCard label="Gross value" value={money(totalValue)} hint="Across current records" tone="orange" /></section><div className="marketplace-admin-grid"><DataTable title="Marketplace users" columns={[{ key: "name", label: "Name", render: (row) => row.name || row.full_name || "Unnamed user" }, { key: "email", label: "Email" }, { key: "role", label: "Role" }, { key: "status", label: "Status", className: (row) => `marketplace-admin-status ${String(row.status || "active").toLowerCase()}` }]} rows={visibleUsers} empty="No marketplace users found." /><DataTable title="Recent transactions" columns={[{ key: "legal_service", label: "Service", render: (row) => row.legal_service || row.title || "Marketplace draft" }, { key: "requester_name", label: "Requester" }, { key: "amount", label: "Amount", render: (row) => money(row.amount || row.payment_amount || row.gross_amount) }, { key: "status", label: "Status", render: (row) => statusLabel(row.status) }]} rows={visibleTransactions} empty="No marketplace transactions found." /></div><DataTable title="Settlement review" columns={[{ key: "title", label: "Draft", render: (row) => row.title || row.legal_service || `Requirement #${row.id}` }, { key: "advocate_name", label: "Advocate", render: (row) => row.advocate_name || row.worker_name || "Awaiting advocate" }, { key: "gross_amount", label: "Value", render: (row) => money(row.gross_amount || row.amount) }, { key: "status", label: "Status", render: (row) => statusLabel(row.status || (row.settlement_ready ? "ready_for_settlement" : "payment_held")) }]} rows={records} empty="No settlement records found." /></>}
        {activeView === "review" && <MarketplaceAdminReview records={records} query={query} onSettle={setSelectedSettlement} />}
        {activeView === "posts" && <MarketplaceAdminDraftPosts records={records} query={query} />}
        {activeView === "workers" && <MarketplaceAdminWorkers records={records} query={query} />}
        {activeView === "transactions" && <MarketplaceAdminTransactions transactions={transactions} query={query} />}
    </main>
    <SettlementPopup settlement={selectedSettlement} loading={settling} message={settlementMessage} onClose={() => { setSelectedSettlement(null); setSettlementMessage(""); }} onConfirm={settle} />
  </div>;
}
