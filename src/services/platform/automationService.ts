import { getSupabaseClient } from '../supabase/client';
import type { MarketingPlan } from '../../types/marketingPlan';
import type {
  AutomatedCampaign,
  BusinessProfileRecord,
  FestivalRecord,
  PublishingIntegrationSafe,
} from '../../types/platform';

export async function fetchUserBusinessProfiles(userId: string): Promise<BusinessProfileRecord[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('business_profiles')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []) as BusinessProfileRecord[];
}

export async function upsertBusinessProfile(
  userId: string,
  payload: Partial<BusinessProfileRecord> & {
    business_name: string;
    category: string;
    location: string;
    products: string;
  }
): Promise<BusinessProfileRecord> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const record = {
    ...(payload.id ? { id: payload.id } : {}),
    user_id: userId,
    business_name: payload.business_name,
    category: payload.category,
    location: payload.location,
    products: payload.products,
    usp: payload.usp || null,
    offers: payload.offers || null,
    target_customers: payload.target_customers || null,
    phone: payload.phone || null,
    website: payload.website || null,
    instagram: payload.instagram || null,
    facebook: payload.facebook || null,
    logo_url: payload.logo_url || null,
    product_images: payload.product_images || [],
    brand_colors: payload.brand_colors || {
      primary: '#2947b3',
      secondary: '#db583b',
      accent: '#edb83e',
    },
    preferred_language: payload.preferred_language || 'Hinglish',
    auto_publish_enabled:
      payload.auto_publish_enabled !== undefined ? payload.auto_publish_enabled : true,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('business_profiles')
    .upsert(record, { onConflict: 'id' })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as BusinessProfileRecord;
}

export async function fetchUpcomingFestivals(): Promise<FestivalRecord[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('festivals')
    .select('*')
    .eq('is_active', true)
    .gte('date', today)
    .order('date', { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []) as FestivalRecord[];
}

export async function fetchAutomatedCampaigns(userId: string): Promise<AutomatedCampaign[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('automated_campaigns')
    .select('*, business_profiles(business_name)')
    .eq('user_id', userId)
    .order('festival_date', { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []) as AutomatedCampaign[];
}

export async function updateCampaignStatus(
  campaignId: string,
  status: AutomatedCampaign['status']
): Promise<AutomatedCampaign> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase
    .from('automated_campaigns')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', campaignId)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as AutomatedCampaign;
}

export async function triggerFestivalAutomation(params?: {
  userId?: string;
  campaignId?: string;
}) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.functions.invoke('run-festival-automation', {
    body: params || {},
  });

  if (error || (data as any)?.error) {
    throw new Error((data as any)?.error || error?.message || 'Automation run failed');
  }
  return data;
}

export async function fetchMetaIntegrations(
  userId: string
): Promise<PublishingIntegrationSafe[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('publishing_integrations_safe')
    .select('*')
    .eq('user_id', userId);

  if (error) throw new Error(error.message);
  return (data || []) as PublishingIntegrationSafe[];
}

export async function connectMetaIntegration(params: {
  businessProfileId: string;
  accessToken: string;
  pageId?: string;
}) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.functions.invoke('meta-connect', {
    body: {
      action: 'connect',
      businessProfileId: params.businessProfileId,
      accessToken: params.accessToken,
      pageId: params.pageId,
    },
  });

  if (error || (data as any)?.error) {
    throw new Error((data as any)?.error || error?.message || 'Meta Graph connection failed');
  }
  return data;
}

export async function disconnectMetaIntegration(businessProfileId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.functions.invoke('meta-connect', {
    body: { action: 'disconnect', businessProfileId },
  });

  if (error || (data as any)?.error) {
    throw new Error((data as any)?.error || error?.message || 'Failed to disconnect Meta');
  }
  return data;
}

export async function uploadCreativeToStorage(
  userId: string,
  campaignId: string,
  pngBlob: Blob
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const path = `${userId}/${campaignId}.png`;
  const { error: uploadErr } = await supabase.storage
    .from('campaign-creatives')
    .upload(path, pngBlob, {
      contentType: 'image/png',
      upsert: true,
    });

  if (uploadErr) throw new Error(uploadErr.message);

  const { data } = supabase.storage.from('campaign-creatives').getPublicUrl(path);
  await supabase
    .from('automated_campaigns')
    .update({ creative_image_url: data.publicUrl, updated_at: new Date().toISOString() })
    .eq('id', campaignId)
    .eq('user_id', userId);

  return data.publicUrl;
}

export async function syncPlanToCloud(userId: string, plan: MarketingPlan) {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  await supabase.from('marketing_plans').upsert(
    {
      id: plan.id,
      user_id: userId,
      business_input: plan.businessInput,
      strategy: plan.strategy,
      campaigns: plan.campaigns,
      created_at: plan.createdAt,
    },
    { onConflict: 'id' }
  );
}

export async function fetchUserCloudPlans(userId: string): Promise<MarketingPlan[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('marketing_plans')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return data.map((row: any) => ({
    id: row.id,
    businessInput: row.business_input,
    strategy: row.strategy,
    campaigns: row.campaigns,
    createdAt: row.created_at,
  }));
}

export async function exportCustomerDataBundle(userId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  const [
    { data: profile },
    { data: businesses },
    { data: plans },
    { data: campaigns },
    { data: subscriptions },
    { data: payments },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('business_profiles').select('*').eq('user_id', userId),
    supabase.from('marketing_plans').select('*').eq('user_id', userId),
    supabase.from('automated_campaigns').select('*').eq('user_id', userId),
    supabase.from('subscriptions').select('*').eq('user_id', userId),
    supabase.from('payment_transactions').select('*').eq('user_id', userId),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    ownerUserId: userId,
    profile,
    businessProfiles: businesses || [],
    marketingPlans: plans || [],
    automatedCampaigns: campaigns || [],
    subscriptions: subscriptions || [],
    paymentTransactions: payments || [],
  };
}

export async function deleteCustomerWorkspaceData(userId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured');

  await Promise.all([
    supabase.from('automated_campaigns').delete().eq('user_id', userId),
    supabase.from('marketing_plans').delete().eq('user_id', userId),
    supabase.from('publishing_integrations').delete().eq('user_id', userId),
    supabase.from('business_profiles').delete().eq('user_id', userId),
  ]);
}
