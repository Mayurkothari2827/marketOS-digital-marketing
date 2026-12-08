import React, { useState, useEffect } from 'react';
import {
  Clock,
  Settings,
  Plus,
  Layers,
  CalendarClock,
  CreditCard,
  Shield,
  LogOut,
  LogIn,
} from 'lucide-react';
import { BusinessInputForm } from './components/marketing/BusinessInputForm';
import { MarketingPlanView } from './components/marketing/MarketingPlanView';
import { PlanHistoryView } from './components/marketing/PlanHistoryView';
import { SettingsView } from './components/settings/SettingsView';
import { AutomationDashboard } from './components/dashboard/AutomationDashboard';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { PricingSection } from './components/pricing/PricingSection';
import { BusinessInput, MarketingPlan } from './types/marketingPlan';
import { generateMarketingPlan } from './services/ai/marketingPlanGenerator';
import { historyStore } from './services/storage/historyStore';
import { useAuth } from './contexts/AuthContext';
import { fetchUserCloudPlans, syncPlanToCloud } from './services/platform/automationService';

type ActiveTab = 'new' | 'plan' | 'automation' | 'pricing' | 'history' | 'admin' | 'settings';

export function App() {
  const {
    user,
    profile,
    activeSubscription,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('new');
  const [currentPlan, setCurrentPlan] = useState<MarketingPlan | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [historyCount, setHistoryCount] = useState(historyStore.getPlans().length);

  useEffect(() => {
    setHistoryCount(historyStore.getPlans().length);
  }, [activeTab, currentPlan]);

  // Sync cloud plans for signed-in user into local cache cleanly
  useEffect(() => {
    if (!user) return;
    fetchUserCloudPlans(user.id)
      .then((cloudPlans) => {
        cloudPlans.forEach((p) => historyStore.savePlan(p));
        setHistoryCount(historyStore.getPlans().length);
      })
      .catch(() => {});
  }, [user]);

  const handleGenerate = async (input: BusinessInput) => {
    setIsGenerating(true);
    try {
      const plan = await generateMarketingPlan(input);
      historyStore.savePlan(plan);
      if (user) {
        await syncPlanToCloud(user.id, plan).catch(() => {});
      }
      setCurrentPlan(plan);
      setActiveTab('plan');
      setHistoryCount(historyStore.getPlans().length);
    } catch (err) {
      console.error('Failed to generate marketing plan', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectPlanFromHistory = (plan: MarketingPlan) => {
    setCurrentPlan(plan);
    setActiveTab('plan');
  };

  const handleNewPlan = () => {
    setCurrentPlan(null);
    setActiveTab('new');
  };

  return (
    <div className="market-studio min-h-screen flex flex-col font-sans">
      {/* Top Header Navigation */}
      <header className="studio-header sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-20 py-2.5 md:py-0 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 sm:gap-3">
          {/* Brand Logo */}
          <button
            type="button"
            aria-label="MarketOS home"
            onClick={handleNewPlan}
            className="flex items-center gap-2.5 cursor-pointer select-none group shrink-0 order-1"
          >
            <div className="w-8 h-8 rounded-xl bg-[#111111] flex items-center justify-center text-white font-extrabold text-sm shadow-xs group-hover:bg-[#222222] transition-colors">
              m<span className="logo-dot">✳</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold tracking-tight text-base text-[#111111]">
                  MarketOS
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#F7F7F7] text-[#666666] border border-[#E5E5E5] hidden lg:inline">
                  THE MARKETING ATELIER
                </span>
              </div>
            </div>
          </button>

          {/* Navigation Links */}
          <nav className="order-3 md:order-2 w-full md:w-auto flex items-center gap-1 pt-1.5 md:pt-0 border-t border-[#dcd9cd]/60 md:border-t-0">
            <button
              type="button"
              onClick={handleNewPlan}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                activeTab === 'new' || (activeTab === 'plan' && !currentPlan)
                  ? 'bg-[#111111] text-white shadow-xs'
                  : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
              }`}
            >
              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>New Plan</span>
            </button>

            {currentPlan && (
              <button
                type="button"
                onClick={() => setActiveTab('plan')}
                className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === 'plan'
                    ? 'bg-[#111111] text-white shadow-xs'
                    : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
                }`}
              >
                <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate max-w-[85px] sm:max-w-[110px]">
                  {currentPlan.businessInput.businessName}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('automation')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                activeTab === 'automation'
                  ? 'bg-[#111111] text-white shadow-xs'
                  : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
              }`}
            >
              <CalendarClock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Automation</span>
              {activeSubscription?.status === 'active' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Active Subscription" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pricing')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                activeTab === 'pricing'
                  ? 'bg-[#111111] text-white shadow-xs'
                  : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
              }`}
            >
              <CreditCard className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Pricing</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-[#111111] text-white shadow-xs'
                  : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
              }`}
            >
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>History</span>
              {historyCount > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    activeTab === 'history'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#F7F7F7] text-[#666666] border border-[#E5E5E5]'
                  }`}
                >
                  {historyCount}
                </span>
              )}
            </button>

            {profile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all whitespace-nowrap ${
                  activeTab === 'admin'
                    ? 'bg-[#111111] text-white shadow-xs'
                    : 'text-[#db583b] hover:bg-[#F7F7F7]'
                }`}
              >
                <Shield className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`p-1.5 sm:p-2 rounded-xl text-xs transition-all shrink-0 ${
                activeTab === 'settings'
                  ? 'bg-[#111111] text-white shadow-xs'
                  : 'text-[#666666] hover:text-[#111111] hover:bg-[#F7F7F7]'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </nav>

          {/* Auth Controls */}
          <div className="flex items-center gap-2 shrink-0 order-2 md:order-3">
            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('automation')}
                  className="flex items-center gap-2 px-2.5 py-1.5 border border-[#dcd9cd] bg-[#fffcf5] text-xs font-semibold text-[#25291f] hover:border-[#2947b3]"
                >
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={profile.full_name || 'User'}
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-[#2947b3] text-white text-[10px] flex items-center justify-center">
                      {(profile?.full_name || user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden md:inline max-w-[110px] truncate">
                    {profile?.full_name || user.email}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={signOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-2 border border-[#dcd9cd] bg-white text-[#626455] hover:text-[#db583b]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-[#2947b3] hover:bg-[#203991] text-white text-[11px] sm:text-xs font-semibold whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Google Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="bg-[#fdf1ed] border-b border-[#db583b] px-6 py-3 text-xs text-[#25291f] flex items-center justify-between gap-4">
          <span>{authError}</span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setActiveTab('settings');
              }}
              className="underline font-semibold text-[#2947b3]"
            >
              Open Settings
            </button>
            <button type="button" onClick={clearAuthError} className="font-bold">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main View Area */}
      <main className="flex-1">
        {activeTab === 'new' && (
          <BusinessInputForm
            onGenerate={handleGenerate}
            isGenerating={isGenerating}
            onOpenSettings={() => setActiveTab('settings')}
            onSubscriptionActivated={() => setActiveTab('automation')}
          />
        )}

        {activeTab === 'plan' && currentPlan && (
          <MarketingPlanView plan={currentPlan} onNewPlan={handleNewPlan} />
        )}

        {activeTab === 'automation' && (
          <AutomationDashboard
            onGoToPricing={() => setActiveTab('pricing')}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'pricing' && (
          <div className="studio-page">
            <PricingSection
              onOpenSettings={() => setActiveTab('settings')}
              onSubscriptionActivated={() => setActiveTab('automation')}
            />
          </div>
        )}

        {activeTab === 'history' && (
          <PlanHistoryView
            onSelectPlan={handleSelectPlanFromHistory}
            onNewPlan={handleNewPlan}
          />
        )}

        {activeTab === 'admin' && <AdminDashboard />}

        {activeTab === 'settings' && (
          <div className="max-w-4xl mx-auto py-8 px-4">
            <SettingsView />
          </div>
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="studio-footer">
        MarketOS © 2026 — Built for the wonderfully independent. ✳ Make your mark.
      </footer>
    </div>
  );
}

export default App;
