import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  LayoutDashboard,
  CheckSquare,
  CalendarDays,
  Flame,
  Users,
  Bell,
  Settings,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  X,
  CheckCheck,
  PanelLeftClose,
  PanelLeftOpen,
  MoreHorizontal,
  Globe,
  Megaphone,
  AlertTriangle,
  BellRing,
  Download,
} from 'lucide-react';
import api from '../services/api';
import { getNotificationPermissionState } from '../services/firebase';
import { enableDeviceNotifications, showDeviceNotification } from '../services/notifications';
import { useToast } from '../context/ToastContext';
import { logoutUser } from '../features/auth/authSlice';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../features/notifications/notificationsSlice';
import { useTheme } from '../context/ThemeContext';
import { Avatar, BrandMark, LoadingSpinner } from '../components/ui/Common';

const DESKTOP_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/contributions', label: 'Streaks & Grid', icon: Flame },
  { to: '/groups', label: 'Workspaces', icon: Users },
  { to: '/notifications', label: 'Notifications', icon: Bell, showBadge: true },
  { to: '/settings', label: 'Profile & Settings', icon: Settings },
];

const MOBILE_PRIMARY_TABS = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/groups', label: 'Groups', icon: Users },
];

const MOBILE_SECONDARY_ITEMS = [
  { to: '/contributions', label: 'Streaks & Grid', icon: Flame },
  { to: '/notifications', label: 'Notifications', icon: Bell, showBadge: true },
  { to: '/settings', label: 'Profile & Settings', icon: Settings },
];

export default function AppLayout() {
  const { user } = useSelector((state) => state.auth);
  const { items: notifications, unreadCount } = useSelector((state) => state.notifications);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('taskflow_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [platformStatus, setPlatformStatus] = useState({ announcementBanner: '', maintenanceMode: false });
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionState());
  const [enablingPush, setEnablingPush] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('elvory_push_prompt_dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const bellRef = useRef(null);

  useEffect(() => {
    dispatch(fetchNotifications({ limit: 20 }));
    api
      .get('/auth/platform-status')
      .then((res) => {
        if (res.data?.platform) setPlatformStatus(res.data.platform);
      })
      .catch(() => {});

    const onFocus = () => {
      dispatch(fetchNotifications({ limit: 20 }));
      setNotifPermission(getNotificationPermissionState());
    };
    window.addEventListener('focus', onFocus);

    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onAppInstalled = () => setInstallPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [dispatch]);

  useEffect(() => {
    setDrawerOpen(false);
    setBellOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('taskflow_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate('/login');
  };

  const handleEnablePushBanner = async () => {
    setEnablingPush(true);
    try {
      const result = await enableDeviceNotifications();
      setNotifPermission(getNotificationPermissionState());
      toast.success(
        result.mode === 'fcm'
          ? 'Device notifications enabled! You will receive alerts even when Elvory is closed.'
          : 'Browser notifications enabled!'
      );
      await showDeviceNotification({
        title: 'Elvory Notifications Enabled',
        body: 'Task deadlines and updates will appear here like native app alerts.',
        link: '/notifications',
        tag: `elvory-enabled-${Date.now()}`,
      });
    } catch (err) {
      setNotifPermission(getNotificationPermissionState());
      toast.error(err.message || 'Could not enable device notifications');
    } finally {
      setEnablingPush(false);
    }
  };

  const handleDismissPushBanner = () => {
    setPushBannerDismissed(true);
    try {
      sessionStorage.setItem('elvory_push_prompt_dismissed', 'true');
    } catch {
      // ignore
    }
  };

  const handleInstallApp = async () => {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    await installPromptEvent.userChoice.catch(() => {});
    setInstallPromptEvent(null);
  };

  const isSecondaryActive =
    MOBILE_SECONDARY_ITEMS.some((item) => location.pathname.startsWith(item.to)) ||
    location.pathname.startsWith('/admin');

  return (
    <div className="min-h-screen flex bg-main text-ink">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        className={`hidden lg:flex flex-col shrink-0 bg-card border-r border-line sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[78px]' : 'w-64'
        }`}
      >
        <div
          className={`flex items-center h-16 border-b border-line px-4 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 min-w-0"
            title="Elvory Dashboard"
          >
            <BrandMark />
            {!collapsed && (
              <div className="min-w-0 flex flex-col leading-none">
                <span className="font-display font-bold text-lg tracking-tight text-ink truncate">
                  Elvory
                </span>
                <span className="text-[10px] font-medium text-muted truncate mt-0.5">
                  Quiet clarity. Steady momentum.
                </span>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `group relative flex items-center ${
                    collapsed ? 'justify-center px-2.5' : 'justify-between px-3.5'
                  } py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                    isActive
                      ? 'bg-primary-soft text-primary font-semibold'
                      : 'text-muted hover:text-ink hover:bg-subtle/75'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && !collapsed && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
                        aria-hidden="true"
                      />
                    )}
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && item.showBadge && unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary text-primary-foreground">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                    {collapsed && item.showBadge && unreadCount > 0 && (
                      <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-primary" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}

          {user?.role === 'admin' && (
            <NavLink
              to="/admin"
              title={collapsed ? 'Admin Console' : undefined}
              className={({ isActive }) =>
                `flex items-center ${
                  collapsed ? 'justify-center px-2.5' : 'gap-3 px-3.5'
                } py-2.5 rounded-xl text-[13px] font-medium transition-all mt-4 border ${
                  isActive
                    ? 'bg-accent-soft text-accent border-accent/40 font-semibold'
                    : 'text-accent border-accent/25 hover:bg-accent-soft/60'
                }`
              }
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0" />
              {!collapsed && <span className="truncate">Admin Console</span>}
            </NavLink>
          )}
        </nav>

        {/* Bottom Profile Section */}
        <div className="p-3 border-t border-line space-y-2.5">
          <Link
            to="/settings"
            title={collapsed ? `${user?.name} (@${user?.username})` : undefined}
            className={`flex items-center gap-3 p-2 rounded-xl hover:bg-subtle/70 transition-colors ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <Avatar name={user?.name} size="md" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{user?.name}</p>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                      user?.role === 'admin'
                        ? 'bg-accent-soft text-accent'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {user?.role || 'user'}
                  </span>
                </div>
                <p className="text-xs text-muted truncate">@{user?.username}</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-muted hover:text-warning hover:bg-warning-soft/50 border border-line transition-colors`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Secondary Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Secondary navigation"
        >
          <div
            className="fixed inset-0 bg-[#090A0F]/60 backdrop-blur-md"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-card border-l border-line h-full shadow-lift z-10 flex flex-col">
            <div className="flex items-center justify-between px-5 h-16 border-b border-line">
              <div className="flex items-center gap-2.5">
                <BrandMark size="sm" />
                <span className="font-display font-bold text-base text-ink">Workspace Menu</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                More Sections
              </p>
              {MOBILE_SECONDARY_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-primary-soft text-primary font-semibold'
                          : 'text-ink hover:bg-subtle/75'
                      }`
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.showBadge && unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary text-primary-foreground">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}

              {user?.role === 'admin' && (
                <NavLink
                  to="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium mt-2 border ${
                      isActive
                        ? 'bg-accent-soft text-accent border-accent/40 font-semibold'
                        : 'text-accent border-accent/25 hover:bg-accent-soft/60'
                    }`
                  }
                >
                  <ShieldCheck className="w-4 h-4" />
                  Admin Console
                </NavLink>
              )}

              <div className="pt-4 mt-4 border-t border-line">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium text-ink hover:bg-subtle/75 transition-colors"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-accent" />
                    ) : (
                      <Moon className="w-4 h-4 text-muted" />
                    )}
                    {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  </span>
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-line space-y-3 bg-elevated/60">
              <div className="flex items-center gap-3">
                <Avatar name={user?.name} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{user?.name}</p>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                        user?.role === 'admin'
                          ? 'bg-accent-soft text-accent'
                          : 'bg-subtle text-muted'
                      }`}
                    >
                      {user?.role || 'user'}
                    </span>
                  </div>
                  <p className="text-xs text-muted truncate">@{user?.username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-warning bg-warning-soft/50 hover:bg-warning-soft transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sm:h-16 bg-card/85 backdrop-blur-xl border-b border-line px-3 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <Link to="/dashboard" className="flex items-center gap-2 lg:hidden min-w-0">
              <BrandMark size="sm" />
              <span className="font-display font-bold text-base tracking-tight text-ink truncate">
                Elvory
              </span>
            </Link>
            <span
              className={`hidden sm:inline-flex lg:hidden items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                user?.role === 'admin' ? 'bg-accent-soft text-accent' : 'bg-subtle text-muted'
              }`}
            >
              {user?.role || 'user'}
            </span>
            <div className="hidden lg:flex items-center gap-2 text-xs text-muted px-3 py-1.5 rounded-full bg-elevated border border-line">
              <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Timezone:</span>
              <strong className="font-semibold text-ink">{user?.timezone || 'UTC'}</strong>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {installPromptEvent && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-primary-soft text-primary text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition-colors"
                title="Install Elvory App"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                className="relative p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
                title="Notification Center"
                aria-label="Notification Center"
                aria-expanded={bellOpen}
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center ring-2 ring-card">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="fixed sm:absolute left-2.5 right-2.5 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-96 rounded-2xl bg-card border border-line shadow-lift z-50 overflow-hidden max-h-[calc(100vh-5rem)] flex flex-col">
                  <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-elevated/70">
                    <div>
                      <p className="text-sm font-bold text-ink">Notifications</p>
                      <p className="text-[11px] text-muted">{unreadCount} unread</p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => dispatch(markAllNotificationsRead())}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-line">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-muted">No notifications yet.</p>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div
                          key={n._id}
                          className={`p-3.5 text-xs transition-colors ${
                            n.isRead ? 'hover:bg-subtle/60' : 'bg-primary-soft/50 hover:bg-primary-soft/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.isRead) dispatch(markNotificationRead(n._id));
                                setBellOpen(false);
                                navigate(n.link || '/notifications');
                              }}
                              className="text-left flex-1 min-w-0"
                            >
                              <p className="font-semibold text-ink truncate">{n.title}</p>
                              <p className="text-muted line-clamp-2 mt-0.5">{n.message}</p>
                            </button>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  dispatch(markNotificationRead(n._id));
                                }}
                                className="px-2 py-0.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold hover:bg-primary-hover transition-colors shrink-0"
                              >
                                Okay
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <Link
                    to="/notifications"
                    onClick={() => setBellOpen(false)}
                    className="block py-2.5 text-center text-xs font-semibold text-primary bg-elevated hover:bg-subtle border-t border-line transition-colors"
                  >
                    Open Notification Center
                  </Link>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              title="Toggle light/dark theme"
              className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 text-accent" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>
          </div>
        </header>

        {(platformStatus.maintenanceMode || platformStatus.announcementBanner) && (
          <div className="border-b border-line bg-primary-soft/60 px-3.5 sm:px-6 py-2 text-xs">
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-2 text-ink">
              {platformStatus.maintenanceMode && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-warning-soft text-warning font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Maintenance Mode Active
                </span>
              )}
              {platformStatus.announcementBanner && (
                <span className="inline-flex items-center gap-1.5 font-medium break-words">
                  <Megaphone className="w-3.5 h-3.5 text-primary shrink-0" />
                  {platformStatus.announcementBanner}
                </span>
              )}
            </div>
          </div>
        )}

        {notifPermission === 'default' && !pushBannerDismissed && (
          <div className="border-b border-line bg-elevated/90 px-3.5 sm:px-6 py-2 text-xs">
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-ink min-w-0">
                <BellRing className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate sm:whitespace-normal">
                  Enable device notifications to receive task alerts in your phone/desktop status bar even when Elvory is in the background.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleEnablePushBanner}
                  disabled={enablingPush}
                  className="px-3 py-1 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary-hover transition-colors disabled:opacity-60"
                >
                  {enablingPush ? 'Enabling...' : 'Enable Alerts'}
                </button>
                <button
                  type="button"
                  onClick={handleDismissPushBanner}
                  aria-label="Dismiss notification prompt"
                  className="p-1 rounded-lg text-muted hover:text-ink hover:bg-subtle transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 px-3 pt-3.5 pb-24 sm:px-6 sm:pt-6 sm:pb-24 lg:p-8 lg:pb-10 max-w-[1600px] w-full mx-auto min-w-0">
          <Suspense fallback={<LoadingSpinner label="Loading section..." />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur-md border-t border-line px-1.5 py-1.5 shadow-lift"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {MOBILE_PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[11px] font-medium transition-colors min-w-0 ${
                    isActive ? 'text-primary bg-primary-soft font-semibold' : 'text-muted hover:text-ink'
                  }`
                }
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open more navigation options"
            aria-expanded={drawerOpen}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[11px] font-medium transition-colors min-w-0 ${
              isSecondaryActive || drawerOpen
                ? 'text-primary bg-primary-soft font-semibold'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span className="relative inline-flex">
              <MoreHorizontal className="w-[18px] h-[18px] shrink-0" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-primary" />
              )}
            </span>
            <span className="truncate max-w-full">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
