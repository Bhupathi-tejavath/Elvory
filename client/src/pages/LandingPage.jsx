import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  CheckCircle2,
  Flame,
  Users,
  Bell,
  CalendarDays,
  ShieldCheck,
  ArrowRight,
  Sun,
  Moon,
  Sparkles,
  Layers,
  Clock,
  Download,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { BrandMark } from '../components/ui/Common';

const FEATURES = [
  {
    icon: CheckCircle2,
    title: 'Mindful Task Architecture',
    description:
      'Organize daily focus with subtasks, recurring cadences, priorities, and seamless List, Kanban, and Calendar views.',
  },
  {
    icon: Flame,
    title: '365-Day Consistency Grid',
    description:
      'Track completion intensity across the year in burnished copper tones, with streak counters and clickable day-level audits.',
  },
  {
    icon: Users,
    title: 'Collaborative Workspaces',
    description:
      'Align teams with shared Kanban boards, role-based permissions, threaded discussions, and live Socket.IO sync.',
  },
  {
    icon: Bell,
    title: 'Multi-Channel Reminders',
    description:
      'Receive deadline alerts across in-app, email, and Android/Desktop Web Push tailored to your exact local timezone.',
  },
  {
    icon: CalendarDays,
    title: 'Editorial Calendar Planning',
    description:
      'See deadlines and daily commitments cleanly across the month without visual clutter or notification fatigue.',
  },
  {
    icon: ShieldCheck,
    title: 'Production-Grade Security',
    description:
      'JWT access & refresh rotation, single-admin isolation, rate limiting, and strict RBAC across every workspace.',
  },
];

const HEATMAP_SHADES = [
  'bg-[#E5E6EA] dark:bg-[#1E2025] border border-[#D4D6DC] dark:border-[#2C2F36]',
  'bg-[#F3D9C9] dark:bg-[#3A2418]',
  'bg-[#E5B08F] dark:bg-[#5E3722]',
  'bg-[#CF7D4E] dark:bg-[#8E4F2C]',
  'bg-[#B85526] dark:bg-[#C9713E]',
  'bg-[#8B3A14] dark:bg-[#EB945C]',
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user, initialized } = useSelector((state) => state.auth);
  const navigate = useNavigate();
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  useEffect(() => {
    if (!initialized) return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true;
    if (isStandalone) {
      if (user) {
        navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    }
  }, [initialized, user, navigate]);

  useEffect(() => {
    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onAppInstalled = () => setInstallPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    await installPromptEvent.userChoice.catch(() => {});
    setInstallPromptEvent(null);
  };

  const dashboardHref = user?.role === 'admin' ? '/admin' : '/dashboard';

  return (
    <div className="min-h-screen bg-main text-ink relative overflow-hidden">
      {/* Ambient studio glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(184,85,38,0.16),transparent)] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(217,125,72,0.20),transparent)]"
        aria-hidden="true"
      />
      {/* Header */}
      <header className="border-b border-line/80 bg-main/80 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <BrandMark />
            <div className="flex flex-col leading-none">
              <span className="font-display font-bold text-lg tracking-tight text-ink">Elvory</span>
              <span className="hidden sm:block text-[10px] font-medium text-muted tracking-wide mt-0.5">
                Quiet clarity. Steady momentum.
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1 sm:gap-2.5">
            {installPromptEvent && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary-soft text-primary hover:bg-primary hover:text-primary-foreground transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-accent" />
              ) : (
                <Moon className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </button>
            {user ? (
              <Link
                to={dashboardHref}
                className="px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-hover text-primary-foreground shadow-soft transition-colors whitespace-nowrap"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-ink hover:bg-subtle transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-2.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-primary hover:bg-primary-hover text-primary-foreground shadow-soft transition-colors whitespace-nowrap"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 sm:pt-20 pb-16 sm:pb-24">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-card border border-line text-primary text-xs font-semibold shadow-card mb-6">
            <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>Thoughtful Personal Productivity &amp; Team Workspaces</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-[62px] font-extrabold tracking-[-0.035em] leading-[1.05] text-ink">
            Ship meaningful work with{' '}
            <span className="bg-gradient-to-r from-primary via-accent to-secondary bg-clip-text text-transparent">
              quiet clarity
            </span>{' '}
            and steady momentum.
          </h1>

          <p className="mt-5 text-base sm:text-lg text-muted max-w-2xl mx-auto leading-relaxed">
            Elvory brings together crisp task management, a GitHub-inspired consistency grid,
            and real-time team Kanban boards in a calm, editorial workspace.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            {user ? (
              <Link to={dashboardHref} className="tf-btn-primary px-6 py-3 text-sm">
                Open My Workspace <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link to="/register" className="tf-btn-primary px-6 py-3 text-sm">
                  Start Free Workspace <ArrowRight className="w-4 h-4" />
                </Link>
                <Link to="/login" className="tf-btn-secondary px-6 py-3 text-sm">
                  Sign In to Account
                </Link>
              </>
            )}
            {installPromptEvent && (
              <button
                type="button"
                onClick={handleInstallApp}
                className="tf-btn-secondary px-6 py-3 text-sm"
              >
                <Download className="w-4 h-4" /> Install App
              </button>
            )}
          </div>
        </div>

        {/* Workspace Preview Bento */}
        <div className="mt-12 sm:mt-16 max-w-5xl mx-auto tf-card p-4 sm:p-7 shadow-soft">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-line">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Yearly Consistency Preview
              </p>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5">
                365-Day Productivity Heatmap
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-soft text-secondary font-semibold">
                <Flame className="w-3.5 h-3.5" /> 18-day streak
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-soft text-primary font-semibold">
                92% consistency
              </span>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto pb-1">
            <div className="grid grid-cols-[repeat(26,minmax(10px,1fr))] sm:grid-cols-[repeat(52,minmax(0,1fr))] gap-1 min-w-[300px]">
              {Array.from({ length: 208 }).map((_, idx) => {
                const mod = (idx * 7 + (idx % 5) + Math.floor(idx / 13)) % 6;
                return <div key={idx} className={`w-full aspect-square rounded-[4px] ${HEATMAP_SHADES[mod]}`} />;
              })}
            </div>
          </div>

          {/* Sample editorial preview strip */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-5 border-t border-line">
            <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted">Today&apos;s Focus</p>
                <p className="text-sm font-semibold text-ink truncate">4 of 5 goals completed</p>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted">Team Boards</p>
                <p className="text-sm font-semibold text-ink truncate">Live Kanban synchronization</p>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-secondary-soft text-primary flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted">Smart Cadence</p>
                <p className="text-sm font-semibold text-ink truncate">Timezone-aware reminders</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20 sm:pb-24">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Designed for focus
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1.5">
            Everything you need to plan, execute, and sustain momentum.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="tf-card p-6 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift transition-all duration-200"
              >
                <div className="w-11 h-11 rounded-xl bg-primary-soft text-primary flex items-center justify-center mb-4 ring-1 ring-primary/10">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-ink">{feat.title}</h3>
                <p className="mt-2 text-sm text-muted leading-relaxed">{feat.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-elevated/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
          <div className="flex items-center gap-2">
            <BrandMark size="sm" />
            <span className="font-semibold text-ink">Elvory</span>
            <span>— Quiet clarity. Steady momentum.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-ink transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-ink transition-colors">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
