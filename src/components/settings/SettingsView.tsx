import React, { useState } from 'react';
import {
  Settings,
  Sparkles,
  Database,
  Trash2,
  Check,
  Code,
  Copy,
} from 'lucide-react';
import { aiManager } from '../../services/ai/aiManager';
import { clientStore } from '../../services/storage/clientStore';
import { campaignStore } from '../../services/storage/campaignStore';
import { historyStore } from '../../services/storage/historyStore';
import { AIProviderConfig } from '../../types';
import { refreshSupabaseClient } from '../../services/supabase/client';
import { useAuth } from '../../contexts/AuthContext';

export const SettingsView: React.FC = () => {
  const { refreshAccount, supabaseReady } = useAuth();
  const [config, setConfig] = useState<AIProviderConfig>(aiManager.getConfig());
  const [saved, setSaved] = useState(false);
  const [showSqlSchema, setShowSqlSchema] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Supabase configuration
  const [supabaseUrl, setSupabaseUrl] = useState(
    localStorage.getItem('marketos_supabase_url') || import.meta.env.VITE_SUPABASE_URL || ''
  );
  const [supabaseKey, setSupabaseKey] = useState(
    localStorage.getItem('marketos_supabase_key') || import.meta.env.VITE_SUPABASE_ANON_KEY || ''
  );

  const handleSave = async () => {
    aiManager.setConfig(config);
    if (supabaseUrl.trim()) {
      localStorage.setItem('marketos_supabase_url', supabaseUrl.trim());
    } else {
      localStorage.removeItem('marketos_supabase_url');
    }
    if (supabaseKey.trim()) {
      localStorage.setItem('marketos_supabase_key', supabaseKey.trim());
    } else {
      localStorage.removeItem('marketos_supabase_key');
    }
    refreshSupabaseClient();
    await refreshAccount();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleClearAllData = () => {
    if (confirm('Clear all workspace data (plans, history, cache)? The application will return to a completely empty state.')) {
      historyStore.clearAll();
      clientStore.clearAll();
      campaignStore.clearAll();
      localStorage.removeItem('marketos_supabase_url');
      localStorage.removeItem('marketos_supabase_key');
      window.location.reload();
    }
  };

  const cliSetupCommands = `supabase db push
supabase secrets set RAZORPAY_KEY_ID=rzp_live_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=xxx CRON_SECRET=xxx
supabase functions deploy razorpay-create-order razorpay-verify-payment razorpay-webhook razorpay-cancel-subscription meta-connect run-festival-automation admin-manage`;

  const copySql = () => {
    navigator.clipboard.writeText(cliSetupCommands);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl">
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#111111] flex items-center justify-center text-white shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#111111] tracking-tight">
              Settings & Platform Architecture
            </h2>
            <p className="text-xs text-[#666666] mt-0.5">
              Multi-provider AI configuration, Supabase database synchronization, and data backups.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {saved && (
            <span className="text-xs text-emerald-700 font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Saved!
            </span>
          )}
          <button
            onClick={handleSave}
            className="py-2 px-4 rounded-xl bg-[#111111] hover:bg-[#222222] text-white text-xs font-semibold transition-all shadow-sm"
          >
            Save Settings
          </button>
        </div>
      </div>

      {/* AI Provider Abstraction Configuration */}
      <div className="bg-white border border-[#E5E5E5] rounded-xl p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#111111]" />
          <h3 className="text-sm font-bold text-[#111111] uppercase tracking-wider">
            AI Engine Provider Abstraction
          </h3>
        </div>
        <p className="text-[#666666] leading-relaxed">
          The application uses a flexible provider abstraction. You can run completely offline with the zero-latency Built-in Local Business Intelligence Engine, or plug in your Gemini/OpenAI/Claude API keys.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {[
            {
              id: 'local',
              title: 'Built-in Local Intelligence',
              desc: 'High-fidelity heuristic engine. 0 API key required, zero latency, highly localized for Indian retail.',
            },
            {
              id: 'gemini',
              title: 'Google Gemini (Flash / Pro)',
              desc: 'Direct integration with Gemini 2.0 / 1.5 Flash models via API key.',
            },
            {
              id: 'openai',
              title: 'OpenAI (GPT-4o)',
              desc: 'Provider hook ready for OpenAI GPT-4o enterprise models.',
            },
          ].map((item) => (
            <div
              key={item.id}
              onClick={() => setConfig({ ...config, provider: item.id as AIProviderConfig['provider'] })}
              className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                config.provider === item.id
                  ? 'bg-[#F7F7F7] border-[#111111] text-[#111111] shadow-sm'
                  : 'bg-white border-[#E5E5E5] text-[#666666] hover:text-[#111111] hover:border-[#111111]'
              }`}
            >
              <div>
                <div className="font-bold text-[#111111] flex items-center justify-between mb-1">
                  <span>{item.title}</span>
                  {config.provider === item.id && (
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                  )}
                </div>
                <p className="text-[11px] text-[#666666] leading-relaxed">{item.desc}</p>
              </div>
              <span className="text-[10px] uppercase font-bold text-[#111111] mt-2 block">
                {config.provider === item.id ? 'Active Provider' : 'Select'}
              </span>
            </div>
          ))}
        </div>

        {config.provider === 'gemini' && (
          <div className="p-4 bg-[#F7F7F7] rounded-xl border border-[#E5E5E5] space-y-3 pt-3">
            <div>
              <label className="block text-[#666666] font-medium mb-1">
                Google Gemini API Key
              </label>
              <input
                type="password"
                placeholder="AIzaSy..."
                value={config.apiKey || ''}
                onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                className="w-full bg-white border border-[#E5E5E5] rounded-lg p-2.5 text-[#111111] font-mono text-xs focus:outline-none focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-[#666666] font-medium mb-1">Model Name</label>
              <select
                value={config.modelName || 'gemini-1.5-flash'}
                onChange={(e) => setConfig({ ...config, modelName: e.target.value })}
                className="w-full bg-white border border-[#E5E5E5] rounded-lg p-2.5 text-[#111111] text-xs focus:outline-none focus:border-[#111111]"
              >
                <option value="gemini-1.5-flash">gemini-1.5-flash (Fast & Recommended)</option>
                <option value="gemini-1.5-pro">gemini-1.5-pro (Deep reasoning)</option>
                <option value="gemini-2.0-flash-exp">gemini-2.0-flash-exp</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Supabase Database Architecture */}
      <div className="bg-white border border-[#E5E5E5] rounded-xl p-6 space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#111111]" />
            <h3 className="text-sm font-bold text-[#111111] uppercase tracking-wider">
              Supabase PostgreSQL Database & Auth Connector
            </h3>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 uppercase ${
                supabaseReady ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {supabaseReady ? 'Connected' : 'Not Configured'}
            </span>
          </div>
          <button
            onClick={() => setShowSqlSchema(!showSqlSchema)}
            className="text-xs text-[#111111] hover:underline font-semibold flex items-center gap-1"
          >
            <Code className="w-3.5 h-3.5" />
            <span>{showSqlSchema ? 'Hide SQL Schema' : 'View SQL Schema'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[#999999] font-medium mb-1">Supabase Project URL</label>
            <input
              type="text"
              placeholder="https://your-project.supabase.co"
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              className="w-full bg-[#F7F7F7] border border-[#E5E5E5] rounded-xl p-2.5 text-[#111111] font-mono text-xs focus:outline-none focus:border-[#111111]"
            />
          </div>
          <div>
            <label className="block text-[#999999] font-medium mb-1">Supabase Anon Key</label>
            <input
              type="password"
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              value={supabaseKey}
              onChange={(e) => setSupabaseKey(e.target.value)}
              className="w-full bg-[#F7F7F7] border border-[#E5E5E5] rounded-xl p-2.5 text-[#111111] font-mono text-xs focus:outline-none focus:border-[#111111]"
            />
          </div>
        </div>

        {showSqlSchema && (
          <div className="p-4 bg-[#F7F7F7] rounded-xl border border-[#E5E5E5] space-y-3">
            <div className="text-[11px] text-[#666666] space-y-1">
              <div className="font-semibold text-[#111111]">Production Supabase Setup Checklist:</div>
              <div>1. Enable <strong>Google Provider</strong> in Supabase Dashboard → Authentication → Providers.</div>
              <div>2. Run <code>supabase/migrations/001_marketos_full_schema.sql</code> in Supabase SQL Editor.</div>
              <div>3. Deploy Edge Functions &amp; set secrets: <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, <code>RAZORPAY_WEBHOOK_SECRET</code>, <code>CRON_SECRET</code>, <code>META_APP_ID</code>, <code>META_APP_SECRET</code>.</div>
              <div>4. Schedule hourly automation using <code>supabase/migrations/002_cron_schedule.sql</code>.</div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E5]">
              <span className="text-[10px] font-mono uppercase text-[#999999]">
                CLI Deployment Reference
              </span>
              <button
                onClick={copySql}
                className="text-xs text-[#111111] hover:underline flex items-center gap-1 font-semibold"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied' : 'Copy CLI Commands'}</span>
              </button>
            </div>
            <pre className="p-3 bg-white rounded-lg text-[#111111] font-mono text-[10px] overflow-x-auto max-h-56 leading-relaxed border border-[#E5E5E5]">
              {cliSetupCommands}
            </pre>
          </div>
        )}
      </div>

      {/* Clear Workspace Data (Clean State) */}
      <div className="bg-white border border-[#E5E5E5] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
        <div>
          <h4 className="font-bold text-[#111111] text-sm">Clear All Workspace Data</h4>
          <p className="text-[#666666] mt-0.5">
            Removes all locally stored clients, campaigns, and content to reset MarketOS into a completely clean, empty state.
          </p>
        </div>

        <button
          onClick={handleClearAllData}
          className="py-2 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 shadow-xs"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Workspace Data</span>
        </button>
      </div>
    </div>
  );
};
