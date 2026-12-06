import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Plus, Mail, Check, X, ArrowRight, Loader2 } from 'lucide-react';
import api from '../services/api';
import { EmptyState, ErrorState, LoadingSpinner, Modal } from '../components/ui/Common';
import { useToast } from '../context/ToastContext';

const GROUP_COLORS = ['#B85526', '#D97D48', '#8A5C3A', '#3A3D45', '#1C1D21', '#C23B2B'];

export default function GroupsPage() {
  const toast = useToast();
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    avatarColor: '#B85526',
    visibility: 'private',
  });

  const loadData = async () => {
    setError('');
    try {
      const [grpRes, invRes] = await Promise.all([
        api.get('/groups'),
        api.get('/groups/invitations/me'),
      ]);
      setGroups(grpRes.data.groups || []);
      setInvitations(invRes.data.invitations || []);
    } catch {
      setError('Failed to load group workspaces');
      toast.error('Failed to load groups');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post('/groups', form);
      toast.success('Workspace created!');
      setCreateOpen(false);
      setForm({ name: '', description: '', avatarColor: '#B85526', visibility: 'private' });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create workspace');
    } finally {
      setCreating(false);
    }
  };

  const handleRespond = async (invitationId, action) => {
    try {
      await api.post(`/groups/invitations/${invitationId}/respond`, { action });
      toast.success(action === 'accept' ? 'Joined group workspace!' : 'Invitation declined');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  if (loading) return <LoadingSpinner label="Loading group workspaces..." />;
  if (error) return <ErrorState title="Workspaces unavailable" description={error} onRetry={loadData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Collaborative Workspaces
          </h1>
          <p className="text-sm text-muted mt-0.5">
            Create teams, assign shared tasks, and track group velocity in real time.
          </p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="tf-btn-primary text-xs sm:text-sm">
          <Plus className="w-4 h-4" /> New Workspace
        </button>
      </div>

      {/* Pending Invitations */}
      {invitations.length > 0 && (
        <div className="tf-card p-5 bg-accent-soft/35 border-accent/35 space-y-3">
          <h2 className="font-display font-bold text-sm flex items-center gap-2 text-accent">
            <Mail className="w-4 h-4" /> Pending Invitations ({invitations.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {invitations.map((inv) => (
              <div
                key={inv._id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-card border border-line"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-ink truncate">{inv.group?.name}</p>
                  <p className="text-xs text-muted truncate">
                    Invited by @{inv.invitedBy?.username} as{' '}
                    <span className="capitalize font-medium text-ink">{inv.role}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRespond(inv._id, 'accept')}
                    className="p-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary-hover transition-colors"
                    title="Accept invitation"
                    aria-label="Accept invitation"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond(inv._id, 'reject')}
                    className="p-2 rounded-xl bg-subtle text-muted hover:bg-warning-soft hover:text-warning transition-colors"
                    title="Decline invitation"
                    aria-label="Decline invitation"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Groups Grid */}
      {groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No group workspaces yet"
          description="Create a collaborative workspace to share Kanban boards, assign tasks, and discuss deliverables."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className="tf-btn-primary text-xs">
              Create Workspace
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {groups.map((g) => {
            const rate = g.taskStats?.completionRate || 0;
            return (
              <Link
                key={g._id}
                to={`/groups/${g._id}`}
                className="group tf-card p-5 hover:border-primary/50 hover:shadow-soft transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl text-white font-bold flex items-center justify-center text-lg shrink-0 shadow-card"
                        style={{ backgroundColor: g.avatarColor || '#B85526' }}
                      >
                        {g.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-base text-ink group-hover:text-primary transition-colors truncate">
                          {g.name}
                        </h3>
                        <span className="inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-subtle text-muted mt-0.5">
                          {g.myRole}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                  </div>

                  <p className="mt-3.5 text-xs text-muted line-clamp-2 leading-relaxed">
                    {g.description || 'Collaborative task workspace'}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-line space-y-2">
                  <div className="w-full h-1.5 bg-subtle rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted tabular-nums">
                    <span>{g.memberCount} member(s)</span>
                    <span>
                      {g.taskStats?.completedTasks || 0}/{g.taskStats?.totalTasks || 0} done ({rate}%)
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Group Workspace">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="grp-name" className="tf-label">
              Workspace Name *
            </label>
            <input
              id="grp-name"
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Core Engineering Sprint"
              className="tf-input"
            />
          </div>
          <div>
            <label htmlFor="grp-desc" className="tf-label">
              Description
            </label>
            <textarea
              id="grp-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Shared roadmap, sprint tasks, and release checklists..."
              className="tf-input"
            />
          </div>
          <div>
            <span className="tf-label">Workspace Badge Color</span>
            <div className="flex flex-wrap gap-2.5">
              {GROUP_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Select color ${color}`}
                  onClick={() => setForm({ ...form, avatarColor: color })}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    form.avatarColor === color
                      ? 'ring-2 ring-offset-2 ring-offset-card ring-ink scale-110'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-line">
            <button type="button" onClick={() => setCreateOpen(false)} className="tf-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="tf-btn-primary">
              {creating && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Workspace
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
