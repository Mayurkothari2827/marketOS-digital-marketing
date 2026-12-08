import { getSupabaseClient } from '../supabase/client';
import type {
  AutomatedCampaign,
  AutomationLog,
  FestivalRecord,
  PaymentTransaction,
  SubscriptionPlan,
  SubscriptionRecord,
  UserProfile,
} from '../../types/platform';

export interface AdminOverviewData {
  profiles: UserProfile[];
  subscriptions: SubscriptionRecord[];
  payments: PaymentTransaction[];
  festivals: FestivalRecord[];
  campaigns: AutomatedCampaign[];
  logs: AutomationLog[];
  plans: SubscriptionPlan[];
}

async function invokeAdmin<T>(action: string, payload?: Record<string, any>): Promise<T> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.functions.invoke('admin-manage', {
    body: { action, payload },
  });

  if (error || (data as any)?.error) {
    throw new Error((data as any)?.error || error?.message || `Admin action "${action}" failed`);
  }
  return data as T;
}

export function fetchAdminOverview(): Promise<AdminOverviewData> {
  return invokeAdmin<AdminOverviewData>('overview');
}

export function adminUpdateSubscription(params: {
  subscriptionId: string;
  status?: SubscriptionRecord['status'];
  extendDays?: number;
}) {
  return invokeAdmin<{ subscription: SubscriptionRecord }>('update_subscription', params);
}

export function adminUpsertFestival(festival: Partial<FestivalRecord> & { name: string; date: string }) {
  return invokeAdmin<{ festival: FestivalRecord }>('upsert_festival', festival);
}

export function adminUpdateCampaignStatus(
  campaignId: string,
  status: AutomatedCampaign['status']
) {
  return invokeAdmin<{ campaign: AutomatedCampaign }>('update_campaign_status', {
    campaignId,
    status,
  });
}

export function adminUpdateUserRole(targetUserId: string, role: 'customer' | 'admin') {
  return invokeAdmin<{ profile: UserProfile }>('update_user_role', { targetUserId, role });
}
