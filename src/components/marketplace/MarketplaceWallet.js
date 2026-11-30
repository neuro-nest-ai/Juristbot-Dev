import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';

function MarketplaceWallet({ onBack }) {
  const [marketplaceWallet, setMarketplaceWallet] = useState({ credit_balance: 0, withdrawn_total: 0, withdrawals: [] });
  const [marketplaceWalletError, setMarketplaceWalletError] = useState('');
  const [marketplaceWithdrawalPending, setMarketplaceWithdrawalPending] = useState(false);
  const [marketplaceWithdrawalConfirming, setMarketplaceWithdrawalConfirming] = useState(false);
  const [marketplaceWithdrawalError, setMarketplaceWithdrawalError] = useState('');
  const loadMarketplaceWallet = () => {
    Marketplace_Api(`/marketplace/wallet`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(async (response) => {
        const result = await Marketplace_ReadResponse(response);
        if (!response.ok) throw new Error(result.message || 'Unable to load wallet history.');
        setMarketplaceWallet(result);
      })
      .catch((error) => setMarketplaceWalletError(error.message));
  };
  useEffect(() => {
    loadMarketplaceWallet();
  }, []);
  const withdrawMarketplaceWallet = async () => {
    setMarketplaceWithdrawalPending(true);
    setMarketplaceWithdrawalError('');
    try {
      const response = await Marketplace_Api(`/marketplace/wallet/withdraw`, { method: 'POST', headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to withdraw wallet balance.');
      setMarketplaceWithdrawalConfirming(false);
      loadMarketplaceWallet();
    } catch (error) {
      setMarketplaceWithdrawalError(error.message);
    } finally {
      setMarketplaceWithdrawalPending(false);
    }
  };
  const marketplaceFormatMoney = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const marketplaceFormatDate = (value) => {
    const date = new Date(value);
    return { date: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
  };
  return <div className="marketplace_wallet_page">
    <button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to My Posts</button>
    <h1>Wallet</h1>
    <p className="marketplace_wallet_subtitle">Your wallet credit and the withdrawals you've made.</p>
     {marketplaceWalletError && <div className="marketplace_upload_error" role="alert">{marketplaceWalletError}</div>}
     {marketplaceWithdrawalError && <div className="marketplace_upload_error" role="alert">{marketplaceWithdrawalError}</div>}
     <div className="marketplace_wallet_summary"><article><span>Credit balance</span><strong>{marketplaceFormatMoney(marketplaceWallet.credit_balance)}</strong><small>Available marketplace credit</small><button type="button" disabled={marketplaceWithdrawalPending || Number(marketplaceWallet.credit_balance) <= 0} onClick={() => setMarketplaceWithdrawalConfirming(true)}>{marketplaceWithdrawalPending ? 'Processing...' : 'Withdraw full balance'}</button></article><article><span>Withdrawn amount</span><strong>{marketplaceFormatMoney(marketplaceWallet.withdrawn_total)}</strong><small>Total across completed withdrawals</small></article></div>
     {marketplaceWithdrawalConfirming && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_wallet_withdrawal_confirm" role="dialog" aria-modal="true" aria-labelledby="marketplace_wallet_withdrawal_title"><h2 id="marketplace_wallet_withdrawal_title">Withdraw full balance?</h2><p>₹{Number(marketplaceWallet.credit_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} will be transferred to your configured advocate account.</p><div><button type="button" onClick={() => setMarketplaceWithdrawalConfirming(false)} disabled={marketplaceWithdrawalPending}>Cancel</button><button type="button" onClick={withdrawMarketplaceWallet} disabled={marketplaceWithdrawalPending}>{marketplaceWithdrawalPending ? 'Processing...' : 'Confirm withdrawal'}</button></div></div></div>}
     <h2>Withdrawal history</h2>
    <div className="marketplace_wallet_table"><div className="marketplace_wallet_table_head"><span>REFERENCE</span><span>AMOUNT</span><span>DATE</span><span>STATUS</span></div>{marketplaceWallet.withdrawals.length ? marketplaceWallet.withdrawals.map((withdrawal) => { const formattedDate = marketplaceFormatDate(withdrawal.date); return <div className="marketplace_wallet_row" key={withdrawal.reference}><div><b>{withdrawal.reference}</b><small>{withdrawal.method}</small></div><strong>{marketplaceFormatMoney(withdrawal.amount)}</strong><div><b>{formattedDate.date}</b><small>{formattedDate.time}</small></div><span className={`marketplace_wallet_status marketplace_wallet_status_${withdrawal.status.toLowerCase()}`}>{withdrawal.status}</span></div>; }) : <div className="marketplace_wallet_empty">No withdrawal history is available yet.</div>}</div>
  </div>;
}

export default MarketplaceWallet;
