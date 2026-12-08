import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabase.ts';

const ALLOWED_SUB_STATUSES = ['pending', 'active', 'past_due', 'cancelled', 'expired'];
const ALLOWED_CAMPAIGN_STATUSES = [
  'upcoming',
  'generated',
  'scheduled',
  'publishing',
  'published',
  'failed',
  'skipped',
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return errorResponse('Authentication required.', 401);

    const supabase = getServiceClient();
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profErr || profile?.role !== 'admin') {
      return errorResponse('Forbidden: Admin access required.', 403);
    }

    const { action, payload } = await req.json();

    if (action === 'overview') {
      const [
        { data: profiles },
        { data: subscriptions },
        { data: payments },
        { data: festivals },
        { data: campaigns },
        { data: logs },
        { data: plans },
      ] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase
          .from('subscriptions')
          .select('*, profiles(email, full_name), subscription_plans(name, amount_inr)')
          .order('created_at', { ascending: false }),
        supabase
          .from('payment_transactions')
          .select('*, profiles(email, full_name)')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('festivals').select('*').order('date', { ascending: true }),
        supabase
          .from('automated_campaigns')
          .select('*, profiles(email, full_name), business_profiles(business_name)')
          .order('scheduled_for', { ascending: false })
          .limit(100),
        supabase
          .from('automation_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80),
        supabase.from('subscription_plans').select('*').order('amount_inr', { ascending: true }),
      ]);

      return jsonResponse({
        profiles: profiles || [],
        subscriptions: subscriptions || [],
        payments: payments || [],
        festivals: festivals || [],
        campaigns: campaigns || [],
        logs: logs || [],
        plans: plans || [],
      });
    }

    if (action === 'update_subscription') {
      const { subscriptionId, status, extendDays } = payload || {};
      if (!subscriptionId) return errorResponse('subscriptionId required', 400);
      if (status && !ALLOWED_SUB_STATUSES.includes(status)) {
        return errorResponse(`Invalid subscription status: ${status}`, 400);
      }

      const { data: current } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('id', subscriptionId)
        .single();

      if (!current) return errorResponse('Subscription not found', 404);

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (status) updates.status = status;
      if (extendDays && Number(extendDays) > 0) {
        const base = current.current_end ? new Date(current.current_end) : new Date();
        const nextEnd = new Date(
          Math.max(base.getTime(), Date.now()) + Number(extendDays) * 86400000
        );
        updates.current_end = nextEnd.toISOString();
      }

      if (updates.status === 'active') {
        await supabase
          .from('subscriptions')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('user_id', current.user_id)
          .eq('status', 'active')
          .neq('id', current.id);
      }

      const { data: updated, error: updErr } = await supabase
        .from('subscriptions')
        .update(updates)
        .eq('id', subscriptionId)
        .select()
        .single();

      if (updErr) return errorResponse('Update failed', 500, updErr);

      await supabase.from('automation_logs').insert({
        job_type: 'admin_subscription_updated',
        user_id: current.user_id,
        level: 'info',
        message: `Admin ${user.email} updated subscription ${subscriptionId}: ${JSON.stringify(updates)}`,
      });

      return jsonResponse({ subscription: updated });
    }

    if (action === 'upsert_festival') {
      const { id, name, date, category, lead_days, default_hook, is_active } = payload || {};
      if (!name || !date) return errorResponse('name and date are required', 400);

      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${date.slice(0, 4)}`;
      const record = {
        ...(id ? { id } : {}),
        slug,
        name,
        date,
        category: category || 'Major Festival',
        lead_days: Number(lead_days) || 5,
        default_hook: default_hook || `Celebrate ${name} with special local offers!`,
        is_active: is_active !== undefined ? Boolean(is_active) : true,
      };

      const { data: fest, error: fErr } = await supabase
        .from('festivals')
        .upsert(record, { onConflict: id ? 'id' : 'slug' })
        .select()
        .single();

      if (fErr) return errorResponse('Failed to save festival', 500, fErr);
      return jsonResponse({ festival: fest });
    }

    if (action === 'update_campaign_status') {
      const { campaignId, status } = payload || {};
      if (!campaignId || !status || !ALLOWED_CAMPAIGN_STATUSES.includes(status)) {
        return errorResponse('Valid campaignId and status required', 400);
      }

      const { data: camp, error: cErr } = await supabase
        .from('automated_campaigns')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', campaignId)
        .select()
        .single();

      if (cErr) return errorResponse('Failed to update campaign status', 500, cErr);
      return jsonResponse({ campaign: camp });
    }

    if (action === 'update_user_role') {
      const { targetUserId, role } = payload || {};
      if (!targetUserId || !['customer', 'admin'].includes(role)) {
        return errorResponse('Valid targetUserId and role required', 400);
      }

      if (targetUserId === user.id && role !== 'admin') {
        const { count: adminCount } = await supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'admin');

        if ((adminCount || 0) <= 1) {
          return errorResponse('Cannot demote the only remaining admin account.', 400);
        }
      }

      const { data: updatedProfile, error: pErr } = await supabase
        .from('profiles')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
        .select()
        .single();

      if (pErr) return errorResponse('Failed to update role', 500, pErr);

      await supabase.from('automation_logs').insert({
        job_type: 'admin_role_updated',
        user_id: targetUserId,
        level: 'info',
        message: `Admin ${user.email} set role="${role}" for user ${targetUserId}`,
      });

      return jsonResponse({ profile: updatedProfile });
    }

    return errorResponse(`Unsupported admin action: ${action}`, 400);
  } catch (err) {
    console.error('admin-manage error:', err);
    return errorResponse(err instanceof Error ? err.message : 'Admin API error', 500);
  }
});
