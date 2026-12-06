import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ArrowLeft } from 'lucide-react';
import api from '../services/api';
import AuthShell from '../components/auth/AuthShell';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [devToken, setDevToken] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setMessage(data.message);
      if (data.devResetToken) setDevToken(data.devResetToken);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to send reset request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email and we'll send a reset link."
      footer={
        <div className="text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Sign In
          </Link>
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-warning-soft border border-warning/30 text-sm text-warning"
        >
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 p-3 rounded-xl bg-primary-soft border border-primary/30 text-sm text-primary space-y-2">
          <p>{message}</p>
          {devToken && (
            <Link to={`/reset-password?token=${devToken}`} className="inline-block font-semibold underline">
              Dev Mode: Open Reset Password Link
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="forgot-email" className="tf-label">
            Email Address
          </label>
          <input
            id="forgot-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="tf-input"
          />
        </div>
        <button type="submit" disabled={loading} className="w-full tf-btn-primary py-2.5">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Send Reset Link
        </button>
      </form>
    </AuthShell>
  );
}
