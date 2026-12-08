import { getSupabaseClient } from '../supabase/client';
import {
  SUBSCRIPTION_CATALOG,
  SubscriptionPlan,
  SubscriptionRecord,
  PaymentTransaction,
} from '../../types/platform';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void;
      on: (event: string, handler: (resp: any) => void) => void;
    };
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return SUBSCRIPTION_CATALOG.map((p, i) => ({
      ...p,
      id: `catalog-${i}`,
      is_active: true,
    }));
  }

  const { data, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('is_active', true)
    .order('amount_paise', { ascending: true });

  if (error || !data || data.length === 0) {
    return SUBSCRIPTION_CATALOG.map((p, i) => ({
      ...p,
      id: `catalog-${i}`,
      is_active: true,
    }));
  }

  return data as SubscriptionPlan[];
}

export async function fetchUserBillingHistory(userId: string): Promise<{
  subscriptions: SubscriptionRecord[];
  transactions: PaymentTransaction[];
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { subscriptions: [], transactions: [] };

  const [{ data: subs }, { data: txns }] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('*, subscription_plans(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('payment_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  return {
    subscriptions: (subs || []) as SubscriptionRecord[],
    transactions: (txns || []) as PaymentTransaction[],
  };
}

export async function startRazorpayCheckout(params: {
  planCode: string;
  userEmail: string;
  userName?: string;
  onSuccess: (subscription: SubscriptionRecord) => void;
  onError: (message: string) => void;
}) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    params.onError('Supabase is not configured. Configure Supabase URL & Anon Key in Settings first.');
    return;
  }

  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    params.onError('Failed to load Razorpay Checkout SDK. Check your internet connection.');
    return;
  }

  // 1. Create authoritative Razorpay order via Edge Function
  const { data: orderData, error: orderErr } = await supabase.functions.invoke('razorpay-create-order', {
    body: { planCode: params.planCode },
  });

  if (orderErr || !orderData?.orderId) {
    const errMsg =
      (orderData as any)?.error ||
      orderErr?.message ||
      'Unable to create Razorpay payment order. Check Supabase Edge Function secrets.';
    params.onError(errMsg);
    return;
  }

  const rzpKey = orderData.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID;
  if (!rzpKey) {
    params.onError('Missing Razorpay Key ID.');
    return;
  }

  // 2. Open official Razorpay Checkout
  const rzp = new window.Razorpay({
    key: rzpKey,
    amount: orderData.amount,
    currency: orderData.currency || 'INR',
    name: 'MarketOS',
    description: `${orderData.plan?.name || 'Subscription'} (${orderData.plan?.billing_cycle || ''})`,
    order_id: orderData.orderId,
    prefill: {
      email: params.userEmail,
      name: params.userName || '',
    },
    theme: {
      color: '#2947b3',
    },
    handler: async (response: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }) => {
      const { data: verifyData, error: verifyErr } = await supabase.functions.invoke(
        'razorpay-verify-payment',
        {
          body: {
            action: 'verify',
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          },
        }
      );

      if (verifyErr || !verifyData?.verified) {
        params.onError(
          (verifyData as any)?.error || verifyErr?.message || 'Payment signature verification failed.'
        );
        return;
      }

      params.onSuccess(verifyData.subscription as SubscriptionRecord);
    },
    modal: {
      ondismiss: async () => {
        await supabase.functions.invoke('razorpay-verify-payment', {
          body: {
            action: 'record_abandoned',
            razorpay_order_id: orderData.orderId,
            failure_reason: 'Checkout dismissed before completing payment',
          },
        });
      },
    },
  });

  rzp.on('payment.failed', async (response: any) => {
    const reason =
      response?.error?.description || response?.error?.reason || 'Payment declined by bank/gateway';
    await supabase.functions.invoke('razorpay-verify-payment', {
      body: {
        action: 'record_failure',
        razorpay_order_id: orderData.orderId,
        razorpay_payment_id: response?.error?.metadata?.payment_id,
        failure_reason: reason,
      },
    });
    params.onError(`Payment failed: ${reason}`);
  });

  rzp.open();
}

export async function cancelUserSubscription(subscriptionId: string, immediate = false) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.functions.invoke('razorpay-cancel-subscription', {
    body: { subscriptionId, immediate },
  });

  if (error || (data as any)?.error) {
    throw new Error((data as any)?.error || error?.message || 'Failed to cancel subscription');
  }
  return data.subscription as SubscriptionRecord;
}
