import React, { useState, useCallback, useMemo, useEffect } from 'react';
import './res.css';
import tick from '../Assets/ticicon.svg';
import Wallet from './wallet';
import { Link, useNavigate } from 'react-router-dom';
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuth } from "../AuthContext";
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import axiosInstance from '../config/apiconfig';
import logoImage from "../Assets/logo-chat.png";


const planCatalog = {
  standard: {
    price: 599,
    // plan_id: 'plan_TzEkpXm075p9sR', // dev
    plan_id: 'plan_TzbnMEvTySePEP', // prod
    credits: 300,
    duration: '3 months',
    months: 3,
    features: [
    'Legal Research',
    'AI Drafting',
    'Citation',
    'Relevant Judgments',
    'All AI legal tools',
    'My Case CRM',
    'Unlimited Files upload & storage', 
    'Marketplace access & Live Consultation',
    '7 days + 300 trial points',
    ]
  },
  premium: {
    price: 999,
    // plan_id: 'plan_TzF4tQOcrDM86K', // dev
    plan_id: 'plan_TzbpeKNCbm21at', // prod
    credits: 300,
    duration: '6 months',
    months: 6,
    features: [
      'Legal Research',
    'AI Drafting',
    'Citation',
    'Relevant Judgments',
    'All AI legal tools',
    'My Case CRM',
    'Unlimited Files upload & storage',
    'Marketplace access & Live Consultation',
    '7 days + 300 trial points',
    ]
  },
  pro: {
    price: 1499,
    // plan_id: 'plan_U0lZp45R5wiVnH', // dev
    plan_id: 'plan_U0jL4Zk3ib6D9L', // prod
    credits: 300,
    duration: '12 months',
    months: 12,
    features: [
      'Legal Research',
      'AI Drafting',
      'Citation',
      'Relevant Judgments',
      'All AI legal tools',
      'My Case CRM',
      'Unlimited Files upload & storage',
      'Marketplace access & Live Consultation',
      '7 days + 300 trial points',
      'AI Legal Specialist Listing in Jurisbot website',
      'Relationship Manager to takecare the Drafting work using AI Credit'
    ]
  },
};

function PlansSection({ activedata }) {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { id: userid, username, email, mobile_no: userphone_number } = useMemo(() => user || {}, [user]);
  const [paymentProcessing, setPaymentProcessing] = useState({
    standard: false,
    premium: false,
    pro: false,
  });
  const currentPlanName = activedata?.plan?.sub_Details?.plan_Name;
  const currentSubId = activedata?.user_active?.sub_id;
  // A plan counts as "active" while its subscription is running,
  // OR it was cancelled but the paid / trial access has not ended yet.
  const subDetails = activedata?.plan?.sub_Details;
  const subStatus = String(subDetails?.status || '').toLowerCase();
  const accessEnd = subDetails?.sub_end
    ? new Date(String(subDetails.sub_end).replace(' ', 'T'))
    : null;
  const accessStillValid = !!accessEnd && !Number.isNaN(accessEnd.getTime()) && accessEnd > new Date();
  const isRunning = ['active', 'authenticated', 'pending'].includes(subStatus);
  const isCancelledButValid = subStatus === 'cancelled' && accessStillValid;
  const hasRunningSub = !!currentSubId && (isRunning || isCancelledButValid);
  const accessEndLabel = accessEnd && !Number.isNaN(accessEnd.getTime())
    ? accessEnd.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const activeplan = user?.activeplan;
  const trial = user?.trial;

  const paymentVerification = useCallback(
    async (signatureResponse) => {
      try {
        const response = await axiosInstance.post(`/payment/verify-subscription`, {
          userid,
          ...signatureResponse,
        });
        if (response.data.status === "success") {
          void navigate("/payment-success");
          const { token } = response.data;
          localStorage.setItem("authToken", token);
          login(token);
          toast.success("Subscription purchased successfully!");
          setTimeout(() => {
            void navigate("/chat");
            window.location.reload();
          }, 2000);
        } else {
          toast.error(response.data.error || "Subscription verification failed");
        }
      } catch (err) {
        toast.error(err.response?.data?.error || "Error in subscription verification");
      }
    },
    [userid, navigate, login]
  );

  // ---- Payment handler for standard/premium/pro plans ----
  const handlePayment = async (planKey) => {
    const selectedPlan = planCatalog[planKey];

    if (!selectedPlan) {
      toast.error("Invalid plan selection");
      return;
    }
    const isSubscription = selectedPlan.plan_id.startsWith("plan_");

    try {
      setPaymentProcessing((prev) => ({ ...prev, [planKey]: true }));

      const apiUrl = isSubscription
        ? `/payment/create-subscription`
        : `/payment/create-order`;

      const { data: subResponse } = await axiosInstance.post(apiUrl, {
        plan: selectedPlan.plan_id,
        purchaser: { userid },
        months: selectedPlan.months,
        planName: planKey,
        duration: selectedPlan.duration,
        trial,
      });

      if (subResponse.success) {
        const entity = isSubscription ? "subscription_id" : "order_id";
        const options = {
          key: process.env.REACT_APP_RAZORPAY_KEY_ID,
          currency: "INR",
          name: "JuristBot AI",
          description: `Platform fee · ${selectedPlan.duration} software access`,
          image: logoImage,
          [entity]: subResponse.subscription.id,
          handler: function (afterPayResponse) {
            void paymentVerification({
              ...afterPayResponse,
              plan_id: subResponse.subscription.plan_id,
              months: selectedPlan.months,
              planName: planKey,
              isSubscription,
              activeplan,
            });
            setPaymentProcessing((prev) => ({ ...prev, [planKey]: false }));
          },
          prefill: {
            name: username,
            email: (email || "").trim(),
            contact: userphone_number,
          },
          theme: { color: "#ffc82f" },
          modal: {
            escape: false,
            ondismiss: () =>
              setPaymentProcessing((prev) => ({ ...prev, [planKey]: false })),
          },
        };

        const razorpayObject = new window.Razorpay(options);
        razorpayObject.open();
        razorpayObject.on("payment.failed", function (response) {
          alert(response.error.description);
          setPaymentProcessing((prev) => ({ ...prev, [planKey]: false }));
        });
      } else {
        toast.error("Error while processing payment");
        setPaymentProcessing((prev) => ({ ...prev, [planKey]: false }));
      }
    } catch (error) {
      console.error("Payment Error:", error);
      toast.error("Failed to initiate payment. Please try again.");
      setPaymentProcessing((prev) => ({ ...prev, [planKey]: false }));
    }
  };

  const plans = [
    { key: 'standard', label: 'Standard', popular: false },
    { key: 'premium', label: 'Premium', popular: true },
    { key: 'pro', label: 'Pro', popular: false },
  ];

  return (
    <div className="lg-plans-grid">
      {plans.map(({ key, label, popular }) => {
        const plan = planCatalog[key];
        // Only the plan the user bought is marked active; other plans stay buyable
        const isCurrent = hasRunningSub && currentPlanName === key;

        return (
          <div key={key} className={`lg-plan-card ${popular ? 'is-popular' : ''}`}>
            {popular && <div className="lg-popular-tag">Popular</div>}
            {isCurrent && (
              <div className="lg-stamp">Active<br />Plan</div>
            )}

            <h3 className="lg-plan-name">{label} Plan</h3>
            <div className="lg-plan-price">
              ₹{plan.price.toLocaleString('en-IN')}
              <span className="unit"> /{plan.duration} +18% GST</span>
            </div>
            <span className="lg-plan-duration">
              Platform fee for {plan.duration}
            </span>
            <p className="lg-plan-feenote">
              Software services charge · not added to wallet
            </p>

            <ul className="lg-perks">
              {plan.features.map((feature, idx) => (
                <li key={idx}>
                  <img src={tick} alt="" />
                  {feature}
                </li>
              ))}
            </ul>

            <button type="button"
              className="lg-buy-btn"
              disabled={isCurrent || paymentProcessing[key]}
              onClick={() => handlePayment(key)}
            >
              {paymentProcessing[key]
                ? "Processing payment…"
                : isCurrent
                  ? (isCancelledButValid ? `Active until ${accessEndLabel}` : "Your current plan")
                  : `Pay platform fee · ${plan.duration}`}
            </button>
            {isCurrent && isCancelledButValid && (
              <p className="lg-plan-cancel-note">
                Auto-renewal cancelled · access continues until {accessEndLabel}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Formats 4109.9 → "4,109.90"
const formatAmount = (value) =>
  Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// ============================================
// TRANSACTIONS - single page: balance + plans
// ============================================

const Transactions = () => {
  const [planData, setPlanData] = useState(null);
  const { user } = useAuth();
  const user_id = user?.id;
  // User has bought a 3 / 6 / 12 month plan
  const hasPlan =
    Number(user?.activeplan) === 1 ||
    Number(planData?.user_active?.activeplan) === 1;
  const creditsBalance = planData?.plan?.credits?.credits ?? 0;
  const walletBalance = planData?.plan?.walletBalance ?? 0;

  useEffect(() => {
    const fetchActivePlan = async () => {
      try {
        const response = await axiosInstance.get(`/commonprofile/active-plan/${user_id}`);
        if (response.data.status === "active") {
          setPlanData(response.data);
        } else {
          setPlanData(null);
        }
      } catch (error) {
        console.error("❌ Axios Error:", error);
        toast.error("Failed to fetch subscription info.");
      }
    };

    if (user_id) fetchActivePlan();
  }, [user_id]);

  return (
    <div className="lg-page">
      <ToastContainer />
      <div className="lg-back">
        <Link to="/chat">
          <FontAwesomeIcon icon={faArrowLeft} />
        </Link>
      </div>

      <div className="lg-container ">

        {/* ---- Balances: credits + wallet side by side ---- */}
        <div className="lg-stats">
          <div className="lg-stat">
            <span className="lg-stat-label">Credits Balance</span>
            <div className="lg-stat-value">{formatAmount(creditsBalance)}</div>
          </div>
          <div className="lg-stat-sep" aria-hidden="true" />
          <div className="lg-stat">
            <span className="lg-stat-label">Wallet Credits Balance</span>
            <div className="lg-stat-value">₹{formatAmount(walletBalance)}</div>
          </div>
        </div>

        {/* Step 1: platform fee - 3 / 6 / 12 month software access */}
        <div className="lg-divider"><span>Step 1 · Platform Fee</span></div>
        <div className="lg-fee-info">
          <span className="lg-fee-info-icon" aria-hidden="true">i</span>
          <div>
            <strong>What is the platform fee?</strong>
            <p>
              This is the software services charge to use JuristBot. It gives you access to
              all features for 3, 6 or 12 months. The platform fee is <b>not</b> added to
              your wallet. AI usage is paid from wallet credits in Step 2.
            </p>
          </div>
        </div>
        <PlansSection activedata={planData} />

        {/* Step 2: wallet recharge unlocks only after a plan is active */}
        <div className="lg-divider"><span>Step 2 · Wallet Credits for AI Usage</span></div>
        <Wallet planData={planData} hasPlan={hasPlan} />
      </div>
    </div>
  );
};

export default Transactions;