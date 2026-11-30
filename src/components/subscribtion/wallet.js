import React, { useState, useCallback, useMemo } from 'react';
import './res.css';
import axios from 'axios';
import { useAuth } from "../AuthContext";
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import config from '../config/config';
import { useNavigate } from "react-router-dom";
import logoImage from "../Assets/logo-chat.png";

const walletPacks = [
  { id: 'pack_599', price: 600, credits: 749 },
  { id: 'pack_999', price: 1000, credits: 1499 },
  { id: 'pack_1999', price: 2000, credits: 2999 },
];

function Wallet({ hasPlan }) {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { id: userid, username, email, mobile_no: userphone_number } = useMemo(() => user || {}, [user]);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState(walletPacks[1].id);
  const isactiveplan = !!hasPlan;
  const selectedPack = walletPacks.find((p) => p.id === selectedPackId) || null;
  const togglePack = (packId) => {
    setSelectedPackId((prev) => (prev === packId ? null : packId));
  };

  const handleRecharge = () => {
    if (!isactiveplan) {
      toast.info("Please buy a 3, 6 or 12 month plan first to enable wallet recharge.");
      return;
    }
    if (!selectedPack) {
      toast.error("Please choose a credit pack");
      return;
    }
    void handlePayment(selectedPack);
  };

  const paymentVerification = useCallback(async (signatureResponse) => {
    try {
      const response = await axios.post(`${config.apiBaseUrl}/payment/verify-subscription`, { userid, ...signatureResponse });
      if (response.data.status === 'success') {
        void navigate("/payment-success");
        const { token } = response.data;
        localStorage.setItem('authToken', token);
        login(token);
        toast.success('Wallet recharged successfully!');
        setTimeout(() => {
          void navigate("/chat");
          window.location.reload();
        }, 2000);
      } else {
        toast.error(response.data.error || 'Payment verification failed');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error in payment verification');
    }
  }, [userid, navigate, login]);

  const handlePayment = async (pack) => {
    try {
      setPaymentProcessing(true);

      const { data: subResponse } = await axios.post(`${config.apiBaseUrl}/payment/create-order-wallet`, {
        purchaser: { userid },
        planName: "wallet",
        amount: pack.price.toString(),
        credits: pack.credits,
        packId: pack.id,
      });

      if (subResponse.success) {
        const options = {
          key: process.env.REACT_APP_RAZORPAY_KEY_ID,
          currency: "INR",
          name: "JuristBot AI",
          description: `Wallet Recharge · ${pack.credits.toLocaleString('en-IN')} credits`,
          image: logoImage,
          order_id: subResponse.subscription.id,
          handler: function (afterPayResponse) {
            void paymentVerification({
              ...afterPayResponse,
              months: 12,
              isSubscription: false,
              planName: "wallet",
              credits: pack.credits,
              packId: pack.id,
            });
            setPaymentProcessing(false);
          },
          prefill: {
            name: username,
            email: (email || "").trim(),
            contact: userphone_number,
          },
          theme: {
            color: "#ffc82f",
          },
          modal: { escape: false, ondismiss: () => setPaymentProcessing(false) }
        };

        const razorpayObject = new window.Razorpay(options);
        razorpayObject.open();
        razorpayObject.on('payment.failed', function (response) {
          alert(response.error.description);
          setPaymentProcessing(false);
        });
      } else {
        toast.error("Error while processing payment");
        setPaymentProcessing(false);
      }
    } catch (error) {
      console.error("Payment Error:", error);
      toast.error("Failed to initiate payment. Please try again.");
      setPaymentProcessing(false);
    }
  };

  return (
    <div className={`lg-wallet ${isactiveplan ? '' : 'is-locked'}`}>
      {/* ---- Pack picker ---- */}
      <div className="lg-wallet-body">
        {!isactiveplan && (
          <div className="lg-wallet-lock">
            <span className="lg-wallet-lock-icon">🔒</span>
            <div>
              <strong>Wallet is locked</strong>
              <p>Buy a 3, 6 or 12 month plan above first. Then you can add credits here.</p>
            </div>
          </div>
        )}

        <div className="lg-wallet-step">
          <h3>Add Wallet Credits</h3>
          <p>Pick a pack. Bonus credits are added free.</p>
        </div>

        <div className="lg-pack-grid">
          {walletPacks.map((pack) => {
            const isSelected = pack.id === selectedPackId;
            const bonus = pack.credits - pack.price;
            const isBest = pack.id === 'pack_1999';
            return (
              <button
                type="button"
                key={pack.id}
                className={`lg-pack ${isSelected ? 'is-selected' : ''}`}
                onClick={() => togglePack(pack.id)}
                aria-pressed={isSelected}
                disabled={!isactiveplan || paymentProcessing}
              >
                {isBest && <span className="lg-pack-tag">Best value</span>}
                <span className={`lg-pack-check ${isSelected ? 'on' : ''}`} aria-hidden="true">
                  {isSelected ? '✓' : ''}
                </span>

                <span className="lg-pack-credits">
                  {pack.credits.toLocaleString('en-IN')}
                  <small> credits</small>
                </span>
                {bonus > 0 && (
                  <span className="lg-pack-bonus">+{bonus.toLocaleString('en-IN')} bonus</span>
                )}
                <span className="lg-pack-price">Pay ₹{pack.price.toLocaleString('en-IN')}</span>
              </button>
            );
          })}
        </div>

        {/* ---- Summary + pay ---- */}
        <div className="lg-wallet-foot">
          <p className="lg-wallet-summary">
            {selectedPack ? (
              <>
                You pay <strong>₹{selectedPack.price.toLocaleString('en-IN')}</strong> and get{' '}
                <strong>{selectedPack.credits.toLocaleString('en-IN')} credits</strong>
              </>
            ) : (
              'Select a pack to continue'
            )}
          </p>
          <button
            type="button"
            className="lg-wallet-pay"
            onClick={handleRecharge}
            disabled={!isactiveplan || paymentProcessing || !selectedPack}
          >
            {paymentProcessing
              ? 'Opening payment…'
              : selectedPack
                ? `Recharge ₹${selectedPack.price.toLocaleString('en-IN')}`
                : 'Recharge'}
          </button>
        </div>
        <p className="lg-wallet-note">Wallet credits are separate from your subscription and are used for paid AI tools.</p>
      </div>
    </div>
  );
}

export default Wallet;