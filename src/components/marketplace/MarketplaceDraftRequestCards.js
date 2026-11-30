import React, { useEffect, useState } from 'react';

export function MarketplaceDraftRequestCards({ requirements, bidId, bidAmount, sharedBidIds = JSON.parse(localStorage.getItem('marketplaceSharedBidIds') || '[]'), sharedBidAmounts = JSON.parse(localStorage.getItem('marketplaceSharedBidAmounts') || '{}'), onStartBid, onAmountChange, onBidEnter, onViewDetails, onConfirmBid = (id) => onBidEnter({ key: 'Enter' }, requirements.find((item) => item.id === id)) }) {
  const [localSharedBidIds, setLocalSharedBidIds] = useState(sharedBidIds);
  const [localSharedBidAmounts, setLocalSharedBidAmounts] = useState(sharedBidAmounts);
  useEffect(() => {
    const refreshSharedBids = () => {
      setLocalSharedBidIds(JSON.parse(localStorage.getItem('marketplaceSharedBidIds') || '[]'));
      setLocalSharedBidAmounts(JSON.parse(localStorage.getItem('marketplaceSharedBidAmounts') || '{}'));
    };
    window.addEventListener('marketplace-bid-shared', refreshSharedBids);
    return () => window.removeEventListener('marketplace-bid-shared', refreshSharedBids);
  }, []);
   return <div className="marketplace_quote_list marketplace_draft_request_list">{requirements.map((requirement) => { const ownerName = requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo User'); const initials = ownerName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(); const bidShared = localSharedBidIds.some((id) => String(id) === String(requirement.id)); const sharedAmount = localSharedBidAmounts[requirement.id] || requirement.bid_amount; return <article className="marketplace_quote_card" key={requirement.id}><div className="marketplace_quote_main"><div className="marketplace_quote_identity"><strong>{initials}</strong><div><h2>{ownerName} <em>✓ Verified User</em></h2><p>Legal Marketplace user · Draft request posted by {ownerName}</p></div></div><p className="marketplace_quote_text">{requirement.description || 'I can prepare a comprehensive legal draft tailored to your requirements.'}</p></div><aside><small>QUOTE</small>{bidShared ? <><span className="marketplace_bid_shared_pill">Bid Shared</span><b className="marketplace_bid_shared_amount">₹{Number(sharedAmount || 0).toLocaleString('en-IN')}</b></> : String(bidId) === String(requirement.id) ? <><label className="marketplace_amount_input"><span aria-hidden="true">₹</span><input autoFocus type="number" min="1" value={bidAmount} onChange={(event) => onAmountChange(event.target.value)} onKeyDown={(event) => onBidEnter(event, requirement)} placeholder="Enter amount" aria-label={`Bid amount for ${requirement.title}`} /></label><button type="button" className="marketplace_quote_accept" onClick={() => onConfirmBid(requirement.id)}>Accept</button></> : <button type="button" className="marketplace_quote_accept" onClick={() => onStartBid(requirement.id)}>Accept</button>}<button type="button" onClick={() => onViewDetails(requirement)}>View Details</button></aside></article>; })}</div>;
}
