import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return errorResponse('Authentication required. Please sign in with Google.', 401);
    }

    const { planCode } = await req.json();
    if (!planCode || typeof planCode !== 'string') {
      return errorResponse('planCode is required', 400);
    }

    const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!rzpKeyId || !rzpKeySecret) {
      return errorResponse(
        'Razorpay server credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured in Supabase Edge Function secrets.',
        503
      );
    }

    const supabase = getServiceClient();

    // Ensure profile exists
    await supabase.from('profiles').upsert(
      {
        id: user.id,
        email: user.email || '',
        full_name: user.user_metadata?.full_name || user.user_metadata?.name || '',
        avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || '',
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );

    // Fetch authoritative plan pricing from database
    const { data: plan, error: planErr } = await supabase
      .from('subscription_plans')
      .select('*')
      .eq('code', planCode)
      .eq('is_active', true)
      .single();

    if (planErr || !plan) {
      return errorResponse('Selected subscription plan not found or inactive.', 404);
    }

    // Create Razorpay Order via official REST API
    const receipt = `mos_${user.id.slice(0, 8)}_${Date.now()}`;
    const authToken = btoa(`${rzpKeyId}:${rzpKeySecret}`);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: plan.amount_paise,
        currency: 'INR',
        receipt,
        notes: {
          user_id: user.id,
          user_email: user.email || '',
          plan_code: plan.code,
          tier: plan.tier,
          billing_cycle: plan.billing_cycle,
        },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      return errorResponse(
        rzpData?.error?.description || 'Failed to create Razorpay order',
        502,
        rzpData
      );
    }

    // Create pending subscription & payment transaction records
    const { data: subscription, error: subErr } = await supabase
      .from('subscriptions')
      .insert({
        user_id: user.id,
        plan_id: plan.id,
        plan_code: plan.code,
        tier: plan.tier,
        billing_cycle: plan.billing_cycle,
        status: 'pending',
        razorpay_order_id: rzpData.id,
      })
      .select()
      .single();

    if (subErr || !subscription) {
      return errorResponse('Failed to initialize subscription record', 500, subErr);
    }

    await supabase.from('payment_transactions').insert({
      user_id: user.id,
      subscription_id: subscription.id,
      razorpay_order_id: rzpData.id,
      amount_paise: plan.amount_paise,
      currency: 'INR',
      status: 'created',
      raw_event: rzpData,
    });

    return jsonResponse({
      orderId: rzpData.id,
      amount: plan.amount_paise,
      currency: 'INR',
      keyId: rzpKeyId,
      subscriptionId: subscription.id,
      plan: {
        code: plan.code,
        name: plan.name,
        tier: plan.tier,
        billing_cycle: plan.billing_cycle,
        amount_inr: plan.amount_inr,
      },
    });
  } catch (err) {
    console.error('razorpay-create-order error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Internal server error', 500);
  }
});
