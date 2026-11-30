import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import './pricing.css';


const PLANS = [
    {
        id: '3m',
        months: 3,
        title: '3 Months',
        tagline: 'A flexible start',
        price: 599,
        payments: 4,
    },
    {
        id: '6m',
        months: 6,
        title: '6 Months',
        tagline: 'Most popular',
        price: 999,
        payments: 2,
        recommended: true,
    },
    {
        id: '12m',
        months: 12,
        title: '12 Months',
        tagline: 'For busy practices',
        price: 1499,
        payments: 1,
        extras: [
            'AI Legal Specialist listing on JuristBot website',
            'Dedicated Relationship Manager for drafting work',
        ],
    },
];

// Included in every plan – shown once, not repeated in every card
const PLAN_FEATURES = [
    'Legal Research',
    'AI Drafting',
    'Citation',
    'Relevant Judgments',
    'All AI legal tools',
    'My Case CRM',
    'Unlimited Files upload & storage',
    'Marketplace & Live Consultation',
    '7 days + 300 trial points',
];

const WALLET_PACKS = [
    { id: 'w599', price: 599, credits: 749 },
    { id: 'w999', price: 999, credits: 1499, popular: true },
    { id: 'w1999', price: 1999, credits: 2999 },
];

const STEPS = ['Choose your plan', 'Create account', 'Start exploring'];

const formatINR = (n) => Number(n).toLocaleString('en-IN');
const perMonth = (p) => Math.round(p.price / p.months);
const billingText = (p) =>
    p.payments > 1
        ? `Billed every ${p.months} months · ${p.payments} payments`
        : `Billed once for ${p.months} months`;

function Pricing() {
    const [selectedPlanId, setSelectedPlanId] = useState('6m');
    const [walletId, setWalletId] = useState(null); // optional – nothing pre-selected

    const plan = PLANS.find((p) => p.id === selectedPlanId);
    const wallet = WALLET_PACKS.find((w) => w.id === walletId);

    const registerUrl = `/register?plan=${plan.id}${wallet ? `&wallet=${wallet.id}` : ''}`;

    return (
        <div className='jb-pricing'>
            <div className='jb-wrap'>
                <ol className='jb-steps' aria-label='Sign-up steps'>
                    {STEPS.map((label, i) => (
                        <React.Fragment key={label}>
                            {i > 0 && <li className='jb-step-sep' aria-hidden='true' />}
                            <li className={`jb-step ${i === 0 ? 'is-active' : ''}`} aria-current={i === 0 ? 'step' : undefined}>
                                <span className='jb-step-num'>{i + 1}</span>
                                {label}
                            </li>
                        </React.Fragment>
                    ))}
                </ol>

                {/* ── Heading + trial banner ─────────────────────────────── */}
                <header className='jb-head'>
                    <h1 className='jb-title'>Choose your plan</h1>
                    <p className='jb-sub'>All features in every plan. Pick how long you want access.</p>
                    <div className='jb-trial'>
                        <span className='jb-trial-icon' aria-hidden='true'>🎁</span>
                        <span>
                            <strong>7 days free + 300 credit points</strong> on every plan. You pay only after the trial.
                        </span>
                    </div>
                </header>

                {/* ── Plan cards ─────────────────────────────────────────── */}
                <div className='jb-plans' role='radiogroup' aria-label='Plan duration'>
                    {PLANS.map((p) => {
                        const selected = p.id === selectedPlanId;
                        return (
                            <label key={p.id} className={`jb-plan ${selected ? 'is-selected' : ''}`}>
                                <input
                                    type='radio'
                                    name='jb-plan'
                                    value={p.id}
                                    className='jb-sr-only'
                                    checked={selected}
                                    onChange={() => setSelectedPlanId(p.id)}
                                />
                                {p.recommended && <span className='jb-plan-badge'>Recommended</span>}

                                <div className='jb-plan-head'>
                                    <div>
                                        <h3 className='jb-plan-name'>{p.title}</h3>
                                        <p className='jb-plan-tag'>{p.tagline}</p>
                                    </div>
                                    <span className={`jb-radio ${selected ? 'on' : ''}`} aria-hidden='true'>
                                        {selected ? '✓' : ''}
                                    </span>
                                </div>

                                <p className='jb-plan-price'>
                                    ₹{formatINR(p.price)}
                                    <span className='jb-plan-gst'> + GST</span>
                                </p>
                                <p className='jb-plan-permonth'>≈ ₹{formatINR(perMonth(p))} / month</p>
                                <p className='jb-plan-billing'>{billingText(p)}</p>

                                <ul className='jb-plan-features'>
                                    {PLAN_FEATURES.map((f) => (
                                        <li key={f}><span className='jb-check' aria-hidden='true'>✓</span>{f}</li>
                                    ))}
                                </ul>

                                {p.extras && (
                                    <div className='jb-plan-extras'>
                                        <span className='jb-plan-extras-label'>Plus</span>
                                        <ul>
                                            {p.extras.map((x) => (
                                                <li key={x}><span className='jb-check' aria-hidden='true'>✓</span>{x}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                <span className='jb-plan-btn' aria-hidden='true'>
                                    {selected ? '✓ Selected' : `Select ${p.months} months`}
                                </span>
                            </label>
                        );
                    })}
                </div>

                <p className='jb-plan-footnote'>
                    Platform fee for software access. Not added to your wallet. Cancel anytime before your next payment.
                </p>

                <hr className='jb-divider' />

                {/* ── Wallet (optional) ──────────────────────────────────── */}
                <section className='jb-wallet'>
                    <div className='jb-wallet-intro'>
                        <p className='jb-eyebrow'>Optional</p>
                        <h2>Add wallet credits</h2>
                        <p>
                            You already get <strong>300 free credits</strong>. Add more now if you expect heavy AI use,
                            or skip and top up later from your account.
                        </p>
                    </div>

                    <div>
                        <div className='jb-wallet-packs' role='group' aria-label='Wallet credit packs'>
                            <button
                                type='button'
                                aria-pressed={!wallet}
                                className={`jb-pack jb-pack-skip ${!wallet ? 'is-selected' : ''}`}
                                onClick={() => setWalletId(null)}
                            >
                                <span className='jb-pack-credits'>No, thanks</span>
                                <span className='jb-pack-price-sm'>Use the 300 free credits first</span>
                            </button>

                            {WALLET_PACKS.map((w) => {
                                const selected = w.id === walletId;
                                const bonus = w.credits - w.price;
                                return (
                                    <button
                                        key={w.id}
                                        type='button'
                                        aria-pressed={selected}
                                        className={`jb-pack ${selected ? 'is-selected' : ''}`}
                                        onClick={() => setWalletId(selected ? null : w.id)}
                                    >
                                        {w.popular && <span className='jb-pack-tag'>Popular</span>}
                                        <span className='jb-pack-credits'>
                                            {formatINR(w.credits)} <small>credits</small>
                                        </span>
                                        {bonus > 0 && <span className='jb-pack-bonus'>+{formatINR(bonus)} bonus</span>}
                                        <span className='jb-pack-price-sm'>Pay ₹{formatINR(w.price)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ── Summary ────────────────────────────────────────────── */}
                <div className='jb-summary'>
                    <div className='jb-summary-body'>
                        <p className='jb-summary-label'>Your choice</p>
                        <p className='jb-summary-plan'>
                            {plan.title} plan · ₹{formatINR(plan.price)} + GST
                        </p>
                        <ul className='jb-summary-lines'>
                            <li>Free for 7 days, then {billingText(plan).toLowerCase()}</li>
                            <li>
                                {wallet
                                    ? `Wallet: ${formatINR(wallet.credits)} credits for ₹${formatINR(wallet.price)}`
                                    : 'No wallet top-up · 300 free credits included'}
                            </li>
                        </ul>
                    </div>
                    <Link to={registerUrl} className='jb-cta'>
                        Start free trial <span aria-hidden='true'>→</span>
                    </Link>
                </div>
                <p className='jb-fineprint'>Plan and wallet are separate · Prices exclude 18% GST</p>
            </div>
        </div>
    );
}

export default Pricing;