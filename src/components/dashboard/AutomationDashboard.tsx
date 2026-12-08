import React, { useCallback, useEffect, useState } from 'react';
import html2canvas from 'html2canvas';
import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  AlertTriangle,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  Sparkles,
  Store,
  Trash2,
  Upload,
  X,
  Zap,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  AutomatedCampaign,
  BusinessProfileRecord,
  FestivalRecord,
  PaymentTransaction,
  PublishingIntegrationSafe,
  SubscriptionRecord,
} from '../../types/platform';
import {
  connectMetaIntegration,
  deleteCustomerWorkspaceData,
  disconnectMetaIntegration,
  exportCustomerDataBundle,
  fetchAutomatedCampaigns,
  fetchMetaIntegrations,
  fetchUpcomingFestivals,
  fetchUserBusinessProfiles,
  triggerFestivalAutomation,
  updateCampaignStatus,
  uploadCreativeToStorage,
  upsertBusinessProfile,
} from '../../services/platform/automationService';
import {
  cancelUserSubscription,
  fetchUserBillingHistory,
} from '../../services/platform/billingService';
import { PlanCreativeCanvas } from '../marketing/PlanCreativeCanvas';

interface AutomationDashboardProps {
  onGoToPricing: () => void;
  onOpenSettings: () => void;
}

const CATEGORIES = [
  'Electronics & Home Appliances',
  'Fashion & Apparel',
  'Jewelry & Bridal Boutique',
  'Gym, Fitness & Yoga',
  'Cafe, Bakery & Restaurant',
  'Furniture & Home Decor',
  'Automotive & Bike Dealership',
  'Salon, Spa & Beauty',
  'Clinic, Dental & Healthcare',
  'Real Estate & Interior Design',
  'Coaching & Education',
  'Local Retail & Kirana Store',
];

export const AutomationDashboard: React.FC<AutomationDashboardProps> = ({
  onGoToPricing,
  onOpenSettings,
}) => {
  const { user, profile, activeSubscription, supabaseReady, signInWithGoogle, refreshAccount } =
    useAuth();

  const [loading, setLoading] = useState(true);
  const [nowMs] = useState(() => Date.now());
  const [businesses, setBusinesses] = useState<BusinessProfileRecord[]>([]);
  const [campaigns, setCampaigns] = useState<AutomatedCampaign[]>([]);
  const [festivals, setFestivals] = useState<FestivalRecord[]>([]);
  const [integrations, setIntegrations] = useState<PublishingIntegrationSafe[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);

  const [statusFilter, setStatusFilter] = useState<'all' | 'scheduled' | 'published' | 'failed'>('all');
  const [previewCampaign, setPreviewCampaign] = useState<AutomatedCampaign | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Business form state
  const [bizForm, setBizForm] = useState({
    id: '',
    business_name: '',
    category: CATEGORIES[0],
    location: '',
    products: '',
    usp: '',
    offers: '',
    phone: '',
    website: '',
    logo_url: '',
    preferred_language: 'Hinglish' as 'English' | 'Hindi' | 'Hinglish',
    auto_publish_enabled: true,
    primaryColor: '#2947b3',
    accentColor: '#edb83e',
  });

  // Meta integration form
  const [metaToken, setMetaToken] = useState('');

  const loadAll = useCallback(async () => {
    if (!user || !supabaseReady) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bizList, campList, festList, metaList, billing] = await Promise.all([
        fetchUserBusinessProfiles(user.id),
        fetchAutomatedCampaigns(user.id),
        fetchUpcomingFestivals(),
        fetchMetaIntegrations(user.id),
        fetchUserBillingHistory(user.id),
      ]);

      setBusinesses(bizList);
      setCampaigns(campList);
      setFestivals(festList);
      setIntegrations(metaList);
      setSubscriptions(billing.subscriptions);
      setTransactions(billing.transactions);

      if (bizList[0]) {
        const b = bizList[0];
        setBizForm({
          id: b.id,
          business_name: b.business_name,
          category: b.category,
          location: b.location,
          products: b.products,
          usp: b.usp || '',
          offers: b.offers || '',
          phone: b.phone || '',
          website: b.website || '',
          logo_url: b.logo_url || '',
          preferred_language: b.preferred_language,
          auto_publish_enabled: b.auto_publish_enabled,
          primaryColor: b.brand_colors?.primary || '#2947b3',
          accentColor: b.brand_colors?.accent || '#edb83e',
        });
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load dashboard data',
      });
    } finally {
      setLoading(false);
    }
  }, [user, supabaseReady]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result) {
        setBizForm((prev) => ({ ...prev, logo_url: ev.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusyAction('save_biz');
    setNotice(null);
    try {
      await upsertBusinessProfile(user.id, {
        id: bizForm.id || undefined,
        business_name: bizForm.business_name.trim(),
        category: bizForm.category,
        location: bizForm.location.trim(),
        products: bizForm.products.trim(),
        usp: bizForm.usp.trim() || null,
        offers: bizForm.offers.trim() || null,
        phone: bizForm.phone.trim() || null,
        website: bizForm.website.trim() || null,
        logo_url: bizForm.logo_url || null,
        preferred_language: bizForm.preferred_language,
        auto_publish_enabled: bizForm.auto_publish_enabled,
        brand_colors: {
          primary: bizForm.primaryColor,
          secondary: '#db583b',
          accent: bizForm.accentColor,
        },
      });

      if (activeSubscription?.status === 'active') {
        await triggerFestivalAutomation({ userId: user.id });
      }
      await loadAll();
      setNotice({
        type: 'success',
        text: 'Business profile saved securely & upcoming festival campaigns synced.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save business profile',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncAutomation = async () => {
    if (!user) return;
    setBusyAction('sync');
    setNotice(null);
    try {
      const res = await triggerFestivalAutomation({ userId: user.id });
      await loadAll();
      setNotice({
        type: 'success',
        text: `Automation synced: ${res?.generatedCount ?? 0} generated, ${res?.publishedCount ?? 0} published.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to sync automation',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBiz = businesses[0];
    if (!targetBiz) {
      setNotice({ type: 'error', text: 'Save your Business Profile first before connecting Meta.' });
      return;
    }
    setBusyAction('meta_connect');
    setNotice(null);
    try {
      const res = await connectMetaIntegration({
        businessProfileId: targetBiz.id,
        accessToken: metaToken,
      });
      setMetaToken('');
      await loadAll();
      setNotice({
        type: 'success',
        text: `Connected Facebook Page "${res.pageName}"${res.igUsername ? ` & Instagram @${res.igUsername}` : ''}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Meta connection failed',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectMeta = async () => {
    const targetBiz = businesses[0];
    if (!targetBiz) return;
    setBusyAction('meta_disconnect');
    try {
      await disconnectMetaIntegration(targetBiz.id);
      await loadAll();
      setNotice({ type: 'success', text: 'Meta Graph integration disconnected.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to disconnect Meta',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncCreativeImage = async (camp: AutomatedCampaign) => {
    if (!user) return;
    const el = document.getElementById(`auto-canvas-${camp.id}`);
    if (!el) return;
    setBusyAction(`upload_${camp.id}`);
    try {
      const canvas = await html2canvas(el, { scale: 2, useCORS: true });
      const blob: Blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), 'image/png')
      );
      const url = await uploadCreativeToStorage(user.id, camp.id, blob);
      await loadAll();
      setPreviewCampaign((prev) => (prev?.id === camp.id ? { ...prev, creative_image_url: url } : prev));
      setNotice({
        type: 'success',
        text: 'Creative PNG uploaded to cloud storage for Instagram & Facebook auto-publishing.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to upload creative image',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSubscription = async () => {
    if (!activeSubscription) return;
    if (!confirm('Cancel your subscription at the end of the current billing period?')) return;
    setBusyAction('cancel_sub');
    try {
      await cancelUserSubscription(activeSubscription.id, false);
      await refreshAccount();
      await loadAll();
      setNotice({
        type: 'success',
        text: 'Subscription scheduled for cancellation at period end.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to cancel subscription',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportMyData = async () => {
    if (!user) return;
    setBusyAction('export_data');
    try {
      const bundle = await exportCustomerDataBundle(user.id);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `marketos-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Export failed',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteMyData = async () => {
    if (!user) return;
    if (
      !confirm(
        'Permanently delete your business profiles, saved plans, Meta integrations, and automated campaigns?'
      )
    ) {
      return;
    }
    setBusyAction('delete_data');
    try {
      await deleteCustomerWorkspaceData(user.id);
      setBizForm((prev) => ({
        ...prev,
        id: '',
        business_name: '',
        location: '',
        products: '',
        usp: '',
        offers: '',
      }));
      await loadAll();
      setNotice({ type: 'success', text: 'All your business & campaign records have been deleted.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  if (!supabaseReady) {
    return (
      <div className="max-w-3xl mx-auto py-14 px-4">
        <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#2947b3] p-8 shadow-[7px_7px_0_#ece9de] space-y-4">
          <div className="studio-eyebrow">
            <span /> BACKEND SETUP REQUIRED
          </div>
          <h2 className="font-serif text-3xl text-[#25291f]">
            Connect Supabase to enable Automated Campaigns & Subscriptions
          </h2>
          <p className="text-sm text-[#626455] leading-relaxed">
            Your Supabase project URL and Anon Key are not configured yet. Add them in Settings (or
            `.env`) and run the SQL migration in `supabase/migrations/001_marketos_full_schema.sql`
            to activate Google OAuth, Razorpay billing, and automated festival publishing.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="hero-cta"
          >
            Open Supabase & Platform Settings
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#2947b3] p-8 shadow-[7px_7px_0_#ece9de] text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-full bg-[#2947b3] text-white flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-serif text-3xl text-[#25291f]">
            Sign in with Google to access your Automation Studio
          </h2>
          <p className="text-sm text-[#626455] max-w-md mx-auto leading-relaxed">
            Your business branding, Razorpay subscription, and automated festival campaigns are
            privately isolated to your verified Google account.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button type="button" onClick={signInWithGoogle} className="hero-cta">
              Continue with Google
            </button>
            <button
              type="button"
              onClick={onGoToPricing}
              className="px-5 py-3.5 border border-[#dcd9cd] bg-white text-xs font-semibold text-[#25291f] hover:border-[#2947b3]"
            >
              View Plans First
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filteredCampaigns = campaigns.filter((c) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'scheduled') return ['upcoming', 'generated', 'scheduled', 'publishing'].includes(c.status);
    return c.status === statusFilter;
  });

  const fbConnected = integrations.find((i) => i.provider === 'meta_facebook' && i.status === 'connected');
  const igConnected = integrations.find((i) => i.provider === 'meta_instagram' && i.status === 'connected');

  const daysRemaining = activeSubscription?.current_end
    ? Math.max(
        0,
        Math.ceil((new Date(activeSubscription.current_end).getTime() - nowMs) / 86400000)
      )
    : 0;

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 space-y-8 pb-16">
      {/* Top Bar */}
      <div className="bg-[#fffcf5] border border-[#dcd9cd] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-[5px_5px_0_#ece9de]">
        <div>
          <div className="studio-eyebrow">
            <span /> AUTOMATED FESTIVAL COMMAND CENTER
          </div>
          <h1 className="font-serif text-3xl text-[#25291f] mt-1">
            Welcome, {profile?.full_name || user.email}
          </h1>
          <p className="text-xs text-[#626455] mt-1">
            Set your business brief once. MarketOS generates, schedules, and auto-publishes your
            Indian festival campaigns automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction === 'sync' || activeSubscription?.status !== 'active'}
            onClick={handleSyncAutomation}
            className="px-4 py-2.5 bg-[#2947b3] hover:bg-[#203991] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            {busyAction === 'sync' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Sync Upcoming Festivals Now</span>
          </button>

          <button
            type="button"
            onClick={onGoToPricing}
            className="px-4 py-2.5 bg-white border border-[#dcd9cd] hover:border-[#2947b3] text-xs font-semibold text-[#25291f]"
          >
            {activeSubscription?.status === 'active' ? 'Upgrade / Renew Plan' : 'Choose a Plan'}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-4 border text-xs flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-[#eef6ee] border-[#344938] text-[#25291f]'
              : 'bg-[#fdf1ed] border-[#db583b] text-[#25291f]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-xs text-[#626455] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading your isolated workspace...</span>
        </div>
      ) : (
        <>
          {/* Row 1: Subscription Status + Meta Auto-Publishing + Upcoming Festival Pulse */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Subscription Status Card */}
            <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#2947b3] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#25291f]">
                  <CreditCard className="w-4 h-4 text-[#2947b3]" />
                  <span>Subscription & Status</span>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase px-2.5 py-0.5 ${
                    activeSubscription?.status === 'active'
                      ? 'bg-[#344938] text-white'
                      : activeSubscription?.status === 'past_due'
                      ? 'bg-[#db583b] text-white'
                      : 'bg-[#eeeade] text-[#626455]'
                  }`}
                >
                  {activeSubscription?.status || 'Free / Unsubscribed'}
                </span>
              </div>

              {activeSubscription ? (
                <div className="space-y-2 text-xs">
                  <div className="text-lg font-serif text-[#25291f]">
                    {activeSubscription.subscription_plans?.name || activeSubscription.tier.toUpperCase()}{' '}
                    <span className="text-xs font-sans text-[#626455] capitalize">
                      ({activeSubscription.billing_cycle})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-[#626455]">
                    <div className="p-2 bg-[#f7f4eb] border border-[#dcd9cd]">
                      <span className="block text-[10px] uppercase">Renews / Expires</span>
                      <strong className="text-[#25291f]">
                        {activeSubscription.current_end
                          ? new Date(activeSubscription.current_end).toLocaleDateString()
                          : '—'}
                      </strong>
                    </div>
                    <div className="p-2 bg-[#f7f4eb] border border-[#dcd9cd]">
                      <span className="block text-[10px] uppercase">Days Left</span>
                      <strong className="text-[#25291f]">{daysRemaining} days</strong>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#626455] pt-1">
                    Auto-Publishing:{' '}
                    <strong className="text-[#25291f]">
                      {activeSubscription.subscription_plans?.auto_publish_enabled
                        ? 'Enabled (Meta Graph API)'
                        : 'Manual Download Only (Upgrade to Growth for Auto-Publish)'}
                    </strong>
                  </div>
                  {activeSubscription.cancel_at_period_end && (
                    <div className="text-[11px] text-[#db583b] font-semibold">
                      Cancellation scheduled at period end.
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onGoToPricing}
                      className="flex-1 py-2 px-3 bg-[#2947b3] text-white text-xs font-semibold"
                    >
                      {activeSubscription.status === 'active' ? 'Change / Renew' : 'Reactivate'}
                    </button>
                    {activeSubscription.status === 'active' &&
                      !activeSubscription.cancel_at_period_end && (
                        <button
                          type="button"
                          onClick={handleCancelSubscription}
                          disabled={busyAction === 'cancel_sub'}
                          className="py-2 px-3 border border-[#dcd9cd] text-xs font-semibold text-[#626455] hover:text-[#db583b]"
                        >
                          Cancel
                        </button>
                      )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs text-[#626455]">
                  <p>
                    Subscribe once to activate automatic festival detection, campaign generation,
                    and Meta auto-publishing.
                  </p>
                  <button
                    type="button"
                    onClick={onGoToPricing}
                    className="w-full py-2.5 bg-[#2947b3] text-white font-semibold"
                  >
                    Activate Subscription (from ₹499/mo)
                  </button>
                </div>
              )}
            </div>

            {/* Meta Graph API Auto-Publishing Card */}
            <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#db583b] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#25291f]">
                  <Zap className="w-4 h-4 text-[#db583b]" />
                  <span>Meta Auto-Publishing</span>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 ${
                    fbConnected ? 'bg-[#344938] text-white' : 'bg-[#eeeade] text-[#626455]'
                  }`}
                >
                  {fbConnected ? 'Connected' : 'Not Linked'}
                </span>
              </div>

              {fbConnected ? (
                <div className="space-y-2.5 text-xs">
                  <div className="p-3 bg-[#f7f4eb] border border-[#dcd9cd] space-y-1">
                    <div className="font-semibold text-[#25291f]">
                      Facebook Page: {fbConnected.page_name || fbConnected.page_id}
                    </div>
                    <div className="text-[11px] text-[#626455]">
                      Instagram Business:{' '}
                      {igConnected?.ig_username
                        ? `@${igConnected.ig_username}`
                        : 'Not linked to this FB Page'}
                    </div>
                    {fbConnected.last_error && (
                      <div className="text-[11px] text-[#db583b] pt-1">
                        Last error: {fbConnected.last_error}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnectMeta}
                    disabled={busyAction === 'meta_disconnect'}
                    className="w-full py-2 border border-[#dcd9cd] text-xs font-semibold text-[#626455] hover:text-[#db583b]"
                  >
                    Disconnect Meta Account
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConnectMeta} className="space-y-2.5 text-xs">
                  <p className="text-[11px] text-[#626455] leading-relaxed">
                    Paste a Meta Graph API User/Page token with `pages_manage_posts` &
                    `instagram_content_publish` to enable hands-free publishing.
                  </p>
                  <input
                    type="password"
                    required
                    value={metaToken}
                    onChange={(e) => setMetaToken(e.target.value)}
                    placeholder="EAAG... Meta Access Token"
                    className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'meta_connect' || !metaToken.trim()}
                    className="w-full py-2 bg-[#25291f] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {busyAction === 'meta_connect' ? 'Connecting...' : 'Verify & Connect Meta Page'}
                  </button>
                </form>
              )}
            </div>

            {/* Upcoming Indian Festivals Preview */}
            <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#edb83e] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#25291f]">
                  <Calendar className="w-4 h-4 text-[#db583b]" />
                  <span>Next Indian Festivals</span>
                </div>
                <span className="text-[10px] text-[#626455] font-semibold">
                  {festivals.length} tracked
                </span>
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {festivals.slice(0, 5).map((fest) => (
                  <div
                    key={fest.id}
                    className="p-2.5 bg-[#f7f4eb] border border-[#dcd9cd] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#25291f] truncate">{fest.name}</div>
                      <div className="text-[10px] text-[#626455]">{fest.category}</div>
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-[#2947b3] shrink-0">
                      {fest.date}
                    </span>
                  </div>
                ))}
                {festivals.length === 0 && (
                  <p className="text-xs text-[#626455]">
                    No upcoming festivals returned from database yet.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Business Profile Setup + Automated Campaigns Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Business Profile & Brand Config */}
            <form
              onSubmit={handleSaveBusiness}
              className="lg:col-span-5 bg-[#fffcf5] border border-[#dcd9cd] p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#dcd9cd] pb-3">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#2947b3]" />
                  <h2 className="font-serif text-xl text-[#25291f]">
                    Business & Brand Brief
                  </h2>
                </div>
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#344938]">
                  Private to You
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Business Name *</label>
                  <input
                    required
                    value={bizForm.business_name}
                    onChange={(e) => setBizForm({ ...bizForm, business_name: e.target.value })}
                    placeholder="e.g. Sharma Sweets & Bakery"
                    className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Category *</label>
                    <select
                      value={bizForm.category}
                      onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })}
                      className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">City, State *</label>
                    <input
                      required
                      value={bizForm.location}
                      onChange={(e) => setBizForm({ ...bizForm, location: e.target.value })}
                      placeholder="e.g. Jaipur, Rajasthan"
                      className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Products / Services *</label>
                  <textarea
                    required
                    rows={2}
                    value={bizForm.products}
                    onChange={(e) => setBizForm({ ...bizForm, products: e.target.value })}
                    placeholder="Festive gift hampers, dry fruit mithai, custom cakes..."
                    className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Default Festive Offer</label>
                    <input
                      value={bizForm.offers}
                      onChange={(e) => setBizForm({ ...bizForm, offers: e.target.value })}
                      placeholder="Flat 15% Off on Gift Packs"
                      className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">WhatsApp / Phone</label>
                    <input
                      value={bizForm.phone}
                      onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })}
                      placeholder="+91 98220 12345"
                      className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Campaign Language</label>
                    <select
                      value={bizForm.preferred_language}
                      onChange={(e) =>
                        setBizForm({
                          ...bizForm,
                          preferred_language: e.target.value as 'English' | 'Hindi' | 'Hinglish',
                        })
                      }
                      className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                    >
                      <option value="Hinglish">Hinglish (Best Reach)</option>
                      <option value="English">English</option>
                      <option value="Hindi">Hindi (Devanagari)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Brand Colors</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={bizForm.primaryColor}
                        onChange={(e) => setBizForm({ ...bizForm, primaryColor: e.target.value })}
                        title="Primary Brand Color"
                        className="w-10 h-9 border border-[#dcd9cd] p-0.5 bg-white"
                      />
                      <input
                        type="color"
                        value={bizForm.accentColor}
                        onChange={(e) => setBizForm({ ...bizForm, accentColor: e.target.value })}
                        title="Accent Color"
                        className="w-10 h-9 border border-[#dcd9cd] p-0.5 bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bizForm.auto_publish_enabled}
                      onChange={(e) =>
                        setBizForm({ ...bizForm, auto_publish_enabled: e.target.checked })
                      }
                    />
                    <span className="font-medium">
                      Auto-publish scheduled festival posts to Meta
                    </span>
                  </label>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  {bizForm.logo_url && (
                    <img
                      src={bizForm.logo_url}
                      alt="Brand Logo"
                      className="w-10 h-10 object-contain border border-[#dcd9cd] bg-white p-1"
                    />
                  )}
                  <label className="flex-1 flex items-center justify-center gap-2 py-2 border border-dashed border-[#b8bbab] cursor-pointer hover:border-[#2947b3]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{bizForm.logo_url ? 'Change Brand Logo' : 'Upload Brand Logo'}</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busyAction === 'save_biz'}
                  className="w-full py-3 bg-[#2947b3] hover:bg-[#203991] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busyAction === 'save_biz' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>Save Brand Brief & Sync Automation</span>
                </button>
              </div>
            </form>

            {/* Automated Campaigns Feed */}
            <div className="lg:col-span-7 bg-[#fffcf5] border border-[#dcd9cd] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#dcd9cd] pb-3">
                <div>
                  <h2 className="font-serif text-xl text-[#25291f]">
                    Automated Festival Campaigns ({campaigns.length})
                  </h2>
                  <p className="text-[11px] text-[#626455]">
                    Prepared and scheduled automatically before each festival—no manual work needed.
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {(['all', 'scheduled', 'published', 'failed'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatusFilter(f)}
                      className={`px-2.5 py-1 text-[11px] font-semibold capitalize ${
                        statusFilter === f
                          ? 'bg-[#2947b3] text-white'
                          : 'bg-[#f7f4eb] text-[#626455] border border-[#dcd9cd]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCampaigns.length === 0 ? (
                <div className="p-10 text-center border border-dashed border-[#dcd9cd] bg-[#f7f4eb] space-y-2 text-xs text-[#626455]">
                  <Clock className="w-6 h-6 mx-auto text-[#2947b3]" />
                  <p className="font-semibold text-[#25291f]">
                    No campaigns in this view yet.
                  </p>
                  <p>
                    {activeSubscription?.status === 'active'
                      ? 'Save your Business Brief and click "Sync Upcoming Festivals Now" to populate your festival queue.'
                      : 'Activate a subscription plan and save your Business Brief to start automatic festival generation.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                  {filteredCampaigns.map((camp) => (
                    <div
                      key={camp.id}
                      className="p-4 bg-[#f7f4eb] border border-[#dcd9cd] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 ${
                              camp.status === 'published'
                                ? 'bg-[#344938] text-white'
                                : camp.status === 'failed'
                                ? 'bg-[#db583b] text-white'
                                : camp.status === 'skipped'
                                ? 'bg-[#eeeade] text-[#626455]'
                                : 'bg-[#2947b3] text-white'
                            }`}
                          >
                            {camp.status}
                          </span>
                          <span className="font-mono text-[11px] text-[#626455]">
                            Festival: {camp.festival_date}
                          </span>
                          <span className="text-[11px] text-[#626455]">
                            · Scheduled {new Date(camp.scheduled_for).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="font-bold text-sm text-[#25291f] truncate">{camp.title}</h3>
                        <p className="text-[11px] text-[#626455] line-clamp-1">
                          {camp.caption_instagram}
                        </p>
                        {camp.error_log && (
                          <div className="text-[11px] text-[#db583b] flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">{camp.error_log}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewCampaign(camp)}
                          className="px-3 py-1.5 bg-white border border-[#dcd9cd] hover:border-[#2947b3] font-semibold flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                        {camp.status !== 'published' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateCampaignStatus(
                                camp.id,
                                camp.status === 'skipped' ? 'scheduled' : 'skipped'
                              );
                              await loadAll();
                            }}
                            className="px-2.5 py-1.5 border border-[#dcd9cd] text-[#626455] hover:text-[#25291f]"
                          >
                            {camp.status === 'skipped' ? 'Resume' : 'Skip'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Payment History & Data Ownership */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Payment History */}
            <div className="lg:col-span-8 bg-[#fffcf5] border border-[#dcd9cd] p-6 space-y-4">
              <h2 className="font-serif text-xl text-[#25291f] border-b border-[#dcd9cd] pb-2">
                Payment & Renewal History ({transactions.length})
              </h2>

              {transactions.length === 0 ? (
                <p className="text-xs text-[#626455]">
                  No Razorpay payment transactions recorded for this account yet.
                </p>
              ) : (
                <>
                  {/* Mobile stacked payment cards */}
                  <div className="space-y-3 sm:hidden">
                    {transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="p-3.5 bg-[#f7f4eb] border border-[#dcd9cd] space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-sm text-[#25291f]">
                            ₹{(tx.amount_paise / 100).toLocaleString('en-IN')}
                          </strong>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 ${
                              tx.status === 'captured'
                                ? 'bg-[#344938] text-white'
                                : tx.status === 'failed'
                                ? 'bg-[#db583b] text-white'
                                : 'bg-[#eeeade] text-[#626455]'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#626455] flex justify-between">
                          <span>{new Date(tx.created_at).toLocaleDateString()}</span>
                          <span className="uppercase">{tx.method || 'Razorpay'}</span>
                        </div>
                        <div className="font-mono text-[10px] text-[#626455] break-all">
                          {tx.razorpay_order_id}
                          {tx.razorpay_payment_id ? ` · ${tx.razorpay_payment_id}` : ''}
                        </div>
                        {tx.failure_reason && (
                          <div className="text-[10px] text-[#db583b]">{tx.failure_reason}</div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Order / Payment ID</th>
                          <th className="py-2 pr-3">Amount</th>
                          <th className="py-2 pr-3">Method</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#dcd9cd]">
                        {transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {new Date(tx.created_at).toLocaleDateString()}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">
                              <div>{tx.razorpay_order_id}</div>
                              {tx.razorpay_payment_id && (
                                <div className="text-[#626455]">{tx.razorpay_payment_id}</div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold">
                              ₹{(tx.amount_paise / 100).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 pr-3 uppercase text-[11px]">{tx.method || '—'}</td>
                            <td className="py-2.5">
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 ${
                                  tx.status === 'captured'
                                    ? 'bg-[#344938] text-white'
                                    : tx.status === 'failed'
                                    ? 'bg-[#db583b] text-white'
                                    : 'bg-[#eeeade] text-[#626455]'
                                }`}
                              >
                                {tx.status}
                              </span>
                              {tx.failure_reason && (
                                <div className="text-[10px] text-[#db583b] mt-0.5">
                                  {tx.failure_reason}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {subscriptions.length > 0 && (
                <div className="pt-2 text-[11px] text-[#626455]">
                  Total subscription records: {subscriptions.length}
                </div>
              )}
            </div>

            {/* Data Privacy & Ownership */}
            <div className="lg:col-span-4 bg-[#fffcf5] border border-[#dcd9cd] p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-[#dcd9cd] pb-2">
                <Shield className="w-4 h-4 text-[#344938]" />
                <h2 className="font-serif text-xl text-[#25291f]">Data Privacy & Ownership</h2>
              </div>
              <p className="text-xs text-[#626455] leading-relaxed">
                All business profiles, brand logos, Razorpay records, and festival campaigns are
                isolated via PostgreSQL Row-Level Security (`auth.uid() = user_id`). Nobody else
                can access your creative assets or customer details.
              </p>
              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={handleExportMyData}
                  disabled={busyAction === 'export_data'}
                  className="w-full py-2.5 px-3 bg-[#f7f4eb] border border-[#dcd9cd] hover:border-[#2947b3] text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export All My Data (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteMyData}
                  disabled={busyAction === 'delete_data'}
                  className="w-full py-2.5 px-3 bg-[#fdf1ed] border border-[#db583b]/50 text-[#db583b] text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete My Workspace Data</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Campaign Preview Modal */}
      {previewCampaign && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#fffcf5] border border-[#dcd9cd] max-w-4xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto shadow-[8px_8px_0_#25291f]">
            <div className="flex items-start justify-between gap-4 border-b border-[#dcd9cd] pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2947b3]">
                  {previewCampaign.festival_name} · {previewCampaign.festival_date}
                </span>
                <h3 className="font-serif text-2xl text-[#25291f]">{previewCampaign.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCampaign(null)}
                className="p-1.5 border border-[#dcd9cd] hover:border-[#25291f]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Visual Creative */}
              <div className="space-y-3">
                <div className="border border-[#dcd9cd] bg-[#f7f4eb] p-2 flex justify-center">
                  <PlanCreativeCanvas
                    business={{
                      businessName: businesses[0]?.business_name || 'Your Business',
                      category: businesses[0]?.category || 'Retail',
                      location: businesses[0]?.location || 'India',
                      products: businesses[0]?.products || '',
                      phone: businesses[0]?.phone || undefined,
                      website: businesses[0]?.website || undefined,
                      logoUrl: businesses[0]?.logo_url || undefined,
                    }}
                    creative={{
                      id: previewCampaign.id,
                      conceptType: 'offer',
                      label: previewCampaign.festival_name,
                      headline: previewCampaign.creative_payload.headline,
                      subheadline: previewCampaign.creative_payload.subheadline,
                      offerBadge: previewCampaign.creative_payload.offerBadge,
                      ctaText: previewCampaign.creative_payload.ctaText,
                      bgGradient: previewCampaign.creative_payload.bgGradient,
                      accentColor: previewCampaign.creative_payload.accentColor,
                      productImage: previewCampaign.creative_payload.productImage || undefined,
                      showLogo: Boolean(businesses[0]?.logo_url),
                      showContactBar: true,
                    }}
                    dimension="square"
                    canvasId={`auto-canvas-${previewCampaign.id}`}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSyncCreativeImage(previewCampaign)}
                    disabled={busyAction === `upload_${previewCampaign.id}`}
                    className="flex-1 py-2 px-3 bg-[#2947b3] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    {busyAction === `upload_${previewCampaign.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Sync PNG for IG Auto-Publish</span>
                  </button>
                  {previewCampaign.creative_image_url && (
                    <a
                      href={previewCampaign.creative_image_url}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2 px-3 border border-[#dcd9cd] text-xs font-semibold flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Cloud URL</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Channel Copy */}
              <div className="space-y-4 text-xs">
                <div className="p-3 bg-[#f7f4eb] border border-[#dcd9cd] space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span>Instagram Caption</span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'ig',
                          `${previewCampaign.caption_instagram}\n\n${previewCampaign.hashtags.join(' ')}`
                        )
                      }
                      className="text-[#2947b3] flex items-center gap-1"
                    >
                      {copiedId === 'ig' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'ig' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="whitespace-pre-line text-[#25291f]">
                    {previewCampaign.caption_instagram}
                  </p>
                  <p className="font-mono text-[10px] text-[#626455]">
                    {previewCampaign.hashtags.join(' ')}
                  </p>
                </div>

                <div className="p-3 bg-[#f7f4eb] border border-[#dcd9cd] space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span>WhatsApp Broadcast</span>
                    <button
                      type="button"
                      onClick={() => copyText('wa', previewCampaign.whatsapp_copy)}
                      className="text-[#2947b3] flex items-center gap-1"
                    >
                      {copiedId === 'wa' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'wa' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="whitespace-pre-line font-mono text-[11px]">
                    {previewCampaign.whatsapp_copy}
                  </p>
                </div>

                <div className="p-3 bg-[#f7f4eb] border border-[#dcd9cd] space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span>Facebook Post</span>
                    <button
                      type="button"
                      onClick={() => copyText('fb', previewCampaign.caption_facebook)}
                      className="text-[#2947b3] flex items-center gap-1"
                    >
                      {copiedId === 'fb' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === 'fb' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="whitespace-pre-line">{previewCampaign.caption_facebook}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
