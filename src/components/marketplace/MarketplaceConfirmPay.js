import React from 'react';

function MarketplaceConfirmPay({ quote, requestTitle, onBack, onPayment }) {
  const amount = quote.fee || '₹3,000';
  const advocateName = quote.name || 'Demo Advocate';
  const initials = quote.initials || advocateName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="marketplace_payment_page marketplace_payment_reference">
      <button className="marketplace_payment_back" type="button" onClick={onBack}>← &nbsp; Back to Quotes</button>
      <h1>Confirm &amp; Pay</h1>
      <p>Review the accepted quote and complete payment to assign your request.</p>
      <div className="marketplace_payment_columns">
        <section className="marketplace_payment_card">
          <small>ADVOCATE DETAILS</small>
          <div className="marketplace_advocate_identity">
            <strong>{initials}</strong>
            <div><h2>{advocateName}</h2><mark>◉ &nbsp; Verified Advocate</mark></div>
          </div>
          <p><span>Practice</span><b>Commercial &amp; Corporate Law</b></p>
          <p><span>Experience</span><b>{quote.experience || '12 Years'}</b></p>
          <p><span>Rating</span><b>4.9 ★</b></p>
          <p><span>Delivery</span><b>3 Business Days</b></p>
          <p><span>Revisions</span><b>2 Included</b></p>
        </section>
        <section className="marketplace_payment_card">
          <small>DRAFT DETAILS</small>
          <p><span>Request</span><b>{quote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</b></p>
          <p><span>Deliverables</span><b>DOC + PDF</b></p>
          <p><span>Required By</span><b>{quote.requirement?.required_by || '15 Oct 2026'}</b></p>
          <p><span>Expected first draft</span><b>13 Oct 2026</b></p>
          <p className="marketplace_payment_amount"><span>Quote Amount</span><b>{amount}</b></p>
        </section>
      </div>
      <section className="marketplace_payment_summary">
        <small>ORDER SUMMARY</small>
        <p><span>Advocate fee</span><b>{amount}</b></p>
        <p><span>Payment via</span><b>UPI</b></p>
        <p className="marketplace_payment_total"><span>Total payable</span><strong>{amount}</strong></p>
        <div><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onPayment}>Pay {amount}</button></div>
      </section>
    </div>
  );
}

export default MarketplaceConfirmPay;
