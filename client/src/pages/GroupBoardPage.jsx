import { lazy, Suspense, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Plus,
  UserPlus,
  Users,
  MessageSquare,
  Activity,
  BarChart3,
  Trash2,
  Send,
  Flag,
  Pencil,
  Settings,
  Shield,
} from 'lucide-react';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import {
  Avatar,
  AvatarGroup,
  ErrorState,
  LoadingSpinner,
  Modal,
  PriorityBadge,
} from '../components/ui/Common';
import QuickTaskBar from '../components/tasks/QuickTaskBar';

const TaskModal = lazy(() => import('../components/tasks/TaskModal'));

export default function GroupBoardPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const socket = useSocket();
  const toast = useToast();
  const { user } = useSelector((state) => state.auth);

  const [detail, setDetail] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('board');

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [draftTask, setDraftTask] = useState(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ identifier: '', role: 'member' });

  const [selectedTaskForComments, setSelectedTaskForComments] = useState(null);
  const [taskDetail, setTaskDetail] = useState(null);
  const [commentText, setCommentText] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [groupSettingsForm, setGroupSettingsForm] = useState({
    name: '',
    description: '',
    allowMemberInvite: false,
    allowMemberTaskDelete: false,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadGroup = async () => {
    setError('');
    try {
      const [grpRes, catRes] = await Promise.all([
        api.get(`/groups/${id}`),
        api.get('/categories'),
      ]);
      setDetail(grpRes.data);
      setCategories(catRes.data.categories || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load workspace';
      setError(msg);
      toast.error(msg);
      navigate('/groups');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroup();
  }, [id]);

  useEffect(() => {
    if (!socket || !id) return undefined;
    socket.emit('group:join', id);

    const refresh = () => loadGroup();
    socket.on('group:task_created', refresh);
    socket.on('group:task_updated', refresh);
    socket.on('group:task_deleted', refresh);
    socket.on('group:member_joined', refresh);
    socket.on('group:member_removed', refresh);
    socket.on('group:member_updated', refresh);
    socket.on('group:updated', refresh);
    socket.on('group:comment_deleted', (payload) => {
      if (selectedTaskForComments && String(payload.taskId) === String(selectedTaskForComments._id)) {
        openTaskComments(selectedTaskForComments);
      }
      refresh();
    });
    socket.on('group:comment_added', (payload) => {
      if (selectedTaskForComments && String(payload.taskId) === String(selectedTaskForComments._id)) {
        openTaskComments(selectedTaskForComments);
      }
      refresh();
    });

    return () => {
      socket.emit('group:leave', id);
      socket.off('group:task_created', refresh);
      socket.off('group:task_updated', refresh);
      socket.off('group:task_deleted', refresh);
      socket.off('group:member_joined', refresh);
      socket.off('group:member_removed', refresh);
      socket.off('group:member_updated', refresh);
      socket.off('group:updated', refresh);
      socket.off('group:comment_deleted');
      socket.off('group:comment_added');
    };
  }, [socket, id, selectedTaskForComments?._id]);

  const openTaskComments = async (task) => {
    setSelectedTaskForComments(task);
    try {
      const { data } = await api.get(`/tasks/${task._id}`);
      setTaskDetail(data.task);
    } catch {
      toast.error('Failed to load task comments');
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || !selectedTaskForComments) return;
    try {
      await api.post(`/groups/tasks/${selectedTaskForComments._id}/comments`, {
        content: commentText,
      });
      setCommentText('');
      openTaskComments(selectedTaskForComments);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to post comment');
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/groups/${id}/invite`, inviteForm);
      toast.success('Invitation sent');
      setInviteOpen(false);
      setInviteForm({ identifier: '', role: 'member' });
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invite failed');
    }
  };

  const handleMoveStatus = async (taskId, status) => {
    try {
      await api.patch(`/tasks/${taskId}`, { status });
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update status');
    }
  };

  const handleRoleChange = async (userId, role) => {
    try {
      await api.patch(`/groups/${id}/members/${userId}`, { role });
      toast.success('Role updated');
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Role update failed');
    }
  };

  const handleRemoveMember = async (userId) => {
    if (!window.confirm('Remove this member from the workspace?')) return;
    try {
      await api.delete(`/groups/${id}/members/${userId}`);
      toast.success('Member removed');
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Remove failed');
    }
  };

  const handleReportTask = async (taskId) => {
    const reason = window.prompt('Reason for reporting this content to the administrator:');
    if (!reason || reason.trim().length < 5) return;
    try {
      await api.post('/notifications/report', { targetType: 'task', targetId: taskId, reason });
      toast.success('Content reported for admin review');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to report');
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm('Delete this shared task permanently?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      toast.success('Shared task deleted');
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete task');
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await api.delete(`/groups/comments/${commentId}`);
      toast.success('Comment deleted');
      if (selectedTaskForComments) openTaskComments(selectedTaskForComments);
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete comment');
    }
  };

  const openGroupSettings = () => {
    if (!detail?.group) return;
    setGroupSettingsForm({
      name: detail.group.name || '',
      description: detail.group.description || '',
      allowMemberInvite: Boolean(detail.group.settings?.allowMemberInvite),
      allowMemberTaskDelete: Boolean(detail.group.settings?.allowMemberTaskDelete),
    });
    setSettingsOpen(true);
  };

  const handleSaveGroupSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.patch(`/groups/${id}`, {
        name: groupSettingsForm.name,
        description: groupSettingsForm.description,
        settings: {
          allowMemberInvite: groupSettingsForm.allowMemberInvite,
          allowMemberTaskDelete: groupSettingsForm.allowMemberTaskDelete,
        },
      });
      toast.success('Workspace settings updated');
      setSettingsOpen(false);
      loadGroup();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update workspace');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!window.confirm('Delete this entire group workspace and all its tasks? This cannot be undone.')) {
      return;
    }
    try {
      await api.delete(`/groups/${id}`);
      toast.success('Workspace deleted');
      navigate('/groups');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete workspace');
    }
  };

  if (loading) return <LoadingSpinner label="Loading workspace..." />;
  if (error) return <ErrorState title="Workspace unavailable" description={error} onRetry={loadGroup} />;
  if (!detail) return null;

  const { group, members, memberContributions, tasks, activities, analytics } = detail;
  const currentUserId = String(user?.id || user?._id || '');
  const isOwner = group.myRole === 'owner';
  const isOwnerOrAdmin = ['owner', 'admin'].includes(group.myRole);
  const canInvite = isOwnerOrAdmin || Boolean(group.settings?.allowMemberInvite);
  const canDeleteTask = (t) =>
    isOwnerOrAdmin ||
    Boolean(group.settings?.allowMemberTaskDelete) ||
    String(t.user?._id || t.user) === currentUserId;
  const canRemoveMember = (mc) =>
    mc.role !== 'owner' &&
    (isOwner ||
      (group.myRole === 'admin' && mc.role === 'member') ||
      String(mc.user?._id) === currentUserId);
  const memberUsers = members.map((m) => m.user).filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="tf-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div
            className="w-12 h-12 rounded-2xl text-white font-bold text-xl flex items-center justify-center shrink-0 shadow-card"
            style={{ backgroundColor: group.avatarColor || '#B85526' }}
          >
            {group.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-ink truncate">
                {group.name}
              </h1>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-primary-soft text-primary font-semibold capitalize">
                {group.myRole}
              </span>
            </div>
            <p className="text-sm text-muted mt-0.5 line-clamp-2">
              {group.description || 'Collaborative workspace'}
            </p>
            <div className="mt-2.5 flex items-center gap-3">
              <AvatarGroup users={memberUsers} max={5} />
              <span className="text-xs text-muted">{members.length} member(s)</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isOwnerOrAdmin && (
            <button
              type="button"
              onClick={openGroupSettings}
              className="tf-btn-secondary text-xs sm:text-sm"
            >
              <Settings className="w-4 h-4" /> Workspace Settings
            </button>
          )}
          {canInvite && (
            <button
              type="button"
              onClick={() => {
                setInviteForm({ identifier: '', role: 'member' });
                setInviteOpen(true);
              }}
              className="tf-btn-secondary text-xs sm:text-sm"
            >
              <UserPlus className="w-4 h-4" /> Invite Member
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
            className="tf-btn-primary text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4" /> New Shared Task
          </button>
        </div>
      </div>

      {/* Role Permissions Indicator */}
      <div className="px-4 py-2.5 rounded-xl bg-elevated border border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="inline-flex items-center gap-2">
          <Shield className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>
            Your group role: <strong className="text-ink capitalize">{group.myRole}</strong>
          </span>
        </span>
        <span className="text-[11px]">
          {isOwner
            ? 'Full workspace control: manage roles, settings, members, tasks & delete workspace.'
            : group.myRole === 'admin'
            ? 'Group Admin: invite members, edit workspace settings, remove members & moderate tasks/comments.'
            : 'Member: collaborate on shared tasks & discussions; delete own tasks/comments.'}
        </span>
      </div>

      {/* Group Productivity Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
        {[
          { label: 'Total Group Tasks', value: analytics.totalTasks },
          { label: 'Completed', value: analytics.completedTasks },
          { label: 'In Progress', value: analytics.inProgressTasks },
          { label: 'Completion Rate', value: `${analytics.completionRate}%` },
        ].map((s) => (
          <div key={s.label} className="tf-card p-4">
            <p className="text-xs text-muted font-medium">{s.label}</p>
            <p className="font-display text-2xl font-bold mt-1.5 text-ink tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-line pb-2.5 overflow-x-auto no-scrollbar">
        {[
          { key: 'board', label: 'Shared Kanban Board', icon: BarChart3 },
          { key: 'members', label: `Members (${members.length})`, icon: Users },
          { key: 'activity', label: 'Activity Timeline', icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                tab === t.key
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted hover:text-ink hover:bg-subtle'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'board' && (
        <div className="space-y-4">
          <QuickTaskBar
            scope="group"
            groupId={id}
            placeholder={`Add a shared task to ${group.name}…`}
            onCreated={loadGroup}
            onOpenDetailed={(draft) => {
              setEditingTask(null);
              setDraftTask(draft);
              setTaskModalOpen(true);
            }}
          />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[
            { key: 'todo', title: 'To Do', accent: 'border-t-line' },
            { key: 'in_progress', title: 'In Progress', accent: 'border-t-accent' },
            { key: 'completed', title: 'Completed', accent: 'border-t-primary' },
          ].map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className={`tf-card border-t-4 ${col.accent} p-4 space-y-3 min-w-0`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-ink">{col.title}</h3>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-subtle text-muted font-semibold tabular-nums">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {colTasks.length === 0 ? (
                    <p className="text-xs text-muted text-center py-6 border border-dashed border-line rounded-xl">
                      No tasks in {col.title}
                    </p>
                  ) : (
                    colTasks.map((t) => (
                      <div
                        key={t._id}
                        className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 hover:border-primary/40 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold text-sm text-ink break-words min-w-0">{t.title}</h4>
                          <PriorityBadge priority={t.priority} />
                        </div>
                        {t.description && (
                          <p className="text-xs text-muted line-clamp-2">{t.description}</p>
                        )}

                        {t.assignedTo?.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {t.assignedTo.map((a) => (
                              <span
                                key={a._id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-soft text-primary text-[11px] font-medium"
                              >
                                @{a.username}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-line">
                          <select
                            aria-label={`Move ${t.title}`}
                            value={t.status}
                            onChange={(e) => handleMoveStatus(t._id, e.target.value)}
                            className="tf-select text-xs px-2 py-1"
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openTaskComments(t)}
                              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-subtle"
                              title="Comments"
                              aria-label="Open task comments"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTask(t);
                                setTaskModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-subtle"
                              title="Edit"
                              aria-label="Edit shared task"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {canDeleteTask(t) && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTask(t._id)}
                                className="p-1.5 rounded-lg text-muted hover:text-warning hover:bg-warning-soft"
                                title="Delete task"
                                aria-label="Delete shared task"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleReportTask(t._id)}
                              className="p-1.5 rounded-lg text-muted hover:text-warning hover:bg-warning-soft"
                              title="Report"
                              aria-label="Report task"
                            >
                              <Flag className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </div>
      )}

      {tab === 'members' && (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block tf-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-elevated text-xs uppercase tracking-wider text-muted border-b border-line">
                <tr>
                  <th className="text-left px-5 py-3.5 font-semibold">Member</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Role</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Assigned</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Completed</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Completion Rate</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {memberContributions.map((mc) => (
                  <tr key={mc.user?._id} className="hover:bg-elevated/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={mc.user?.name} size="sm" />
                        <div>
                          <p className="font-semibold text-ink">{mc.user?.name}</p>
                          <p className="text-xs text-muted">@{mc.user?.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {group.myRole === 'owner' && mc.role !== 'owner' ? (
                        <select
                          aria-label={`Change role for ${mc.user?.name}`}
                          value={mc.role}
                          onChange={(e) => handleRoleChange(mc.user._id, e.target.value)}
                          className="tf-select px-2.5 py-1 text-xs"
                        >
                          <option value="admin">Admin</option>
                          <option value="member">Member</option>
                        </select>
                      ) : (
                        <span className="capitalize text-xs font-semibold px-2.5 py-1 rounded-full bg-subtle text-ink">
                          {mc.role}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-ink">{mc.assignedCount}</td>
                    <td className="px-5 py-3.5 tabular-nums text-ink">{mc.completedCount}</td>
                    <td className="px-5 py-3.5 tabular-nums font-semibold text-primary">
                      {mc.completionRate}%
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {canRemoveMember(mc) && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(mc.user._id)}
                          className="text-warning hover:bg-warning-soft p-2 rounded-lg transition-colors"
                          title={String(mc.user?._id) === currentUserId ? 'Leave group' : 'Remove member'}
                          aria-label={String(mc.user?._id) === currentUserId ? 'Leave group' : 'Remove member'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Member Cards */}
          <div className="md:hidden space-y-3">
            {memberContributions.map((mc) => (
              <div key={mc.user?._id} className="tf-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={mc.user?.name} size="md" />
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-ink truncate">{mc.user?.name}</p>
                      <p className="text-xs text-muted truncate">@{mc.user?.username}</p>
                    </div>
                  </div>
                  {canRemoveMember(mc) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(mc.user._id)}
                      className="text-warning hover:bg-warning-soft p-2 rounded-lg shrink-0"
                      aria-label="Remove member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs">
                  <div>
                    {group.myRole === 'owner' && mc.role !== 'owner' ? (
                      <select
                        value={mc.role}
                        onChange={(e) => handleRoleChange(mc.user._id, e.target.value)}
                        className="tf-select px-2.5 py-1 text-xs"
                      >
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                      </select>
                    ) : (
                      <span className="capitalize font-semibold px-2.5 py-1 rounded-full bg-subtle text-ink">
                        {mc.role}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-muted tabular-nums">
                    <span>Assigned: <strong className="text-ink">{mc.assignedCount}</strong></span>
                    <span>Done: <strong className="text-ink">{mc.completedCount}</strong></span>
                    <span className="font-semibold text-primary">{mc.completionRate}%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'activity' && (
        <div className="tf-card p-5 sm:p-6">
          {activities.length === 0 ? (
            <p className="text-sm text-muted text-center py-8">No group activity yet.</p>
          ) : (
            <ol className="relative border-l border-line ml-2.5 space-y-5">
              {activities.map((a) => (
                <li key={a._id} className="pl-5 relative">
                  <span
                    className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-card"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-ink leading-relaxed">{a.description}</p>
                  <span className="text-xs text-muted mt-0.5 block">
                    {new Date(a.occurredAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {taskModalOpen && (
        <Suspense fallback={null}>
          <TaskModal
            open={taskModalOpen}
            onClose={() => {
              setTaskModalOpen(false);
              setDraftTask(null);
            }}
            task={editingTask}
            initialDraft={draftTask}
            scope="group"
            groupId={id}
            groupMembers={members}
            categories={categories}
            onSaved={loadGroup}
          />
        </Suspense>
      )}

      {/* Invite Modal */}
      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Member to Workspace">
        <form onSubmit={handleInvite} className="space-y-4">
          <div>
            <label htmlFor="invite-identifier" className="tf-label">
              Email or Username *
            </label>
            <input
              id="invite-identifier"
              type="text"
              required
              value={inviteForm.identifier}
              onChange={(e) => setInviteForm({ ...inviteForm, identifier: e.target.value })}
              placeholder="teammate@example.com or sam_ui"
              className="tf-input"
            />
          </div>
          <div>
            <label htmlFor="invite-role" className="tf-label">
              Role
            </label>
            <select
              id="invite-role"
              value={isOwnerOrAdmin ? inviteForm.role : 'member'}
              disabled={!isOwnerOrAdmin}
              onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
              className="tf-select w-full disabled:opacity-60"
            >
              <option value="member">Member</option>
              {isOwnerOrAdmin && <option value="admin">Admin</option>}
            </select>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-line">
            <button type="button" onClick={() => setInviteOpen(false)} className="tf-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="tf-btn-primary">
              Send Invite
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Comments Modal */}
      <Modal
        open={Boolean(selectedTaskForComments)}
        onClose={() => {
          setSelectedTaskForComments(null);
          setTaskDetail(null);
        }}
        title={selectedTaskForComments?.title || 'Task Discussion'}
        subtitle="Real-time group comments"
      >
        <div className="space-y-4">
          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {!taskDetail?.comments?.length ? (
              <p className="text-sm text-muted text-center py-6">
                No comments yet. Start the discussion!
              </p>
            ) : (
              taskDetail.comments.map((c) => {
                const canDeleteComment =
                  isOwnerOrAdmin || String(c.author?._id || c.author) === currentUserId;
                return (
                  <div key={c._id} className="p-3.5 rounded-xl bg-elevated border border-line">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted mb-1">
                      <span className="font-semibold text-ink">
                        {c.author?.name} (@{c.author?.username})
                      </span>
                      <div className="flex items-center gap-2">
                        <span>{new Date(c.createdAt).toLocaleString()}</span>
                        {canDeleteComment && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(c._id)}
                            aria-label="Delete comment"
                            className="text-muted hover:text-warning p-1 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-ink leading-relaxed break-words">{c.content}</p>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleAddComment} className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-line">
            <input
              type="text"
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              className="tf-input flex-1 min-w-0"
            />
            <button type="submit" className="tf-btn-primary px-4 shrink-0">
              <Send className="w-4 h-4" /> Send
            </button>
          </form>
        </div>
      </Modal>

      {/* Workspace Settings Modal (Owner & Group Admin) */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Workspace Settings"
        subtitle="Manage group metadata and member permissions"
      >
        <form onSubmit={handleSaveGroupSettings} className="space-y-4">
          <div>
            <label htmlFor="grp-edit-name" className="tf-label">
              Workspace Name *
            </label>
            <input
              id="grp-edit-name"
              type="text"
              required
              minLength={2}
              value={groupSettingsForm.name}
              onChange={(e) => setGroupSettingsForm({ ...groupSettingsForm, name: e.target.value })}
              className="tf-input"
            />
          </div>
          <div>
            <label htmlFor="grp-edit-desc" className="tf-label">
              Description
            </label>
            <textarea
              id="grp-edit-desc"
              rows={2}
              value={groupSettingsForm.description}
              onChange={(e) =>
                setGroupSettingsForm({ ...groupSettingsForm, description: e.target.value })
              }
              className="tf-input"
            />
          </div>
          <div className="space-y-2.5 pt-2 border-t border-line">
            <label className="flex items-center justify-between gap-3 text-sm text-ink cursor-pointer">
              <span>Allow regular members to invite teammates</span>
              <input
                type="checkbox"
                checked={groupSettingsForm.allowMemberInvite}
                onChange={(e) =>
                  setGroupSettingsForm({ ...groupSettingsForm, allowMemberInvite: e.target.checked })
                }
                className="rounded accent-primary w-4 h-4 shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm text-ink cursor-pointer">
              <span>Allow regular members to delete any shared task</span>
              <input
                type="checkbox"
                checked={groupSettingsForm.allowMemberTaskDelete}
                onChange={(e) =>
                  setGroupSettingsForm({
                    ...groupSettingsForm,
                    allowMemberTaskDelete: e.target.checked,
                  })
                }
                className="rounded accent-primary w-4 h-4 shrink-0"
              />
            </label>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-line">
            {isOwner ? (
              <button
                type="button"
                onClick={handleDeleteGroup}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-warning bg-warning-soft/60 hover:bg-warning-soft transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Workspace
              </button>
            ) : (
              <span />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <button type="button" onClick={() => setSettingsOpen(false)} className="tf-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={savingSettings} className="tf-btn-primary">
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
