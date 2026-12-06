import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Loader2,
  Plus,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  Sun,
  Moon,
  User as UserIcon,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { logoutUser, setUser } from '../features/auth/authSlice';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../context/ThemeContext';
import { Avatar } from '../components/ui/Common';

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

export default function SettingsPage() {
  const { user } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const { theme, setTheme } = useTheme();

  const [profile, setProfile] = useState({
    name: user?.name || '',
    username: user?.username || '',
    bio: user?.bio || '',
    timezone: user?.timezone || 'UTC',
    dailyGoal: user?.dailyGoal || 5,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [savingPass, setSavingPass] = useState(false);

  const [categories, setCategories] = useState([]);
  const [newCat, setNewCat] = useState({ name: '', color: '#B85526' });

  const loadCategories = async () => {
    try {
      const { data } = await api.get('/categories');
      setCategories(data.categories || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await api.patch('/auth/profile', {
        ...profile,
        dailyGoal: Number(profile.dailyGoal),
      });
      dispatch(setUser(data.user));
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      await api.patch('/auth/password', passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      toast.success('Password updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Password change failed');
    } finally {
      setSavingPass(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      const { data } = await api.post('/auth/resend-verification');
      if (data.devVerificationToken) {
        await api.post('/auth/verify-email', { token: data.devVerificationToken });
        const me = await api.get('/auth/me');
        dispatch(setUser(me.data.user));
        toast.success('Email verified (dev mode)');
      } else {
        toast.success('Verification email sent!');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send verification');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    try {
      await api.post('/categories', newCat);
      setNewCat({ name: '', color: '#B85526' });
      toast.success('Category added');
      loadCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add category');
    }
  };

  const handleDeleteCategory = async (id) => {
    try {
      await api.delete(`/categories/${id}`);
      loadCategories();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Cannot delete global category');
    }
  };

  const handleDeleteMyAccount = async () => {
    if (
      !window.confirm(
        'Permanently delete your account, tasks, groups, and notifications from the database? This cannot be undone.'
      )
    ) {
      return;
    }
    try {
      await api.delete('/auth/me');
      await dispatch(logoutUser());
      toast.success('Your account and data have been removed');
      navigate('/login');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete account');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
          Profile &amp; Settings
        </h1>
        <p className="text-sm text-muted mt-0.5">
          Manage your identity, appearance, daily goal, security, and task categories.
        </p>
      </div>

      {/* Editorial Profile Overview Card */}
      <div className="tf-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar name={user?.name} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-ink truncate">{user?.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize bg-primary-soft text-primary">
                {user?.role || 'user'}
              </span>
            </div>
            <p className="text-xs text-muted truncate mt-0.5">
              @{user?.username} • {user?.email}
            </p>
            {user?.bio && <p className="text-xs text-ink/80 mt-1.5 line-clamp-2">{user.bio}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              user?.isEmailVerified
                ? 'bg-primary-soft text-primary'
                : 'bg-accent-soft text-accent'
            }`}
          >
            {user?.isEmailVerified ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" /> Email Verified
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5" /> Unverified
              </>
            )}
          </span>
          {!user?.isEmailVerified && (
            <button
              type="button"
              onClick={handleResendVerification}
              className="px-3.5 py-1.5 rounded-xl bg-accent text-white text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Verify Email
            </button>
          )}
        </div>
      </div>

      {/* Role & Permissions Summary */}
      <div className="tf-card p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" /> Role &amp; Access Scope
          </h2>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
              user?.role === 'admin' ? 'bg-accent-soft text-accent' : 'bg-primary-soft text-primary'
            }`}
          >
            {user?.role === 'admin' ? 'Administrator' : 'Standard User'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          {(user?.role === 'admin'
            ? [
                'Full Admin Console & platform analytics',
                'Send test emails & multi-channel test notifications',
                'Manage user status, global categories & reports',
                'Personal & group task workspaces + notifications',
              ]
            : [
                'Personal tasks, subtasks, calendar & streak analytics',
                'Collaborative group workspaces & role-based boards',
                'Receive in-app, email & push notifications',
                'Test email/notification dispatch restricted to Admin',
              ]
          ).map((cap) => (
            <div key={cap} className="p-2.5 rounded-xl bg-elevated border border-line text-ink">
              {cap}
            </div>
          ))}
        </div>
      </div>

      {/* Appearance / Theme Preference */}
      <div className="tf-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-base text-ink">Appearance</h2>
          <p className="text-xs text-muted mt-0.5">
            Choose between Graphite Stone Light or Obsidian Copper Dark theme.
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-elevated border border-line self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              theme === 'light'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Sun className="w-3.5 h-3.5" /> Light
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              theme === 'dark'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted hover:text-ink'
            }`}
          >
            <Moon className="w-3.5 h-3.5" /> Dark
          </button>
        </div>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="tf-card p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
          <UserIcon className="w-4 h-4 text-primary" /> Profile &amp; Productivity Goal
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="tf-label">
              Full Name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="tf-input"
            />
          </div>
          <div>
            <label htmlFor="set-username" className="tf-label">
              Username
            </label>
            <input
              id="set-username"
              type="text"
              required
              value={profile.username}
              onChange={(e) => setProfile({ ...profile, username: e.target.value.toLowerCase() })}
              className="tf-input"
            />
          </div>
          <div>
            <label htmlFor="set-tz" className="tf-label">
              Timezone
            </label>
            <select
              id="set-tz"
              value={profile.timezone}
              onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
              className="tf-select w-full"
            >
              {!COMMON_TIMEZONES.includes(profile.timezone) && profile.timezone && (
                <option value={profile.timezone}>{profile.timezone}</option>
              )}
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="set-goal" className="tf-label">
              Daily Task Goal
            </label>
            <input
              id="set-goal"
              type="number"
              min={1}
              max={50}
              value={profile.dailyGoal}
              onChange={(e) => setProfile({ ...profile, dailyGoal: e.target.value })}
              className="tf-input"
            />
          </div>
        </div>
        <div>
          <label htmlFor="set-bio" className="tf-label">
            Bio
          </label>
          <textarea
            id="set-bio"
            rows={2}
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            className="tf-input"
          />
        </div>
        <button type="submit" disabled={savingProfile} className="tf-btn-primary">
          {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />} Save Profile
        </button>
      </form>

      {/* Password Change */}
      <form onSubmit={handleChangePassword} className="tf-card p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-bold text-base text-ink">Change Password</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="password"
            required
            aria-label="Current password"
            placeholder="Current password"
            value={passwords.currentPassword}
            onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
            className="tf-input"
          />
          <input
            type="password"
            required
            minLength={8}
            aria-label="New password"
            placeholder="New password (8+ chars, 1 upper, 1 number)"
            value={passwords.newPassword}
            onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
            className="tf-input"
          />
        </div>
        <button type="submit" disabled={savingPass} className="tf-btn-secondary font-semibold">
          {savingPass && <Loader2 className="w-4 h-4 animate-spin" />} Update Password
        </button>
      </form>

      {/* Custom Categories */}
      <div className="tf-card p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-bold text-base text-ink">Task Categories</h2>
        <form onSubmit={handleCreateCategory} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            required
            aria-label="New category name"
            placeholder="New category name..."
            value={newCat.name}
            onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
            className="tf-input flex-1 min-w-[140px]"
          />
          <input
            type="color"
            aria-label="Category color"
            value={newCat.color}
            onChange={(e) => setNewCat({ ...newCat, color: e.target.value })}
            className="w-11 h-10 rounded-xl border border-line bg-elevated cursor-pointer p-1"
          />
          <button type="submit" className="tf-btn-primary">
            <Plus className="w-4 h-4" /> Add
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
              {c.isGlobal ? (
                <span className="text-[10px] text-muted">(Global)</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(c._id)}
                  aria-label={`Delete category ${c.name}`}
                  className="text-muted hover:text-warning transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {user?.role !== 'admin' && (
        <div className="tf-card p-5 sm:p-6 border-warning/30 bg-warning-soft/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-base text-warning">Delete Account</h2>
            <p className="text-xs text-muted mt-0.5">
              Permanently remove your profile, tasks, owned groups, and notifications from the database.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDeleteMyAccount}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-warning text-white text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete My Account
          </button>
        </div>
      )}
    </div>
  );
}
