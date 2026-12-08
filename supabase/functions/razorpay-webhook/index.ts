import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import {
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
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return errorResponse('RAZORPAY_WEBHOOK_SECRET is not configured.', 503);
    }

    const signature = req.headers.get('x-razorpay-signature');
    if (!signature) {
      return errorResponse('Missing x-razorpay-signature header', 401);
    }

    const rawBody = await req.text();
    const expected = await hmacSha256Hex(webhookSecret, rawBody);
    if (!timingSafeEqual(expected, signature)) {
      return errorResponse('Invalid webhook signature', 401);
    }

    const event = JSON.parse(rawBody);
    const eventType: string = event.event || '';
    const paymentEntity = event.payload?.payment?.entity;
    const subscriptionEntity = event.payload?.subscription?.entity;
    const supabase = getServiceClient();

    if (eventType === 'payment.captured' && paymentEntity) {
      const orderId = paymentEntity.order_id;
      const paymentId = paymentEntity.id;
      if (!orderId || !paymentId) {
        return jsonResponse({ received: true, ignored: 'missing_order_or_payment_id' });
      }

      const { data: sub } = await supabase
        .from('subscriptions')
        .select('*, subscription_plans(*)')
        .eq('razorpay_order_id', orderId)
        .maybeSingle();

      if (!sub || !sub.subscription_plans) {
        return jsonResponse({ received: true, ignored: 'unknown_order' });
      }

      // Validate authoritative amount and INR currency before activating
      if (
        Number(paymentEntity.amount) !== Number(sub.subscription_plans.amount_paise) ||
        paymentEntity.currency !== 'INR'
      ) {
        await supabase.from('automation_logs').insert({
          job_type: 'webhook_amount_mismatch',
          user_id: sub.user_id,
          level: 'error',
          message: `Webhook payment.captured mismatch for order ${orderId}: amount=${paymentEntity.amount}, currency=${paymentEntity.currency}`,
        });
        return errorResponse('Payment amount or currency mismatch', 400);
      }

      const { data: txRow } = await supabase
        .from('payment_transactions')
        .select('id, status')
        .eq('razorpay_order_id', orderId)
        .maybeSingle();

      // Idempotent exit if already processed
      if (
        txRow?.status === 'captured' &&
        sub.status === 'active' &&
        sub.razorpay_payment_id === paymentId
      ) {
        return jsonResponse({ received: true, idempotent: true, event: eventType });
      }

      await supabase
        .from('payment_transactions')
        .update({
          razorpay_payment_id: paymentId,
          status: 'captured',
          method: paymentEntity.method || null,
          failure_reason: null,
          raw_event: event,
        })
        .eq('razorpay_order_id', orderId);

      if (sub.status !== 'active') {
        const durationDays = sub.subscription_plans.duration_days || 30;
        const now = new Date();
        const endDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

        // Expire any older active subscriptions for this user before activating the new plan
        await supabase
          .from('subscriptions')
          .update({ status: 'expired', updated_at: now.toISOString() })
          .eq('user_id', sub.user_id)
          .eq('status', 'active')
          .neq('id', sub.id);

        await supabase
          .from('subscriptions')
          .update({
            status: 'active',
            razorpay_payment_id: paymentId,
            current_start: now.toISOString(),
            current_end: endDate.toISOString(),
            cancel_at_period_end: false,
            cancelled_at: null,
            updated_at: now.toISOString(),
          })
          .eq('id', sub.id);

        await supabase.from('automation_logs').insert({
          job_type: 'subscription_activated_webhook',
          user_id: sub.user_id,
          level: 'info',
          message: `Webhook activated ${sub.plan_code} until ${endDate.toISOString()} (${paymentId})`,
        });

        await triggerAutomationReliably(sub.user_id, 'webhook_payment_captured');
      }
    } else if (eventType === 'payment.failed' && paymentEntity) {
      const orderId = paymentEntity.order_id;
      if (orderId) {
        // Idempotent: never overwrite a captured transaction with failed
        await supabase
          .from('payment_transactions')
          .update({
            razorpay_payment_id: paymentEntity.id,
            status: 'failed',
            failure_reason:
              paymentEntity.error_description || paymentEntity.error_reason || 'Payment failed',
            raw_event: event,
          })
          .eq('razorpay_order_id', orderId)
          .neq('status', 'captured');
      }
    } else if (eventType === 'subscription.charged' && subscriptionEntity?.id) {
      const rzpSubId = subscriptionEntity.id;
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('*, subscription_plans(*)')
        .eq('razorpay_subscription_id', rzpSubId)
        .maybeSingle();

      if (sub) {
        const durationDays = sub.subscription_plans?.duration_days || 30;
        const baseTime =
          sub.current_end && new Date(sub.current_end).getTime() > Date.now()
            ? new Date(sub.current_end).getTime()
            : Date.now();
        const nextEnd = new Date(baseTime + durationDays * 24 * 60 * 60 * 1000);

        await supabase
          .from('subscriptions')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('user_id', sub.user_id)
          .eq('status', 'active')
          .neq('id', sub.id);

        await supabase
          .from('subscriptions')
          .update({
            status: 'active',
            current_end: nextEnd.toISOString(),
            razorpay_payment_id: paymentEntity?.id || sub.razorpay_payment_id,
            updated_at: new Date().toISOString(),
          })
          .eq('id', sub.id);

        await triggerAutomationReliably(sub.user_id, 'webhook_subscription_charged');
      }
    } else if (
      (eventType === 'subscription.cancelled' || eventType === 'subscription.halted') &&
      subscriptionEntity?.id
    ) {
      await supabase
        .from('subscriptions')
        .update({
          status: eventType === 'subscription.cancelled' ? 'cancelled' : 'past_due',
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('razorpay_subscription_id', subscriptionEntity.id);
    }

    return jsonResponse({ received: true, event: eventType });
  } catch (err) {
    console.error('razorpay-webhook error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Webhook processing failed', 500);
  }
});
