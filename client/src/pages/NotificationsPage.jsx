import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Bell,
  CheckCheck,
  Trash2,
  Sliders,
  Loader2,
  Smartphone,
  Send,
  Mail,
  BellRing,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import api from '../services/api';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  deleteNotificationItem,
  clearAllNotifications,
} from '../features/notifications/notificationsSlice';
import { EmptyState, LoadingSpinner } from '../components/ui/Common';
import { useToast } from '../context/ToastContext';
import {
  getNotificationPermissionState,
  isFirebaseClientConfigured,
} from '../services/firebase';
import { enableDeviceNotifications, showDeviceNotification } from '../services/notifications';

const EVENT_LABELS = [
  { key: 'task_deadline_approaching', label: '10-minute pre-task reminder' },
  { key: 'task_due_now', label: 'At task scheduled time alert' },
  { key: 'task_overdue', label: 'After-due pending (overdue) alerts' },
  { key: 'task_completed', label: 'Task completed notifications & email' },
  { key: 'task_assigned', label: 'Task assigned in group' },
  { key: 'group_invitation', label: 'Group workspace invitations' },
  { key: 'task_comment', label: 'New comment on task' },
  { key: 'task_updated', label: 'Group task updates' },
  { key: 'daily_reminder', label: 'Daily productivity reminder' },
  { key: 'weekly_summary', label: 'Weekly productivity report' },
];

const WEEKDAYS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
];

const STATUS_BADGE = {
  pending: 'bg-subtle text-muted',
  processing: 'bg-accent-soft text-accent',
  sent: 'bg-secondary-soft text-ink',
  delivered: 'bg-primary-soft text-primary',
  failed: 'bg-warning-soft text-warning',
  skipped: 'bg-accent-soft text-accent',
};

export default function NotificationsPage() {
  const dispatch = useDispatch();
  const toast = useToast();
  const { items, unreadCount, loading } = useSelector((state) => state.notifications);
  const { user } = useSelector((state) => state.auth);
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState('inbox');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(25);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [prefs, setPrefs] = useState(null);
  const [devices, setDevices] = useState([]);
  const [providerStatus, setProviderStatus] = useState({});
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [permissionState, setPermissionState] = useState(() => getNotificationPermissionState());

  const [fcmRegistering, setFcmRegistering] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [manualPlatform, setManualPlatform] = useState('android');

  const [testChannels, setTestChannels] = useState(['in_app', 'email']);
  const [testLoading, setTestLoading] = useState(false);
  const [testResults, setTestResults] = useState(null);

  const loadPrefsAndDevices = async () => {
    try {
      const { data } = await api.get('/notifications/preferences');
      setPrefs(data.preferences);
      setDevices(data.devices || []);
      setProviderStatus(data.providerStatus || {});
    } catch {
      toast.error('Failed to load notification preferences');
    }
  };

  const loadLogs = async () => {
    setLogsLoading(true);
    try {
      const { data } = await api.get('/notifications/logs', { params: { limit: 40 } });
      setLogs(data.logs || []);
    } catch {
      toast.error('Failed to load delivery logs');
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    dispatch(fetchNotifications({ limit: historyLimit, unreadOnly: unreadOnly ? 'true' : undefined }));
  }, [dispatch, historyLimit, unreadOnly]);

  useEffect(() => {
    loadPrefsAndDevices();
  }, []);

  useEffect(() => {
    if (tab === 'logs') loadLogs();
  }, [tab]);

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const { data } = await api.patch('/notifications/preferences', {
        channels: {
          inApp: prefs.channels?.inApp !== false,
          email: Boolean(prefs.channels?.email),
          push: Boolean(prefs.channels?.push),
        },
        events: prefs.events,
        consent: {
          pushOptIn: Boolean(prefs.consent?.pushOptIn),
        },
        reminderTime: prefs.reminderTime,
        deadlineLeadMinutes: Number(prefs.deadlineLeadMinutes),
        weeklySummaryDay: Number(prefs.weeklySummaryDay),
        timezone: prefs.timezone,
      });
      setPrefs(data.preferences);
      toast.success('Notification settings saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save preferences');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleEnableFcmBrowserPush = async () => {
    setFcmRegistering(true);
    try {
      const result = await enableDeviceNotifications();
      setPermissionState(getNotificationPermissionState());
      if (result.mode === 'fcm') {
        toast.success('Push notifications enabled for this device!');
      } else {
        toast.success('Browser system notifications enabled! (Configure VITE_FIREBASE_* for closed-app push)');
      }
      await showDeviceNotification({
        title: 'Elvory Device Alerts Active',
        body: 'You will now receive system notifications on this device.',
        link: '/notifications',
        tag: `elvory-test-perm-${Date.now()}`,
      });
      loadPrefsAndDevices();
    } catch (err) {
      setPermissionState(getNotificationPermissionState());
      toast.error(err.message || err.response?.data?.message || 'Push setup failed');
    } finally {
      setFcmRegistering(false);
    }
  };

  const handleRegisterManualDevice = async (e) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    try {
      await api.post('/notifications/devices', {
        token: manualToken.trim(),
        platform: manualPlatform,
        deviceName: manualPlatform === 'android' ? 'Android Device' : 'Desktop Browser',
      });
      setManualToken('');
      toast.success('Device token registered');
      loadPrefsAndDevices();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid device token');
    }
  };

  const handleRemoveDevice = async (id) => {
    try {
      await api.delete(`/notifications/devices/${id}`);
      toast.success('Device removed');
      loadPrefsAndDevices();
    } catch {
      toast.error('Failed to remove device');
    }
  };

  const handleRunTestNotification = async () => {
    setTestLoading(true);
    setTestResults(null);
    try {
      const { data } = await api.post('/notifications/test', {
        channels: testChannels,
        title: 'Elvory Live Channel Test',
        message: `Verified notification dispatch at ${new Date().toLocaleTimeString()}`,
      });
      setTestResults(data.logs || []);
      dispatch(fetchNotifications({ limit: historyLimit, unreadOnly: unreadOnly ? 'true' : undefined }));
      toast.success('Test notification processed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Test notification failed');
    } finally {
      setTestLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await dispatch(deleteNotificationItem(id)).unwrap();
      toast.success('Notification removed from database');
    } catch {
      toast.error('Failed to delete notification');
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Permanently delete all notifications and logs from the database?')) return;
    try {
      await dispatch(clearAllNotifications()).unwrap();
      setLogs([]);
      toast.success('All notifications removed');
    } catch {
      toast.error('Failed to clear notifications');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Notifications Center
          </h1>
          <p className="text-sm text-muted mt-0.5">
            {unreadCount} unread notification(s) • Real-time in-app, Gmail SMTP &amp; Firebase Push
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-card border border-line">
            <button
              type="button"
              onClick={() => setTab('inbox')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'inbox' ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-ink'
              }`}
            >
              History ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'logs' ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-ink'
              }`}
            >
              Dispatch Logs
            </button>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => dispatch(markAllNotificationsRead())}
              className="tf-btn-secondary text-xs px-3.5 py-2"
            >
              <CheckCheck className="w-4 h-4 text-primary" /> Okay All
            </button>
          )}
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="tf-btn-secondary text-xs px-3.5 py-2 text-warning hover:bg-warning-soft/50"
            >
              <Trash2 className="w-4 h-4" /> Clear All
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left: History / Dispatch Logs + Test Panel */}
        <div className="xl:col-span-2 space-y-6">
          {/* Live Test Notification Card (Admin Only) */}
          {isAdmin && (
          <div className="tf-card p-4 sm:p-5 space-y-3.5 border-accent/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                  <Send className="w-4 h-4 text-primary" /> Test Notification Channels (Admin)
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Admin-only tool to verify in-app Socket.IO, Gmail SMTP email, and Firebase Cloud Messaging push.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunTestNotification}
                disabled={testLoading || !testChannels.length}
                className="tf-btn-primary text-xs px-4 py-2 shrink-0 w-full sm:w-auto"
              >
                {testLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Send Test Notification
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { key: 'in_app', label: 'IN-APP', ready: prefs?.channels?.inApp !== false },
                { key: 'email', label: 'EMAIL', ready: Boolean(prefs?.channels?.email && providerStatus.email) },
                {
                  key: 'push',
                  label: 'PUSH (FCM)',
                  ready: Boolean(
                    prefs?.channels?.push &&
                      prefs?.consent?.pushOptIn &&
                      devices.length > 0 &&
                      providerStatus.push
                  ),
                },
              ].map((chObj) => {
                const ch = chObj.key;
                const active = testChannels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() =>
                      setTestChannels((prev) =>
                        active ? prev.filter((c) => c !== ch) : [...prev, ch]
                      )
                    }
                    title={chObj.ready ? 'Enabled & configured' : 'Enable channel & provider credentials'}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'border-line bg-elevated text-muted hover:text-ink'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        chObj.ready ? 'bg-primary' : 'bg-accent'
                      } ${active ? 'bg-current' : ''}`}
                    />
                    {chObj.label}
                  </button>
                );
              })}
            </div>

            {testResults && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t border-line">
                {testResults.map((r) => (
                  <div
                    key={r._id}
                    className="p-2.5 rounded-xl bg-elevated border border-line text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold uppercase text-ink">{r.channel}</span>{' '}
                      <span className="text-muted">({r.provider})</span>
                      {r.errorMessage && (
                        <p className="text-[11px] text-muted mt-0.5 break-words">{r.errorMessage}</p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold capitalize shrink-0 ${
                        STATUS_BADGE[r.status] || STATUS_BADGE.pending
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {tab === 'inbox' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setUnreadOnly(false)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      !unreadOnly
                        ? 'bg-ink text-card border-ink'
                        : 'border-line bg-card text-muted hover:text-ink'
                    }`}
                  >
                    All History
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnreadOnly(true)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      unreadOnly
                        ? 'bg-ink text-card border-ink'
                        : 'border-line bg-card text-muted hover:text-ink'
                    }`}
                  >
                    Unread Only ({unreadCount})
                  </button>
                </div>
              </div>

              {loading ? (
                <LoadingSpinner label="Loading notifications..." />
              ) : items.length === 0 ? (
                <EmptyState
                  icon={Bell}
                  title="All caught up"
                  description="Notifications for deadlines, assignments, invitations, and weekly summaries will appear here."
                />
              ) : (
                <>
                  {items.map((n) => (
                    <div
                      key={n._id}
                      className={`p-4 rounded-2xl border transition-colors shadow-card ${
                        n.isRead
                          ? 'bg-card border-line'
                          : 'bg-primary-soft/35 border-primary/30'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {!n.isRead && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                            {n.link ? (
                              <Link
                                to={n.link}
                                className="font-semibold text-sm text-ink hover:text-primary hover:underline"
                              >
                                {n.title}
                              </Link>
                            ) : (
                              <h3 className="font-semibold text-sm text-ink">{n.title}</h3>
                            )}
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-subtle text-muted">
                              {n.type.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-sm text-muted leading-relaxed">{n.message}</p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {(n.channelsDelivered?.length
                              ? n.channelsDelivered
                              : (n.channelsRequested || ['in_app']).map((c) => ({
                                  channel: c,
                                  status: n.status || 'pending',
                                }))
                            ).map((cd, idx) => (
                              <span
                                key={`${cd.channel}-${idx}`}
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                  STATUS_BADGE[cd.status] || STATUS_BADGE.pending
                                }`}
                                title={cd.error || ''}
                              >
                                {cd.channel}: {cd.status}
                              </span>
                            ))}
                            <span className="text-[11px] text-muted ml-1">
                              {new Date(n.createdAt).toLocaleString()}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!n.isRead ? (
                            <button
                              type="button"
                              onClick={() => dispatch(markNotificationRead(n._id))}
                              className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover transition-colors"
                            >
                              Okay
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-subtle text-muted text-[11px] font-medium">
                              Acknowledged
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(n._id)}
                            aria-label="Delete notification"
                            className="p-1.5 rounded-lg text-muted hover:text-warning hover:bg-warning-soft transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {items.length >= historyLimit && (
                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => setHistoryLimit((l) => l + 25)}
                        className="tf-btn-secondary text-xs"
                      >
                        Load Older Notifications
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="tf-card overflow-hidden">
              {logsLoading ? (
                <LoadingSpinner label="Loading dispatch logs..." />
              ) : logs.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted">No provider dispatch logs yet.</div>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-elevated uppercase text-muted border-b border-line">
                        <tr>
                          <th className="text-left px-4 py-3 font-semibold">Channel / Provider</th>
                          <th className="text-left px-4 py-3 font-semibold">Event</th>
                          <th className="text-left px-4 py-3 font-semibold">Status</th>
                          <th className="text-left px-4 py-3 font-semibold">Provider ID / Detail</th>
                          <th className="text-left px-4 py-3 font-semibold">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {logs.map((l) => (
                          <tr key={l._id}>
                            <td className="px-4 py-3 font-medium text-ink">
                              {l.channel} <span className="text-muted">({l.provider})</span>
                            </td>
                            <td className="px-4 py-3 text-ink">{l.eventType}</td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded font-semibold ${STATUS_BADGE[l.status]}`}>
                                {l.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 max-w-[220px] truncate text-muted">
                              {l.providerMessageId || l.errorMessage || '—'}
                            </td>
                            <td className="px-4 py-3 text-muted tabular-nums">
                              {new Date(l.createdAt).toLocaleTimeString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="md:hidden divide-y divide-line">
                    {logs.map((l) => (
                      <div key={l._id} className="p-4 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">
                            {l.channel} <span className="text-muted font-normal">({l.provider})</span>
                          </span>
                          <span className={`px-2 py-0.5 rounded font-semibold ${STATUS_BADGE[l.status]}`}>
                            {l.status}
                          </span>
                        </div>
                        <p className="text-muted">{l.eventType}</p>
                        {(l.providerMessageId || l.errorMessage) && (
                          <p className="text-[11px] text-muted break-all">
                            {l.providerMessageId || l.errorMessage}
                          </p>
                        )}
                        <p className="text-[11px] text-muted tabular-nums">
                          {new Date(l.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: FCM Push Devices + Notification Settings */}
        <div className="space-y-5">
          {/* Firebase Push Devices */}
          <div className="tf-card p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-primary" /> Push Devices (FCM)
              </h2>
              <span
                className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                  permissionState === 'granted'
                    ? 'bg-primary-soft text-primary'
                    : permissionState === 'denied'
                    ? 'bg-warning-soft text-warning'
                    : 'bg-subtle text-muted'
                }`}
              >
                {permissionState === 'granted' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertCircle className="w-3 h-3" />
                )}
                Permission: {permissionState}
              </span>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              Receive background push alerts on Android and supported desktop browsers even when Elvory is closed.
            </p>

            <button
              type="button"
              onClick={handleEnableFcmBrowserPush}
              disabled={fcmRegistering}
              className="w-full tf-btn-primary text-xs py-2.5"
            >
              {fcmRegistering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BellRing className="w-3.5 h-3.5" />
              )}
              {isFirebaseClientConfigured()
                ? 'Enable Device Push & Register Device'
                : 'Enable Browser System Notifications'}
            </button>

            <form onSubmit={handleRegisterManualDevice} className="flex flex-col sm:flex-row gap-2 pt-1">
              <select
                aria-label="Device platform"
                value={manualPlatform}
                onChange={(e) => setManualPlatform(e.target.value)}
                className="tf-select px-2.5 py-1.5 text-xs sm:w-28 shrink-0"
              >
                <option value="android">Android</option>
                <option value="web">Desktop</option>
              </select>
              <input
                type="text"
                aria-label="FCM token"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Register Android/Web FCM token..."
                className="tf-input flex-1 px-2.5 py-1.5 text-xs min-w-0"
              />
              <button type="submit" className="tf-btn-secondary px-3 py-1.5 text-xs shrink-0">
                Add
              </button>
            </form>

            {devices.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="tf-label mb-1">Registered Devices ({devices.length})</p>
                {devices.map((d) => (
                  <div
                    key={d._id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-elevated border border-line text-xs"
                  >
                    <div className="truncate">
                      <span className="font-semibold text-ink">{d.deviceName}</span>{' '}
                      <span className="text-muted uppercase">({d.platform})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDevice(d._id)}
                      aria-label={`Remove ${d.deviceName}`}
                      className="text-muted hover:text-warning p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notification Settings Form */}
          {prefs && (
            <form onSubmit={handleSavePrefs} className="tf-card p-5 space-y-4">
              <h2 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                <Sliders className="w-4 h-4 text-primary" /> Notification Settings
              </h2>

              <div className="space-y-2">
                <p className="tf-label mb-1">Channels</p>
                <label className="flex items-center justify-between text-xs py-1 cursor-pointer">
                  <span className="text-ink flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5 text-primary" />
                    <span>
                      Push Notifications (FCM){' '}
                      <span className={providerStatus.push ? 'text-primary font-medium' : 'text-accent font-medium'}>
                        • {providerStatus.push ? 'Configured' : 'Env Needed'}
                      </span>
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.channels?.push)}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setPrefs({
                        ...prefs,
                        channels: { ...prefs.channels, push: next },
                        consent: {
                          ...prefs.consent,
                          pushOptIn: next ? Boolean(prefs.consent?.pushOptIn || devices.length > 0) : false,
                        },
                      });
                    }}
                    className="rounded accent-primary w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between text-xs py-1 cursor-pointer">
                  <span className="text-ink flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-primary" />
                    <span>
                      Email Notifications (Gmail SMTP){' '}
                      <span className={providerStatus.email ? 'text-primary font-medium' : 'text-accent font-medium'}>
                        • {providerStatus.email ? 'Configured' : 'Env Needed'}
                      </span>
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.channels?.email)}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        channels: { ...prefs.channels, email: e.target.checked },
                      })
                    }
                    className="rounded accent-primary w-4 h-4"
                  />
                </label>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-line">
                <p className="tf-label mb-1">Notification Event Types</p>
                {EVENT_LABELS.map((ev) => (
                  <label
                    key={ev.key}
                    className="flex items-center justify-between text-xs py-0.5 cursor-pointer text-ink"
                  >
                    <span>{ev.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(prefs.events?.[ev.key])}
                      onChange={(e) =>
                        setPrefs({
                          ...prefs,
                          events: { ...prefs.events, [ev.key]: e.target.checked },
                        })
                      }
                      className="rounded accent-primary w-4 h-4"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
                <div className="min-w-0">
                  <label htmlFor="pref-reminder" className="block text-xs font-medium text-muted mb-1">
                    Daily Reminder Time
                  </label>
                  <input
                    id="pref-reminder"
                    type="time"
                    value={prefs.reminderTime || '09:00'}
                    onChange={(e) => setPrefs({ ...prefs, reminderTime: e.target.value })}
                    className="tf-input px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="pref-lead" className="block text-xs font-medium text-muted mb-1">
                    Deadline Lead (min)
                  </label>
                  <input
                    id="pref-lead"
                    type="number"
                    min={5}
                    max={1440}
                    value={prefs.deadlineLeadMinutes ?? 10}
                    onChange={(e) => setPrefs({ ...prefs, deadlineLeadMinutes: e.target.value })}
                    className="tf-input px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="pref-weekly" className="block text-xs font-medium text-muted mb-1">
                    Weekly Summary Day
                  </label>
                  <select
                    id="pref-weekly"
                    value={prefs.weeklySummaryDay ?? 0}
                    onChange={(e) => setPrefs({ ...prefs, weeklySummaryDay: Number(e.target.value) })}
                    className="tf-select w-full px-2.5 py-1.5 text-xs"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pref-tz" className="block text-xs font-medium text-muted mb-1">
                    Timezone
                  </label>
                  <select
                    id="pref-tz"
                    value={prefs.timezone || 'UTC'}
                    onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                    className="tf-select w-full px-2.5 py-1.5 text-xs"
                  >
                    {!COMMON_TIMEZONES.includes(prefs.timezone) && prefs.timezone && (
                      <option value={prefs.timezone}>{prefs.timezone}</option>
                    )}
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button type="submit" disabled={savingPrefs} className="w-full tf-btn-primary text-xs py-2.5">
                {savingPrefs && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Notification Settings
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
