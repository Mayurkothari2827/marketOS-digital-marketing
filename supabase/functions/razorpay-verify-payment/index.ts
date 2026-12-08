import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
  getAuthenticatedUser,
  getServiceClient,
  hmacSha256Hex,
  timingSafeEqual,
  triggerAutomationReliably,
} from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return errorResponse('Authentication required.', 401);
    }

    const body = await req.json();
    const {
      action = 'verify',
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      failure_reason,
    } = body;

    const supabase = getServiceClient();

    // Abandoned checkout (user closed Razorpay modal before paying): keep subscription pending, never past_due
    if (action === 'record_abandoned') {
      if (!razorpay_order_id || typeof razorpay_order_id !== 'string') {
        return errorResponse('razorpay_order_id is required', 400);
      }

      await supabase
        .from('payment_transactions')
        .update({
          status: 'failed',
          failure_reason: failure_reason || 'Checkout dismissed by customer before payment',
        })
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id)
        .eq('status', 'created');

      return jsonResponse({ recorded: true, status: 'pending' });
    }

    // Actual payment gateway failure (card/UPI declined, etc.)
    if (action === 'record_failure') {
      if (!razorpay_order_id || typeof razorpay_order_id !== 'string') {
        return errorResponse('razorpay_order_id is required to record failure', 400);
      }

      await supabase
        .from('payment_transactions')
        .update({
          razorpay_payment_id: razorpay_payment_id || null,
          status: 'failed',
          failure_reason: failure_reason || 'Payment failed at gateway',
        })
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id)
        .neq('status', 'captured');

      await supabase.from('automation_logs').insert({
        job_type: 'billing_payment_failed',
        user_id: user.id,
        level: 'warn',
        message: `Payment failed for order ${razorpay_order_id}: ${failure_reason || 'Gateway failure'}`,
      });

      return jsonResponse({ recorded: true });
    }

    if (action !== 'verify') {
      return errorResponse(`Unsupported action: ${action}`, 400);
    }

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return errorResponse('Missing Razorpay payment verification parameters', 400);
    }

    const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
    const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!rzpKeyId || !rzpKeySecret) {
      return errorResponse('Razorpay server secrets are not configured.', 503);
    }

    // 1. Verify HMAC-SHA256 signature from Razorpay Checkout
    const expectedSignature = await hmacSha256Hex(
      rzpKeySecret,
      `${razorpay_order_id}|${razorpay_payment_id}`
    );

    if (!timingSafeEqual(expectedSignature, razorpay_signature)) {
      await supabase
        .from('payment_transactions')
        .update({
          razorpay_payment_id,
          status: 'failed',
          failure_reason: 'HMAC signature mismatch',
        })
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id)
        .neq('status', 'captured');

      return errorResponse('Invalid payment signature. Payment rejected.', 400);
    }

    // 2. Fetch authoritative subscription & transaction created by razorpay-create-order for this user
    const [{ data: sub, error: subErr }, { data: txRow }] = await Promise.all([
      supabase
        .from('subscriptions')
        .select('*, subscription_plans(*)')
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id)
        .single(),
      supabase
        .from('payment_transactions')
        .select('*')
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    if (subErr || !sub || !sub.subscription_plans) {
      return errorResponse('Matching subscription order not found for this user.', 404);
    }

    // Idempotent return if already verified and active for this exact payment
    if (sub.status === 'active' && sub.razorpay_payment_id === razorpay_payment_id) {
      return jsonResponse({
        verified: true,
        idempotent: true,
        subscription: sub,
      });
    }

    const expectedAmountPaise = sub.subscription_plans.amount_paise;
    if (txRow && txRow.amount_paise !== expectedAmountPaise) {
      return errorResponse('Transaction amount mismatch with authoritative plan price.', 400);
    }

    // 3. Fetch payment directly from Razorpay API & verify order_id, payment_id, amount, currency, capture status
    const authToken = btoa(`${rzpKeyId}:${rzpKeySecret}`);
    const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${authToken}` },
    });
    let payData = await payRes.json();

    if (!payRes.ok || payData.id !== razorpay_payment_id) {
      return errorResponse('Unable to verify payment with Razorpay API.', 502, payData);
    }

    if (
      payData.order_id !== razorpay_order_id ||
      Number(payData.amount) !== Number(expectedAmountPaise) ||
      payData.currency !== 'INR'
    ) {
      await supabase
        .from('payment_transactions')
        .update({
          razorpay_payment_id,
          status: 'failed',
          failure_reason: `Payment metadata mismatch (order=${payData.order_id}, amount=${payData.amount}, currency=${payData.currency})`,
          raw_event: payData,
        })
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id);

      return errorResponse('Payment order, amount, or currency mismatch. Payment rejected.', 400);
    }

    // If payment is authorized but not yet captured, capture the exact expected amount first
    if (payData.status === 'authorized') {
      const capRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: expectedAmountPaise,
            currency: 'INR',
          }),
        }
      );
      const capData = await capRes.json();
      if (capRes.ok && capData?.status === 'captured') {
        payData = capData;
      } else {
        await supabase
          .from('payment_transactions')
          .update({
            razorpay_payment_id,
            status: 'failed',
            failure_reason: capData?.error?.description || 'Failed to capture authorized payment',
            raw_event: capData,
          })
          .eq('razorpay_order_id', razorpay_order_id)
          .eq('user_id', user.id);

        return errorResponse('Payment authorized but capture failed.', 402, capData);
      }
    }

    if (payData.status !== 'captured') {
      await supabase
        .from('payment_transactions')
        .update({
          razorpay_payment_id,
          status: 'failed',
          failure_reason: payData?.error_description || `Payment not captured (status=${payData?.status})`,
          raw_event: payData,
        })
        .eq('razorpay_order_id', razorpay_order_id)
        .eq('user_id', user.id);

      return errorResponse('Payment not captured by Razorpay.', 400, payData);
    }

    // 4. Expire all older active subscriptions for this user before activating the new one
    const durationDays = sub.subscription_plans.duration_days || 30;
    const now = new Date();
    const endDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

    await supabase
      .from('subscriptions')
      .update({ status: 'expired', updated_at: now.toISOString() })
      .eq('user_id', user.id)
      .eq('status', 'active')
      .neq('id', sub.id);

    const { data: activatedSub, error: actErr } = await supabase
      .from('subscriptions')
      .update({
        status: 'active',
        razorpay_payment_id,
        current_start: now.toISOString(),
        current_end: endDate.toISOString(),
        cancel_at_period_end: false,
        cancelled_at: null,
        updated_at: now.toISOString(),
      })
      .eq('id', sub.id)
      .select()
      .single();

    if (actErr || !activatedSub) {
      return errorResponse('Failed to activate subscription', 500, actErr);
    }

    await supabase
      .from('payment_transactions')
      .update({
        razorpay_payment_id,
        razorpay_signature,
        status: 'captured',
        method: payData.method || null,
        failure_reason: null,
        raw_event: payData,
      })
      .eq('razorpay_order_id', razorpay_order_id)
      .eq('user_id', user.id);

    await supabase.from('automation_logs').insert({
      job_type: 'subscription_activated',
      user_id: user.id,
      level: 'info',
      message: `Activated ${sub.plan_code} until ${endDate.toISOString()} via Razorpay (${razorpay_payment_id})`,
    });

    // 5. Trigger automated festival campaign generation reliably via EdgeRuntime.waitUntil
    await triggerAutomationReliably(user.id, 'subscription_activated');

    return jsonResponse({
      verified: true,
      subscription: activatedSub,
    });
  } catch (err) {
    console.error('razorpay-verify-payment error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Internal server error', 500);
  }
});
