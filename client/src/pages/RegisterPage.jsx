import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { registerUser, clearAuthError } from '../features/auth/authSlice';
import { useToast } from '../context/ToastContext';
import AuthShell from '../components/auth/AuthShell';

export default function RegisterPage() {
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    timezone: browserTz,
  });
  const [showPass, setShowPass] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const { loading, error } = useSelector((state) => state.auth);

  const handleSubmit = async (e) => {
    e.preventDefault();
    dispatch(clearAuthError());
    const res = await dispatch(registerUser(form));
    if (registerUser.fulfilled.match(res)) {
      toast.success('Account created! Welcome to Elvory.');
      navigate('/dashboard');
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start tracking tasks, streaks, and team workspaces"
      footer={
        <p className="text-center text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" className="text-primary font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-warning-soft border border-warning/30 text-sm text-warning font-medium"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="reg-name" className="tf-label">
            Full Name
          </label>
          <input
            id="reg-name"
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Alex Rivera"
            className="tf-input"
          />
        </div>

        <div>
          <label htmlFor="reg-username" className="tf-label">
            Username
          </label>
          <input
            id="reg-username"
            type="text"
            required
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
            placeholder="alex_dev"
            className="tf-input"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="tf-label">
            Email
          </label>
          <input
            id="reg-email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="alex@example.com"
            className="tf-input"
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="tf-label">
            Password
          </label>
          <div className="relative">
            <input
              id="reg-password"
              type={showPass ? 'text' : 'password'}
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Min 8 chars, 1 uppercase, 1 number"
              className="tf-input pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPass((prev) => !prev)}
              aria-label={showPass ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className="w-full tf-btn-primary py-2.5">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Create Account
        </button>
      </form>
    </AuthShell>
  );
}
