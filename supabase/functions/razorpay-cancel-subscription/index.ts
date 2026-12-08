import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return errorResponse('Authentication required.', 401);
    }

    const { subscriptionId, immediate = false } = await req.json();
    if (!subscriptionId || typeof subscriptionId !== 'string') {
      return errorResponse('subscriptionId is required', 400);
    }

    const supabase = getServiceClient();
    const { data: sub, error: fetchErr } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('id', subscriptionId)
      .eq('user_id', user.id)
      .single();

    if (fetchErr || !sub) {
      return errorResponse('Subscription not found', 404);
    }

    if (sub.status === 'cancelled' || sub.status === 'expired') {
      return jsonResponse({ subscription: sub, idempotent: true });
    }

    // If linked to a recurring Razorpay Subscription, cancel on Razorpay as well
    if (sub.razorpay_subscription_id) {
      const rzpKeyId = Deno.env.get('RAZORPAY_KEY_ID');
      const rzpKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
      if (rzpKeyId && rzpKeySecret) {
        const authToken = btoa(`${rzpKeyId}:${rzpKeySecret}`);
        const cancelRes = await fetch(
          `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(sub.razorpay_subscription_id)}/cancel`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ cancel_at_cycle_end: immediate ? 0 : 1 }),
          }
        );
        if (!cancelRes.ok) {
          const rzpErr = await cancelRes.json().catch(() => ({}));
          return errorResponse(
            rzpErr?.error?.description || 'Failed to cancel subscription on Razorpay',
            502,
            rzpErr
          );
        }
      }
    }

    const now = new Date().toISOString();
    const updatePayload = immediate
      ? {
          status: 'cancelled',
          cancel_at_period_end: true,
          cancelled_at: now,
          updated_at: now,
        }
      : {
          cancel_at_period_end: true,
          cancelled_at: now,
          updated_at: now,
        };

    const { data: updated, error: updErr } = await supabase
      .from('subscriptions')
      .update(updatePayload)
      .eq('id', subscriptionId)
      .select()
      .single();

    if (updErr) {
      return errorResponse('Failed to cancel subscription', 500, updErr);
    }

    await supabase.from('automation_logs').insert({
      job_type: 'subscription_cancelled',
      user_id: user.id,
      level: 'info',
      message: `Customer scheduled cancellation for subscription ${subscriptionId} (immediate=${Boolean(immediate)})`,
    });

    return jsonResponse({ subscription: updated });
  } catch (err) {
    console.error('razorpay-cancel-subscription error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Internal server error', 500);
  }
});
