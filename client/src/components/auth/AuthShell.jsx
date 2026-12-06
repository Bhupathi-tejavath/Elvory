import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { BrandMark } from '../ui/Common';
import { useTheme } from '../../context/ThemeContext';

export default function AuthShell({ title, subtitle, children, footer }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-main text-ink flex flex-col relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-20%,rgba(184,85,38,0.16),transparent)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-20%,rgba(217,125,72,0.20),transparent)]"
        aria-hidden="true"
      />
      {/* Top minimal bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark />
          <div className="flex flex-col leading-none">
            <span className="font-display font-bold text-lg tracking-tight text-ink">Elvory</span>
            <span className="text-[10px] font-medium text-muted tracking-wide mt-0.5">
              Quiet clarity. Steady momentum.
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle light or dark theme"
          className="p-2 rounded-xl text-muted hover:text-ink hover:bg-subtle transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5 text-accent" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md mx-auto">
          <div className="tf-card p-5 sm:p-8 shadow-soft">
            <div className="mb-6">
              <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
              {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
            </div>
            {children}
            {footer && <div className="mt-6 pt-5 border-t border-line">{footer}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
