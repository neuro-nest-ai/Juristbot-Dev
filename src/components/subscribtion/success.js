import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './res.css';
import fort from'../Assets/Animation.gif'
import { downloadMarketplaceReceipt } from '../../utils/marketplaceReceipt';


const marketplaceCanDownloadReceipt = () => {
  try {
    const token = sessionStorage.getItem('authToken') || localStorage.getItem('authToken');
    const role = token ? String(JSON.parse(atob(token.split('.')[1])).role || '').toLowerCase() : '';
    return role !== 'advocate';
  } catch (error) {
    return true;
  }
};

const PaymentSuccess = ({ paymentOverride = null, onTryAgain, onChangePaymentMethod, onBackToQuotes }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const paymentQuery = new URLSearchParams(location.search);
   const marketplacePayment = Boolean(paymentOverride) || location.state?.marketplace || paymentQuery.get('marketplace') === '1';

  if (marketplacePayment) {
     const paymentState = paymentOverride || location.state || {};
     const payment = {
       ...paymentState,
       orderId: paymentState.orderId || paymentQuery.get('orderId'),
       requestTitle: paymentState.requestTitle || paymentQuery.get('requestTitle'),
       amount: paymentState.amount || paymentQuery.get('amount'),
       paymentMethod: paymentState.paymentMethod || paymentQuery.get('paymentMethod'),
       reference: paymentState.reference || paymentQuery.get('reference'),
     };
    const paymentFailed = payment.status === 'failed' || paymentQuery.get('status') === 'failed';
    if (paymentFailed) {
      return (
        <div className="marketplace-payment-failed">
          <div className="marketplace-payment-success-breadcrumb"><span>Dashboard</span><b>/</b><span>Legal Marketplace</span><b>/</b><strong>Payment Failed</strong></div>
          <main className="marketplace-payment-failed-content">
            <div className="marketplace-payment-failed-icon" aria-hidden="true">×</div>
            <mark>Payment Failed</mark>
            <h1>Payment Couldn’t Be Completed</h1>
            <p>We were unable to complete your payment. No amount has been charged.</p>
            <section className="marketplace-payment-failed-card">
              <p><span>Transaction Status</span><strong>Failed</strong></p>
              <p><span>Amount</span><strong>₹{Number(payment.amount || 0).toLocaleString('en-IN')}</strong></p>
              <p><span>Payment Method</span><strong>{payment.paymentMethod || 'UPI'}</strong></p>
              <p><span>Reference</span><strong>{payment.reference || payment.orderId || '—'}</strong></p>
            </section>
            <div className="marketplace-payment-failed-actions">
               <button type="button" onClick={() => onTryAgain ? onTryAgain() : navigate('/marketplace?view=quotes&paymentRetry=1')}>Try Again</button>
               <button type="button" onClick={() => onChangePaymentMethod ? onChangePaymentMethod() : navigate('/marketplace?view=quotes&paymentRetry=1')}>Change Payment Method</button>
               <button type="button" onClick={() => onBackToQuotes ? onBackToQuotes() : navigate('/marketplace?view=quotes&resumeBids=1')}>Back to Quotes</button>
            </div>
          </main>
        </div>
      );
    }
    return (
      <div className="marketplace-payment-success">
        <div className="marketplace-payment-success-breadcrumb"><span>Dashboard</span><b>/</b><span>Legal Marketplace</span><b>/</b><strong>Payment Successful</strong><div><button type="button" aria-label="Search">⌕</button><button type="button" aria-label="Notifications">♧</button></div></div>
        <main className="marketplace-payment-success-content">
          <div className="marketplace-payment-success-icon" aria-hidden="true">✓</div>
          <h1>Payment Successful</h1>
          <p>Your legal drafting request has been assigned to {payment.advocate || 'the selected advocate'}.</p>
          <section className="marketplace-payment-success-card">
            <p><span>Order ID</span><strong>{payment.orderId || '—'}</strong></p>
            <p><span>Request</span><strong>{payment.requestTitle || 'Legal drafting request'}</strong></p>
            <p><span>Advocate</span><strong>{payment.advocate || 'Selected advocate'}</strong></p>
            <p><span>Amount Paid</span><strong>₹{Number(payment.amount || 0).toLocaleString('en-IN')}</strong></p>
            <p><span>Payment Method</span><strong>{payment.paymentMethod || 'Razorpay'}</strong></p>
            <p><span>Expected Delivery</span><strong>{payment.expectedDelivery || '3 Business Days'}</strong></p>
            <p><span>Status</span><strong><mark>Order Confirmed</mark></strong></p>
          </section>
          <button className="marketplace-payment-success-back" type="button" onClick={() => navigate('/marketplace')}>Back</button>
           {marketplaceCanDownloadReceipt() && <button className="marketplace-payment-success-receipt" type="button" onClick={() => downloadMarketplaceReceipt(payment)}>⇩ &nbsp; Download Payment Receipt</button>}
        </main>
      </div>
    );
  }

  return (
    <div className="payment-success-container">
      <div className="payment-success-card">
        <div className="checkmark-container">
         <img src={fort} alt='mm' />
        </div>
        <h1 className='sucess-hesd '>Payment Successful</h1>
        <p className='sucees-p'>Your payment has been successfully processed!</p>
      </div>
    </div>
  );
};

export default PaymentSuccess;
