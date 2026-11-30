import { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';

export function MarketplaceAdminSettlementDashboard() {
  const [marketplaceSettlementQueue, setMarketplaceSettlementQueue] = useState([]);
  const [marketplaceSettlementMessage, setMarketplaceSettlementMessage] = useState('');
  const [marketplaceSettlementLoading, setMarketplaceSettlementLoading] = useState(true);
  const marketplaceLoadSettlements = () => {
    setMarketplaceSettlementLoading(true);
    Marketplace_Api(`/marketplace/admin/settlements`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceSettlementQueue(Array.isArray(result) ? result : []))
      .catch((error) => setMarketplaceSettlementMessage(error.message || 'Unable to load settlements.'))
      .finally(() => setMarketplaceSettlementLoading(false));
  };
  useEffect(() => { marketplaceLoadSettlements(); }, []);
  const marketplaceSettle = async (item, action) => {
    const label = action === 'release' ? 'release payment' : action === 'approve_refund' ? 'approve the refund' : 'reject the refund';
    if (!window.confirm(`Confirm ${label} for ${item.title || item.requirement?.title || 'this draft'}?`)) return;
    try {
      const response = await Marketplace_Api(`/marketplace/admin/settlements/${item.requirement_id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` }, body: JSON.stringify({ action, confirmed: true }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Settlement failed.');
      setMarketplaceSettlementMessage(result.message);
      marketplaceLoadSettlements();
    } catch (error) { setMarketplaceSettlementMessage(error.message); }
  };
  return <div className="marketplace_admin_settlement_page"><header><h1>Marketplace Settlement</h1><p>Review completed drafts and manually release payments or process refunds.</p><button type="button" onClick={marketplaceLoadSettlements}>Refresh</button></header>{marketplaceSettlementMessage && <div className="marketplace_publish_confirmation" role="status">{marketplaceSettlementMessage}</div>}{marketplaceSettlementLoading ? <p>Loading settlement queue...</p> : marketplaceSettlementQueue.length ? <div className="marketplace_admin_settlement_list">{marketplaceSettlementQueue.map((item) => { const title = item.title || item.requirement?.title || 'Legal Draft'; const refundPending = Boolean(item.refund_request_id || item.refund_request); return <article key={item.id}><div><small>{item.requirement_status || item.requirement?.status || 'Awaiting settlement'}</small><h2>{title}</h2><p>Gross: ₹{Number(item.gross_amount || 0).toFixed(2)} · Advocate: ₹{Number(item.gross_amount || 0) * (refundPending ? 0.6 : 0.8).toFixed(2)} · {refundPending ? 'Refund requested' : 'Client accepted'}</p></div><div>{refundPending ? <><button type="button" onClick={() => marketplaceSettle(item, 'approve_refund')}>Approve Refund</button><button type="button" onClick={() => marketplaceSettle(item, 'reject_refund')}>Reject Refund</button></> : <button type="button" onClick={() => marketplaceSettle(item, 'release')}>Release Payment</button>}</div></article>; })}</div> : <div className="marketplace_workspace_empty"><strong>No drafts awaiting settlement</strong><p>Completed drafts and refund requests will appear here.</p></div>}</div>;
}
export default MarketplaceAdminSettlementDashboard;

