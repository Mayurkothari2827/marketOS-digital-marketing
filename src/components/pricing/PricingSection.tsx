import React, { useEffect, useState } from 'react';
import {
  Check,
  Sparkles,
  ShieldCheck,
  Zap,
  AlertCircle,
  Loader2,
  ArrowRight,
  Lock,
} from 'lucide-react';
import {
  BillingCycle,
  PlanTier,
  SUBSCRIPTION_CATALOG,
  SubscriptionPlan,
} from '../../types/platform';
import { fetchSubscriptionPlans, startRazorpayCheckout } from '../../services/platform/billingService';
import { useAuth } from '../../contexts/AuthContext';

interface PricingSectionProps {
  onOpenSettings?: () => void;
  onSubscriptionActivated?: () => void;
}

const TIER_META: Record<
  PlanTier,
  {
    badge: string;
    tagline: string;
    idealFor: string;
    highlight?: boolean;
  }
> = {
  starter: {
    badge: 'LOCAL ESSENTIALS',
    tagline: 'Essential festival campaigns ready to download & share.',
    idealFor: 'Kirana shops, solo tutors, boutiques & local service providers',
  },
  growth: {
    badge: 'MOST POPULAR · AUTO-PUBLISH',
    tagline: 'Hands-free festival creation + automatic IG & FB publishing.',
    idealFor: 'Cafes, salons, electronics stores, clinics & coaching centers',
    highlight: true,
  },
  pro: {
    badge: 'MULTI-BRANCH & SCALE',
    tagline: 'Unlimited festival & custom campaigns across up to 10 outlets.',
    idealFor: 'Multi-branch retail, jewelry showrooms, franchises & agencies',
  },
};

export const PricingSection: React.FC<PricingSectionProps> = ({
  onOpenSettings,
  onSubscriptionActivated,
}) => {
  const { user, profile, activeSubscription, supabaseReady, signInWithGoogle, refreshAccount } =
    useAuth();

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('quarterly');
  const [plans, setPlans] = useState<SubscriptionPlan[]>(
    SUBSCRIPTION_CATALOG.map((p, idx) => ({ ...p, id: `cat-${idx}`, is_active: true }))
  );
  const [processingCode, setProcessingCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  useEffect(() => {
    fetchSubscriptionPlans().then(setPlans).catch(() => {});
  }, [supabaseReady]);

  const visiblePlans = (['starter', 'growth', 'pro'] as PlanTier[])
    .map((tier) =>
      plans.find((p) => p.tier === tier && p.billing_cycle === billingCycle)
    )
    .filter(Boolean) as SubscriptionPlan[];

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    setFeedback(null);

    if (!supabaseReady) {
      setFeedback({
        type: 'error',
        message:
          'Connect your Supabase URL & Anon Key (and Razorpay secrets) first to process live subscriptions.',
      });
      return;
    }

    if (!user) {
      await signInWithGoogle();
      return;
    }

    setProcessingCode(plan.code);
    await startRazorpayCheckout({
      planCode: plan.code,
      userEmail: user.email || '',
      userName: profile?.full_name || undefined,
      onSuccess: async () => {
        setProcessingCode(null);
        await refreshAccount();
        setFeedback({
          type: 'success',
          message: `${plan.name} (${plan.billing_cycle}) is now active! Your automated festival queue is being prepared.`,
        });
        onSubscriptionActivated?.();
      },
      onError: (msg) => {
        setProcessingCode(null);
        setFeedback({ type: 'error', message: msg });
      },
    });
  };

  return (
    <section className="pricing-section" id="pricing-plans">
      <div className="pricing-header">
        <div>
          <div className="studio-eyebrow">
            <span /> 03 / TRANSPARENT INR PRICING
          </div>
          <h2 className="pricing-title">
            Built for Indian SMBs.<br />
            Priced to <em>pay for itself.</em>
          </h2>
          <p className="pricing-sub">
            One festive sale covers an entire year of MarketOS. Choose monthly flexibility or save
            up to 20% with quarterly & annual billing via Razorpay (UPI, Cards & NetBanking).
          </p>
        </div>

        {/* Billing Cycle Toggle */}
        <div className="billing-toggle" role="tablist" aria-label="Billing cycle">
          {(
            [
              { id: 'monthly', label: 'Monthly', badge: null },
              { id: 'quarterly', label: 'Quarterly', badge: 'Save 10%' },
              { id: 'annual', label: 'Annual', badge: 'Save 20%' },
            ] as const
          ).map((cycle) => {
            const active = billingCycle === cycle.id;
            return (
              <button
                key={cycle.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setBillingCycle(cycle.id)}
                className={`billing-tab ${active ? 'active' : ''}`}
              >
                <span>{cycle.label}</span>
                {cycle.badge && <span className="billing-badge">{cycle.badge}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`mb-6 p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            feedback.type === 'success'
              ? 'bg-[#eef6ee] border-[#344938] text-[#25291f]'
              : 'bg-[#fdf1ed] border-[#db583b] text-[#25291f]'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{feedback.message}</span>
          </div>
          {!supabaseReady && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-1.5 bg-[#2947b3] text-white text-xs font-semibold shrink-0"
            >
              Configure Supabase & Razorpay
            </button>
          )}
        </div>
      )}

      <div className="pricing-grid">
        {visiblePlans.map((plan) => {
          const meta = TIER_META[plan.tier];
          const isCurrentPlan =
            activeSubscription?.status === 'active' &&
            activeSubscription.plan_code === plan.code;
          const monthlyEquivalent =
            plan.billing_cycle === 'annual'
              ? Math.round(plan.amount_inr / 12)
              : plan.billing_cycle === 'quarterly'
              ? Math.round(plan.amount_inr / 3)
              : plan.amount_inr;

          return (
            <div
              key={plan.code}
              className={`pricing-card ${meta.highlight ? 'featured' : ''}`}
            >
              <div>
                <div className="pricing-card-badge">
                  <span>{meta.badge}</span>
                  {isCurrentPlan && (
                    <span className="px-2 py-0.5 bg-[#344938] text-white text-[9px] font-bold">
                      CURRENT PLAN
                    </span>
                  )}
                </div>

                <h3>{plan.name}</h3>
                <p className="pricing-tagline">{meta.tagline}</p>

                <div className="pricing-amount-row">
                  <div className="pricing-amount">
                    <span className="currency">₹</span>
                    <span className="value">{plan.amount_inr.toLocaleString('en-IN')}</span>
                    <span className="period">
                      / {plan.billing_cycle === 'monthly' ? 'mo' : plan.billing_cycle === 'quarterly' ? 'qtr' : 'yr'}
                    </span>
                  </div>
                  {plan.billing_cycle !== 'monthly' && (
                    <div className="pricing-equiv">
                      Effective ₹{monthlyEquivalent.toLocaleString('en-IN')}/month
                    </div>
                  )}
                </div>

                <div className="pricing-ideal">
                  <strong>Ideal for:</strong> {meta.idealFor}
                </div>

                <ul className="pricing-features">
                  {plan.features.map((feat, i) => (
                    <li key={i}>
                      <Check className="w-3.5 h-3.5 text-[#2947b3] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-5 mt-5 border-t border-[#dcd9cd]">
                <button
                  type="button"
                  disabled={Boolean(processingCode) || isCurrentPlan}
                  onClick={() => handleSubscribe(plan)}
                  className={`w-full py-3.5 px-4 text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    isCurrentPlan
                      ? 'bg-[#eeeade] text-[#626455] cursor-default'
                      : meta.highlight
                      ? 'bg-[#2947b3] hover:bg-[#203991] text-[#fffdf6] shadow-[4px_4px_0_#d8dccb]'
                      : 'bg-[#25291f] hover:bg-[#111111] text-[#fffdf6]'
                  } disabled:opacity-60`}
                >
                  {processingCode === plan.code ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Opening Razorpay Checkout...</span>
                    </>
                  ) : isCurrentPlan ? (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Active Subscription</span>
                    </>
                  ) : !user ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Sign in with Google & Subscribe</span>
                    </>
                  ) : (
                    <>
                      <span>Subscribe with Razorpay</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
                <div className="text-[10px] text-[#626455] text-center mt-2 flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[#344938]" />
                  <span>Instant activation · UPI, Cards & NetBanking · Cancel anytime</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Commercial Economics Note */}
      <div className="pricing-economics-strip">
        <div className="flex items-start gap-3">
          <Zap className="w-4 h-4 text-[#db583b] shrink-0 mt-0.5" />
          <p>
            <strong>Why these tiers work for local businesses:</strong> Starter (₹499/mo) keeps
            creative & storage overhead lean for single-shop owners, while Growth (₹1,199/mo) unlocks
            automated Meta Graph publishing across 12 festive campaigns/month—saving ₹10,000+ vs
            freelancer retainers.
          </p>
        </div>
      </div>
    </section>
  );
};
