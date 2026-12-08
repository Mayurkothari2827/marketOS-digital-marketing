import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CreditCard,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  AdminOverviewData,
  adminUpdateCampaignStatus,
  adminUpdateSubscription,
  adminUpdateUserRole,
  adminUpsertFestival,
  fetchAdminOverview,
} from '../../services/platform/adminService';
import { triggerFestivalAutomation } from '../../services/platform/automationService';
import { FestivalRecord, SubscriptionRecord } from '../../types/platform';

export const AdminDashboard: React.FC = () => {
  const { user, profile } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'users' | 'payments' | 'festivals' | 'campaigns'>('users');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [newFest, setNewFest] = useState({
    name: '',
    date: '',
    category: 'Major Festival' as FestivalRecord['category'],
    lead_days: 5,
    default_hook: '',
  });

  const load = useCallback(async () => {
    if (!user || profile?.role !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const overview = await fetchAdminOverview();
      setData(overview);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load admin overview');
    } finally {
      setLoading(false);
    }
  }, [user, profile?.role]);

  useEffect(() => {
    load();
  }, [load]);

  if (!user || profile?.role !== 'admin') {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <div className="bg-[#fffcf5] border border-[#dcd9cd] border-t-[3px] border-t-[#db583b] p-8 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-[#db583b] mx-auto" />
          <h2 className="font-serif text-2xl text-[#25291f]">Admin Access Required</h2>
          <p className="text-xs text-[#626455]">
            Only accounts with `role = &apos;admin&apos;` in `public.profiles` can access
            subscription, payment, and festival automation controls.
          </p>
        </div>
      </div>
    );
  }

  const handleRunAutomation = async () => {
    setBusy('run_all');
    setMessage(null);
    try {
      const res = await triggerFestivalAutomation();
      await load();
      setMessage(
        `Automation run complete: ${res?.generatedCount ?? 0} generated, ${res?.publishedCount ?? 0} published, ${res?.failedCount ?? 0} failed.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Automation trigger failed');
    } finally {
      setBusy(null);
    }
  };

  const handleRetryCampaign = async (campaignId: string) => {
    setBusy(`retry_${campaignId}`);
    try {
      await triggerFestivalAutomation({ campaignId });
      await load();
      setMessage('Campaign publish retry executed.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusy(null);
    }
  };

  const handleAddFestival = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('add_fest');
    try {
      await adminUpsertFestival(newFest);
      setNewFest({
        name: '',
        date: '',
        category: 'Major Festival',
        lead_days: 5,
        default_hook: '',
      });
      await load();
      setMessage('Festival added to calendar.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to save festival');
    } finally {
      setBusy(null);
    }
  };

  const activeSubs = (data?.subscriptions || []).filter((s) => s.status === 'active').length;
  const failedCampaigns = (data?.campaigns || []).filter((c) => c.status === 'failed').length;
  const capturedRevenueInr = (data?.payments || [])
    .filter((p) => p.status === 'captured')
    .reduce((acc, p) => acc + p.amount_paise / 100, 0);

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 space-y-6 pb-16">
      <div className="bg-[#fffcf5] border border-[#dcd9cd] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="studio-eyebrow">
            <span /> ADMIN OPERATIONS CONSOLE
          </div>
          <h1 className="font-serif text-3xl text-[#25291f] mt-1">
            Platform Subscriptions & Automation Control
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="px-3 py-2 border border-[#dcd9cd] bg-white text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleRunAutomation}
            disabled={busy === 'run_all'}
            className="px-4 py-2 bg-[#2947b3] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {busy === 'run_all' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>Run Festival Automation Now</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-[#f7f4eb] border border-[#2947b3] text-xs text-[#25291f]">
          {message}
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#fffcf5] border border-[#dcd9cd] p-4">
          <span className="text-[10px] uppercase font-bold text-[#626455]">Total Users</span>
          <div className="font-serif text-3xl text-[#25291f] mt-1">
            {data?.profiles.length || 0}
          </div>
        </div>
        <div className="bg-[#fffcf5] border border-[#dcd9cd] p-4">
          <span className="text-[10px] uppercase font-bold text-[#626455]">Active Plans</span>
          <div className="font-serif text-3xl text-[#2947b3] mt-1">{activeSubs}</div>
        </div>
        <div className="bg-[#fffcf5] border border-[#dcd9cd] p-4">
          <span className="text-[10px] uppercase font-bold text-[#626455]">Captured Revenue</span>
          <div className="font-serif text-3xl text-[#344938] mt-1">
            ₹{capturedRevenueInr.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-[#fffcf5] border border-[#dcd9cd] p-4">
          <span className="text-[10px] uppercase font-bold text-[#626455]">Failed Campaigns</span>
          <div className="font-serif text-3xl text-[#db583b] mt-1">{failedCampaigns}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#dcd9cd] pb-2">
        {[
          { id: 'users', label: 'Users & Subscriptions', icon: Users },
          { id: 'payments', label: 'Payments Ledger', icon: CreditCard },
          { id: 'festivals', label: 'Festival Calendar', icon: Calendar },
          { id: 'campaigns', label: 'Automation & Logs', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 text-xs font-semibold flex items-center gap-1.5 ${
                tab === t.id
                  ? 'bg-[#2947b3] text-white'
                  : 'bg-[#fffcf5] border border-[#dcd9cd] text-[#626455]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="p-10 text-center text-xs text-[#626455]">Loading console data...</div>
      ) : (
        <>
          {tab === 'users' && (
            <div className="space-y-6">
              <div className="bg-[#fffcf5] border border-[#dcd9cd] p-5 overflow-x-auto">
                <h2 className="font-serif text-xl mb-3">Subscriptions</h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Plan</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Expiry</th>
                      <th className="py-2">Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dcd9cd]">
                    {(data?.subscriptions || []).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold">{s.profiles?.full_name || 'User'}</div>
                          <div className="text-[11px] text-[#626455]">{s.profiles?.email}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-semibold">{s.plan_code}</td>
                        <td className="py-2.5 pr-3">
                          <select
                            value={s.status}
                            onChange={async (e) => {
                              await adminUpdateSubscription({
                                subscriptionId: s.id,
                                status: e.target.value as SubscriptionRecord['status'],
                              });
                              await load();
                            }}
                            className="bg-[#f7f4eb] border border-[#dcd9cd] px-2 py-1 text-xs"
                          >
                            {['pending', 'active', 'past_due', 'cancelled', 'expired'].map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-3">
                          {s.current_end ? new Date(s.current_end).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateSubscription({
                                subscriptionId: s.id,
                                status: 'active',
                                extendDays: 30,
                              });
                              await load();
                            }}
                            className="px-2.5 py-1 bg-[#2947b3] text-white text-[11px] font-semibold"
                          >
                            +30 Days
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-[#fffcf5] border border-[#dcd9cd] p-5 overflow-x-auto">
                <h2 className="font-serif text-xl mb-3">Registered Users</h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                      <th className="py-2 pr-3">Name & Email</th>
                      <th className="py-2 pr-3">Joined</th>
                      <th className="py-2">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dcd9cd]">
                    {(data?.profiles || []).map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3">
                          <span className="font-semibold">{p.full_name || '—'}</span> · {p.email}
                        </td>
                        <td className="py-2 pr-3">
                          {new Date(p.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-2">
                          <select
                            value={p.role}
                            onChange={async (e) => {
                              await adminUpdateUserRole(
                                p.id,
                                e.target.value as 'customer' | 'admin'
                              );
                              await load();
                            }}
                            className="bg-[#f7f4eb] border border-[#dcd9cd] px-2 py-1 text-xs"
                          >
                            <option value="customer">customer</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="bg-[#fffcf5] border border-[#dcd9cd] p-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Razorpay Order / Payment</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dcd9cd]">
                  {(data?.payments || []).map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 pr-3">{tx.profiles?.email || tx.user_id}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">
                        {tx.razorpay_order_id}
                        {tx.razorpay_payment_id ? ` / ${tx.razorpay_payment_id}` : ''}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        ₹{(tx.amount_paise / 100).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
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
                          <div className="text-[10px] text-[#db583b]">{tx.failure_reason}</div>
                        )}
                      </td>
                      <td className="py-2.5">{new Date(tx.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'festivals' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleAddFestival}
                className="lg:col-span-4 bg-[#fffcf5] border border-[#dcd9cd] p-5 space-y-3 text-xs"
              >
                <h2 className="font-serif text-xl">Add Festival / Event</h2>
                <input
                  required
                  value={newFest.name}
                  onChange={(e) => setNewFest({ ...newFest, name: e.target.value })}
                  placeholder="Festival Name (e.g. Teej Utsav)"
                  className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                />
                <input
                  required
                  type="date"
                  value={newFest.date}
                  onChange={(e) => setNewFest({ ...newFest, date: e.target.value })}
                  className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                />
                <select
                  value={newFest.category}
                  onChange={(e) =>
                    setNewFest({
                      ...newFest,
                      category: e.target.value as FestivalRecord['category'],
                    })
                  }
                  className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                >
                  <option value="Major Festival">Major Festival</option>
                  <option value="Regional Festival">Regional Festival</option>
                  <option value="National Day">National Day</option>
                  <option value="Shopping Event">Shopping Event</option>
                  <option value="Seasonal">Seasonal</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newFest.lead_days}
                  onChange={(e) => setNewFest({ ...newFest, lead_days: Number(e.target.value) })}
                  placeholder="Lead days before festival"
                  className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                />
                <textarea
                  rows={2}
                  value={newFest.default_hook}
                  onChange={(e) => setNewFest({ ...newFest, default_hook: e.target.value })}
                  placeholder="Default festive marketing hook..."
                  className="w-full bg-[#f7f4eb] border border-[#dcd9cd] px-3 py-2"
                />
                <button
                  type="submit"
                  disabled={busy === 'add_fest'}
                  className="w-full py-2.5 bg-[#2947b3] text-white font-semibold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Festival</span>
                </button>
              </form>

              <div className="lg:col-span-8 bg-[#fffcf5] border border-[#dcd9cd] p-5 overflow-x-auto">
                <h2 className="font-serif text-xl mb-3">
                  Indian Festival Calendar ({data?.festivals.length || 0})
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                      <th className="py-2 pr-3">Festival</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Lead</th>
                      <th className="py-2">Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dcd9cd]">
                    {(data?.festivals || []).map((f) => (
                      <tr key={f.id}>
                        <td className="py-2 pr-3 font-semibold">{f.name}</td>
                        <td className="py-2 pr-3 font-mono">{f.date}</td>
                        <td className="py-2 pr-3">{f.category}</td>
                        <td className="py-2 pr-3">{f.lead_days}d</td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpsertFestival({ ...f, is_active: !f.is_active });
                              await load();
                            }}
                            className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                              f.is_active
                                ? 'bg-[#344938] text-white'
                                : 'bg-[#eeeade] text-[#626455]'
                            }`}
                          >
                            {f.is_active ? 'Active' : 'Paused'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'campaigns' && (
            <div className="space-y-6">
              <div className="bg-[#fffcf5] border border-[#dcd9cd] p-5 overflow-x-auto">
                <h2 className="font-serif text-xl mb-3">
                  Automated Campaigns ({data?.campaigns.length || 0})
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#dcd9cd] text-[10px] uppercase text-[#626455]">
                      <th className="py-2 pr-3">Business</th>
                      <th className="py-2 pr-3">Festival</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Error / Retries</th>
                      <th className="py-2">Troubleshoot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dcd9cd]">
                    {(data?.campaigns || []).map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold">
                            {c.business_profiles?.business_name || '—'}
                          </div>
                          <div className="text-[11px] text-[#626455]">{c.profiles?.email}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div>{c.festival_name}</div>
                          <div className="text-[11px] text-[#626455]">{c.festival_date}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                              c.status === 'published'
                                ? 'bg-[#344938] text-white'
                                : c.status === 'failed'
                                ? 'bg-[#db583b] text-white'
                                : 'bg-[#2947b3] text-white'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 max-w-xs">
                          {c.error_log ? (
                            <div className="text-[11px] text-[#db583b] flex items-start gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>
                                {c.error_log} (retries: {c.retry_count})
                              </span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy === `retry_${c.id}`}
                            onClick={() => handleRetryCampaign(c.id)}
                            className="px-2.5 py-1 bg-[#2947b3] text-white text-[11px] font-semibold"
                          >
                            {busy === `retry_${c.id}` ? 'Retrying...' : 'Retry Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminUpdateCampaignStatus(c.id, 'scheduled');
                              await load();
                            }}
                            className="px-2 py-1 border border-[#dcd9cd] text-[11px]"
                          >
                            Reset
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-[#fffcf5] border border-[#dcd9cd] p-5">
                <h2 className="font-serif text-xl mb-3">Recent Automation Execution Logs</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto font-mono text-[11px]">
                  {(data?.logs || []).map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 bg-[#f7f4eb] border border-[#dcd9cd] flex items-start justify-between gap-3"
                    >
                      <div>
                        <span
                          className={`font-bold uppercase mr-2 ${
                            log.level === 'error'
                              ? 'text-[#db583b]'
                              : log.level === 'warn'
                              ? 'text-[#b45309]'
                              : 'text-[#344938]'
                          }`}
                        >
                          [{log.job_type}]
                        </span>
                        <span>{log.message}</span>
                      </div>
                      <span className="text-[#626455] shrink-0">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
