import { useEffect, useState } from 'react';
import {
  Users,
  CheckSquare,
  ShieldCheck,
  Bell,
  Activity,
  Flag,
  Settings,
  Ban,
  CheckCircle,
  Plus,
  Trash2,
  Send,
  Loader2,
  Mail,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import api from '../services/api';
import { ErrorState, LoadingSpinner } from '../components/ui/Common';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';

function AdminChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-line rounded-xl px-3 py-2 shadow-lift text-xs">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-muted">
          <span className="capitalize">{entry.dataKey}</span>
          <strong className="text-ink tabular-nums">{entry.value}</strong>
        </p>
      ))}
    </div>
  );
}

export default function AdminPage() {
  const toast = useToast();
  const { theme } = useTheme();
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [activities, setActivities] = useState([]);
  const [notifMonitor, setNotifMonitor] = useState(null);
  const [categories, setCategories] = useState([]);
  const [reports, setReports] = useState([]);
  const [settings, setSettings] = useState(null);
  const [newCat, setNewCat] = useState({ name: '', color: '#B85526' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Admin Test Notification & Email Sender state
  const [testTargetMode, setTestTargetMode] = useState('self'); // 'self' | 'user' | 'email'
  const [testUserId, setTestUserId] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [testChannels, setTestChannels] = useState(['in_app', 'email']);
  const [testTitle, setTestTitle] = useState('Elvory Admin Test Dispatch');
  const [testMessage, setTestMessage] = useState('Verifying Elvory notification and email delivery channels.');
  const [testSending, setTestSending] = useState(false);
  const [testLogs, setTestLogs] = useState(null);

  const loadAll = async () => {
    setError('');
    try {
      const [ov, usr, act, notf, cats, reps, sets] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/users', { params: { limit: 50 } }),
        api.get('/admin/activity', { params: { limit: 40 } }),
        api.get('/admin/notifications'),
        api.get('/admin/categories'),
        api.get('/admin/reports'),
        api.get('/admin/settings'),
      ]);
      setOverview(ov.data);
      setUsers(usr.data.users || []);
      setActivities(act.data.activities || []);
      setNotifMonitor(notf.data);
      setCategories(cats.data.categories || []);
      setReports(reps.data.reports || []);
      setSettings(sets.data.settings);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load admin console';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      await api.patch(`/admin/users/${u._id}/status`, {
        status: nextStatus,
        reason: nextStatus === 'suspended' ? 'Suspended by administrator' : '',
      });
      toast.success(`User ${nextStatus}`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Operation failed');
    }
  };

  const handleCreateGlobalCat = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/categories', newCat);
      setNewCat({ name: '', color: '#B85526' });
      toast.success('Global category created');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    }
  };

  const handleDeleteGlobalCat = async (id) => {
    await api.delete(`/admin/categories/${id}`);
    loadAll();
  };

  const handleResolveReport = async (id, status) => {
    await api.patch(`/admin/reports/${id}`, { status });
    toast.success(`Report marked as ${status}`);
    loadAll();
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Permanently delete @${u.username} and all their data from the database?`)) {
      return;
    }
    try {
      await api.delete(`/admin/users/${u._id}`);
      toast.success(`Deleted @${u.username} from database`);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete user failed');
    }
  };

  const handleDeleteReport = async (id, deleteTarget = false) => {
    const msg = deleteTarget
      ? 'Permanently delete the reported content AND this report from the database?'
      : 'Permanently delete this report from the database?';
    if (!window.confirm(msg)) return;
    try {
      await api.delete(`/admin/reports/${id}`, {
        params: deleteTarget ? { deleteTarget: 'true' } : undefined,
      });
      toast.success(deleteTarget ? 'Reported content & report deleted' : 'Report deleted');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete report failed');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.patch('/admin/settings', settings);
      toast.success('Application settings saved');
    } catch {
      toast.error('Failed to save settings');
    }
  };

  const handleSendAdminTest = async (e) => {
    e.preventDefault();
    setTestSending(true);
    setTestLogs(null);
    try {
      const payload = {
        channels: testTargetMode === 'email' ? ['email'] : testChannels,
        title: testTitle,
        message: testMessage,
      };
      if (testTargetMode === 'user' && testUserId) payload.userId = testUserId;
      if (testTargetMode === 'email' && testEmail) payload.targetEmail = testEmail;

      const { data } = await api.post('/admin/notifications/test', payload);
      setTestLogs(data.logs || []);
      toast.success('Admin test dispatch processed');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Test dispatch failed');
    } finally {
      setTestSending(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading Administrator Console..." />;
  if (error) return <ErrorState title="Admin console unavailable" description={error} onRetry={loadAll} />;

  const stats = overview?.stats || {};
  const createdColor = theme === 'dark' ? '#D97D48' : '#B85526';
  const completedColor = theme === 'dark' ? '#C8976B' : '#8A5C3A';
  const axisColor = theme === 'dark' ? '#9C9EA6' : '#5C6069';
  const gridColor = theme === 'dark' ? '#2E3037' : '#D6D8DD';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          Administrator Console
        </h1>
        <p className="text-sm text-muted mt-1">
          Single-admin platform governance, analytics, and system settings.
        </p>
      </div>

      {/* Scrollable Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { key: 'overview', label: 'Analytics', icon: CheckSquare },
          { key: 'users', label: 'Users', icon: Users },
          { key: 'activity', label: 'Platform Activity', icon: Activity },
          { key: 'notifications', label: 'Notification Delivery', icon: Bell },
          { key: 'categories', label: 'Global Categories', icon: Plus },
          { key: 'reports', label: `Reports (${stats.openReports || 0})`, icon: Flag },
          { key: 'settings', label: 'App Settings', icon: Settings },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === t.key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card border border-line text-muted hover:text-ink hover:bg-subtle'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 min-[350px]:grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
            {[
              { label: 'Registered Users', value: stats.totalUsers ?? 0 },
              { label: 'Active Users (7d)', value: stats.activeUsers ?? 0 },
              { label: 'Suspended Users', value: stats.suspendedUsers ?? 0 },
              { label: 'Total Tasks', value: stats.totalTasks ?? 0 },
              { label: 'Completed Tasks', value: stats.completedTasks ?? 0 },
              { label: 'Personal vs Group', value: `${stats.personalTasks ?? 0} / ${stats.groupTasks ?? 0}` },
              { label: 'Total Groups', value: stats.totalGroups ?? 0 },
              { label: 'Open Reports', value: stats.openReports ?? 0 },
            ].map((c) => (
              <div key={c.label} className="tf-card p-4">
                <p className="text-xs text-muted font-medium">{c.label}</p>
                <p className="font-display text-2xl font-bold mt-1.5 text-ink tabular-nums">{c.value}</p>
              </div>
            ))}
          </div>

          <div className="tf-card p-5 sm:p-6">
            <h2 className="font-display font-bold text-base text-ink mb-4">
              7-Day Platform Task Trend
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overview?.recentTrend || []} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="_id" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                  <Tooltip content={<AdminChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="created"
                    stroke={createdColor}
                    strokeWidth={2}
                    fill={createdColor}
                    fillOpacity={0.2}
                  />
                  <Area
                    type="monotone"
                    dataKey="completed"
                    stroke={completedColor}
                    strokeWidth={2}
                    fill={completedColor}
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="tf-card overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-elevated text-xs uppercase text-muted border-b border-line">
                <tr>
                  <th className="text-left px-5 py-3.5 font-semibold">User</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Role</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Status</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Joined</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-elevated/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-ink">{u.name}</p>
                      <p className="text-xs text-muted">
                        @{u.username} • {u.email}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 capitalize text-ink">{u.role}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          u.status === 'active'
                            ? 'bg-primary-soft text-primary'
                            : 'bg-warning-soft text-warning'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted tabular-nums">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {u.role !== 'admin' && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                              u.status === 'active'
                                ? 'bg-warning-soft text-warning hover:bg-warning hover:text-white'
                                : 'bg-primary-soft text-primary hover:bg-primary hover:text-primary-foreground'
                            }`}
                          >
                            {u.status === 'active' ? (
                              <>
                                <Ban className="w-3.5 h-3.5" /> Suspend
                              </>
                            ) : (
                              <>
                                <CheckCircle className="w-3.5 h-3.5" /> Reactivate
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            aria-label={`Delete ${u.username}`}
                            title="Delete user and all data from DB"
                            className="p-1.5 rounded-xl text-muted hover:text-warning hover:bg-warning-soft transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile User Cards */}
          <div className="md:hidden divide-y divide-line">
            {users.map((u) => (
              <div key={u._id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-ink truncate">{u.name}</p>
                    <p className="text-xs text-muted truncate">
                      @{u.username} • {u.email}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize shrink-0 ${
                      u.status === 'active'
                        ? 'bg-primary-soft text-primary'
                        : 'bg-warning-soft text-warning'
                    }`}
                  >
                    {u.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    Role: <strong className="capitalize text-ink">{u.role}</strong> • Joined{' '}
                    {new Date(u.createdAt).toLocaleDateString()}
                  </span>
                  {u.role !== 'admin' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                          u.status === 'active'
                            ? 'bg-warning-soft text-warning'
                            : 'bg-primary-soft text-primary'
                        }`}
                      >
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        aria-label={`Delete ${u.username}`}
                        className="p-1 rounded-lg text-warning hover:bg-warning-soft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="tf-card p-5 space-y-3">
          {activities.map((a) => (
            <div
              key={a._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm border-b border-line pb-2.5 last:border-0 last:pb-0"
            >
              <span className="text-ink">{a.description}</span>
              <span className="text-xs text-muted shrink-0">
                {new Date(a.occurredAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-6">
          {/* Admin-Only Test Mail & Notification Dispatcher */}
          <form onSubmit={handleSendAdminTest} className="tf-card p-5 space-y-4 border-accent/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
                  <Send className="w-4 h-4 text-primary" /> Test Email &amp; Notification Dispatcher
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Exclusive administrator tool to send test emails and multi-channel notifications.
                </p>
              </div>
              <span className="self-start sm:self-auto px-2.5 py-1 rounded-full text-[11px] font-semibold bg-accent-soft text-accent">
                Admin Only
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { key: 'self', label: 'Send to My Admin Account' },
                { key: 'user', label: 'Send to Specific User' },
                { key: 'email', label: 'Direct Test Email Address' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setTestTargetMode(m.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors text-center ${
                    testTargetMode === m.key
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-elevated border-line text-muted hover:text-ink'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {testTargetMode === 'user' && (
              <div>
                <label htmlFor="admin-test-user" className="tf-label">
                  Select Target User
                </label>
                <select
                  id="admin-test-user"
                  required
                  value={testUserId}
                  onChange={(e) => setTestUserId(e.target.value)}
                  className="tf-select w-full"
                >
                  <option value="">Choose a user...</option>
                  {users
                    .filter((u) => u.status === 'active')
                    .map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.name} (@{u.username} — {u.email})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {testTargetMode === 'email' && (
              <div>
                <label htmlFor="admin-test-email" className="tf-label">
                  Recipient Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-test-email"
                    type="email"
                    required
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="recipient@example.com"
                    className="tf-input pl-10"
                  />
                </div>
              </div>
            )}

            {testTargetMode !== 'email' && (
              <div>
                <span className="tf-label">Channels</span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: 'in_app', label: 'IN-APP' },
                    { key: 'email', label: 'EMAIL (SMTP)' },
                    { key: 'push', label: 'PUSH (FCM)' },
                  ].map((ch) => {
                    const active = testChannels.includes(ch.key);
                    return (
                      <button
                        key={ch.key}
                        type="button"
                        onClick={() =>
                          setTestChannels((prev) =>
                            active ? prev.filter((c) => c !== ch.key) : [...prev, ch.key]
                          )
                        }
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-elevated border-line text-muted hover:text-ink'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="admin-test-title" className="tf-label">
                  Subject / Title
                </label>
                <input
                  id="admin-test-title"
                  type="text"
                  required
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  className="tf-input"
                />
              </div>
              <div>
                <label htmlFor="admin-test-msg" className="tf-label">
                  Message Body
                </label>
                <input
                  id="admin-test-msg"
                  type="text"
                  required
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="tf-input"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="submit"
                disabled={testSending || (testTargetMode !== 'email' && !testChannels.length)}
                className="tf-btn-primary text-xs w-full sm:w-auto"
              >
                {testSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send Test Dispatch
              </button>
            </div>

            {testLogs && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-line">
                {testLogs.map((l, idx) => (
                  <div
                    key={l._id || idx}
                    className="p-3 rounded-xl bg-elevated border border-line text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase text-ink">
                        {l.channel} ({l.provider})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold capitalize ${
                          l.status === 'sent' || l.status === 'delivered'
                            ? 'bg-primary-soft text-primary'
                            : l.status === 'failed'
                            ? 'bg-warning-soft text-warning'
                            : 'bg-accent-soft text-accent'
                        }`}
                      >
                        {l.status}
                      </span>
                    </div>
                    {l.recipient && <p className="text-[11px] text-muted truncate">To: {l.recipient}</p>}
                    {l.errorMessage && <p className="text-[11px] text-muted break-words">{l.errorMessage}</p>}
                  </div>
                ))}
              </div>
            )}
          </form>

          <div className="tf-card p-5 space-y-4">
            <h2 className="font-display font-bold text-base text-ink">Channel Delivery Breakdown</h2>
            <div className="grid grid-cols-1 min-[350px]:grid-cols-2 sm:grid-cols-4 gap-3">
              {(notifMonitor?.channelBreakdown || []).map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-elevated border border-line">
                  <p className="text-xs uppercase text-muted font-medium">
                    {item._id.channel} ({item._id.status})
                  </p>
                  <p className="font-display text-xl font-bold mt-1 text-ink tabular-nums">
                    {item.count}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {notifMonitor?.recentLogs?.length > 0 && (
            <div className="tf-card overflow-hidden">
              <div className="px-5 py-4 border-b border-line">
                <h2 className="font-display font-bold text-base text-ink">Recent Platform Dispatch Logs</h2>
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-elevated uppercase text-muted border-b border-line">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Recipient</th>
                      <th className="text-left px-4 py-3 font-semibold">Channel</th>
                      <th className="text-left px-4 py-3 font-semibold">Event</th>
                      <th className="text-left px-4 py-3 font-semibold">Status</th>
                      <th className="text-left px-4 py-3 font-semibold">Detail</th>
                      <th className="text-left px-4 py-3 font-semibold">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {notifMonitor.recentLogs.map((l) => (
                      <tr key={l._id}>
                        <td className="px-4 py-3 text-ink">
                          {l.user ? `@${l.user.username}` : l.recipient || '—'}
                        </td>
                        <td className="px-4 py-3 font-medium text-ink">
                          {l.channel} <span className="text-muted">({l.provider})</span>
                        </td>
                        <td className="px-4 py-3 text-ink">{l.eventType}</td>
                        <td className="px-4 py-3 font-semibold capitalize text-primary">{l.status}</td>
                        <td className="px-4 py-3 max-w-[200px] truncate text-muted">
                          {l.providerMessageId || l.errorMessage || '—'}
                        </td>
                        <td className="px-4 py-3 text-muted tabular-nums">
                          {new Date(l.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-line">
                {notifMonitor.recentLogs.map((l) => (
                  <div key={l._id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {l.channel} ({l.provider})
                      </span>
                      <span className="font-semibold capitalize text-primary">{l.status}</span>
                    </div>
                    <p className="text-muted">
                      {l.eventType} • {l.user ? `@${l.user.username}` : l.recipient || '—'}
                    </p>
                    {(l.providerMessageId || l.errorMessage) && (
                      <p className="text-[11px] text-muted break-all">
                        {l.providerMessageId || l.errorMessage}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'categories' && (
        <div className="tf-card p-5 space-y-4">
          <form onSubmit={handleCreateGlobalCat} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              aria-label="Global category name"
              placeholder="Global category name..."
              value={newCat.name}
              onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
              className="tf-input flex-1 min-w-[180px]"
            />
            <input
              type="color"
              aria-label="Global category color"
              value={newCat.color}
              onChange={(e) => setNewCat({ ...newCat, color: e.target.value })}
              className="w-11 h-10 rounded-xl border border-line bg-elevated cursor-pointer p-1"
            />
            <button type="submit" className="tf-btn-primary">
              Add Global
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <div
                key={c._id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-elevated border border-line text-xs font-medium text-ink"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                <span>{c.name}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteGlobalCat(c._id)}
                  aria-label={`Delete global category ${c.name}`}
                  className="text-muted hover:text-warning transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="tf-card p-5 space-y-3">
          {reports.length === 0 ? (
            <p className="text-sm text-muted text-center py-6">No content reports to review.</p>
          ) : (
            reports.map((r) => (
              <div
                key={r._id}
                className="p-4 rounded-xl bg-elevated border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink break-words">
                    [{r.targetType}] {r.reason}
                  </p>
                  <p className="text-xs text-muted mt-0.5">
                    Reported by @{r.reporter?.username} • Status: {r.status}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {r.status === 'open' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(r._id, 'resolved')}
                        className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(r._id, 'dismissed')}
                        className="px-3 py-1.5 rounded-xl bg-subtle text-ink text-xs font-semibold"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(r._id, true)}
                        className="px-3 py-1.5 rounded-xl bg-warning-soft text-warning text-xs font-semibold"
                      >
                        Delete Content
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteReport(r._id, false)}
                    aria-label="Delete report"
                    title="Delete report from DB"
                    className="p-1.5 rounded-xl text-muted hover:text-warning hover:bg-warning-soft transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="tf-card p-5 sm:p-6 space-y-4 max-w-2xl">
          <h2 className="font-display font-bold text-base text-ink">Platform Configuration</h2>
          <label className="flex items-center justify-between text-sm text-ink cursor-pointer">
            <span>Allow Public User Registration</span>
            <input
              type="checkbox"
              checked={settings.allowPublicRegistration}
              onChange={(e) => setSettings({ ...settings, allowPublicRegistration: e.target.checked })}
              className="rounded accent-primary w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-ink cursor-pointer">
            <span>Require Email Verification Before Login</span>
            <input
              type="checkbox"
              checked={settings.requireEmailVerification}
              onChange={(e) => setSettings({ ...settings, requireEmailVerification: e.target.checked })}
              className="rounded accent-primary w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-ink cursor-pointer">
            <span>Maintenance Mode</span>
            <input
              type="checkbox"
              checked={settings.maintenanceMode}
              onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
              className="rounded accent-primary w-4 h-4"
            />
          </label>
          <div>
            <label htmlFor="admin-banner" className="tf-label">
              Announcement Banner
            </label>
            <input
              id="admin-banner"
              type="text"
              value={settings.announcementBanner || ''}
              onChange={(e) => setSettings({ ...settings, announcementBanner: e.target.value })}
              className="tf-input"
            />
          </div>
          <button type="submit" className="tf-btn-primary">
            Save Platform Settings
          </button>
        </form>
      )}
    </div>
  );
}
