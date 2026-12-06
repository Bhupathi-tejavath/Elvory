import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import api from '../services/api';
import { setUser } from '../features/auth/authSlice';
import AuthShell from '../components/auth/AuthShell';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const dispatch = useDispatch();
  const token = searchParams.get('token');
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('Verifying your email...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Verification token is missing.');
      return;
    }
    api
      .post('/auth/verify-email', { token })
      .then((res) => {
        if (res.data?.user) {
          dispatch(setUser(res.data.user));
        }
        setStatus('success');
        setMessage(res.data.message || 'Email verified successfully!');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err.response?.data?.message || 'Verification failed or token expired.');
      });
  }, [token, dispatch]);

  return (
    <AuthShell title="Email Verification" subtitle="Confirming your account email address">
      <div className="py-4 text-center space-y-4">
        {status === 'loading' && (
          <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        )}
        {status === 'success' && (
          <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        )}
        {status === 'error' && (
          <div className="w-12 h-12 rounded-2xl bg-warning-soft text-warning flex items-center justify-center mx-auto">
            <XCircle className="w-6 h-6" />
          </div>
        )}

        <p className="text-sm text-muted">{message}</p>

        <Link to="/dashboard" className="tf-btn-primary inline-flex">
          Go to Dashboard
        </Link>
      </div>
    </AuthShell>
  );
}
