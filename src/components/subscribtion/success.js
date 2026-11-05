import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './res.css';
import fort from'../Assets/Animation.gif'

const PaymentSuccess = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const marketplacePayment = location.state?.marketplace;

  if (marketplacePayment) {
    const payment = location.state;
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
          <button className="marketplace-payment-success-receipt" type="button" onClick={() => window.print()}>⇩ &nbsp; Download Payment Receipt</button>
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
