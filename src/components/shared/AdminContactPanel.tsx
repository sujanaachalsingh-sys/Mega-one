import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../api.ts';
import type {
  AdminContactCandidate,
  AdminContactCategory,
  AdminContactDirectory,
  AdminContactThread,
  User,
} from '../../types.ts';

const CONTACT_CATEGORIES: AdminContactCategory[] = [
  'General Inquiry',
  'Academic & Exam',
  'Fee & Scholarship',
  'ID & Verification',
  'Disciplinary / Conduct',
  'Attendance Follow-up',
  'Emergency / Urgent',
];

interface AdminContactPanelProps {
  user: User;
  preselectedUserId?: number | null;
  onClearPreselectedUser?: () => void;
}

export function AdminContactPanel({
  user,
  preselectedUserId = null,
  onClearPreselectedUser,
}: AdminContactPanelProps) {
  const [threads, setThreads] = useState<AdminContactThread[]>([]);
  const [contacts, setContacts] = useState<AdminContactCandidate[]>([]);
  const [directory, setDirectory] = useState<AdminContactDirectory | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'replied' | 'resolved'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'direct' | 'group' | 'visitor'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Composer state
  const [showComposer, setShowComposer] = useState(Boolean(preselectedUserId));
  const [targetType, setTargetType] = useState<'user' | 'role_group'>('user');
  const [contactRoleFilter, setContactRoleFilter] = useState<'all' | 'student' | 'teacher' | 'staff'>('all');
  const [contactSearch, setContactSearch] = useState('');
  const [targetUserId, setTargetUserId] = useState<string>(preselectedUserId ? String(preselectedUserId) : '');
  const [targetRole, setTargetRole] = useState<'all' | 'student' | 'teacher' | 'staff'>('student');
  const [targetFaculty, setTargetFaculty] = useState('');
  const [category, setCategory] = useState<AdminContactCategory>('General Inquiry');
  const [priority, setPriority] = useState<'normal' | 'important' | 'urgent'>('normal');
  const [subject, setSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [sending, setSending] = useState(false);

  // Reply state
  const [replyOpenId, setReplyOpenId] = useState<number | null>(null);
  const [replyTextById, setReplyTextById] = useState<Record<number, string>>({});
  const [replyingId, setReplyingId] = useState<number | null>(null);

  // Admin office contact directory editor
  const [editingDirectory, setEditingDirectory] = useState(false);
  const [dirForm, setDirForm] = useState<AdminContactDirectory>({
    email: '',
    phone: '',
    emergencyPhone: '',
    officeHours: '',
    location: '',
  });
  const [savingDir, setSavingDir] = useState(false);

  const isAdmin = user.role === 'admin';

  useEffect(() => {
    if (preselectedUserId) {
      setShowComposer(true);
      setTargetType('user');
      setTargetUserId(String(preselectedUserId));
      onClearPreselectedUser?.();
    }
  }, [preselectedUserId]);

  async function loadThreads() {
    setLoading(true);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const res = await apiFetch<{
        threads: AdminContactThread[];
        contacts: AdminContactCandidate[];
        directory: AdminContactDirectory;
      }>(`/api/admin-contact/threads${qs}`);
      setThreads(res.threads || []);
      setContacts(res.contacts || []);
      setDirectory(res.directory || null);
      if (res.directory) {
        setDirForm(res.directory);
      }
      if (!targetUserId && res.contacts && res.contacts.length > 0 && !preselectedUserId) {
        setTargetUserId(String(res.contacts[0].id));
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load administration contact desk.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadThreads();
  }, [statusFilter]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return contacts.filter((c) => {
      if (contactRoleFilter !== 'all' && c.role !== contactRoleFilter) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.institutional_code.toLowerCase().includes(q) ||
        (c.faculty && c.faculty.toLowerCase().includes(q)) ||
        (c.department && c.department.toLowerCase().includes(q))
      );
    });
  }, [contacts, contactRoleFilter, contactSearch]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (typeFilter === 'direct' && t.target_type !== 'user' && t.target_type !== 'admin_office') return false;
      if (typeFilter === 'group' && t.target_type !== 'role_group') return false;
      if (typeFilter === 'visitor' && t.initiated_by_role !== 'visitor') return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.target_user_name && t.target_user_name.toLowerCase().includes(q)) ||
        (t.target_user_code && t.target_user_code.toLowerCase().includes(q)) ||
        (t.creator_name && t.creator_name.toLowerCase().includes(q)) ||
        (t.visitor_name && t.visitor_name.toLowerCase().includes(q)) ||
        (t.visitor_email && t.visitor_email.toLowerCase().includes(q))
      );
    });
  }, [threads, typeFilter, searchQuery]);

  async function handleCreateThread(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSending(true);
    try {
      const res = await apiFetch<{ id: number; recipientCount?: number }>('/api/admin-contact/threads', {
        method: 'POST',
        body: JSON.stringify(
          isAdmin
            ? {
                targetType,
                targetUserId: targetType === 'user' ? Number(targetUserId) : undefined,
                targetRole: targetType === 'role_group' ? targetRole : undefined,
                targetFaculty: targetType === 'role_group' && targetRole === 'student' ? targetFaculty : '',
                category,
                priority,
                subject,
                message: messageBody,
              }
            : {
                category,
                priority,
                subject,
                message: messageBody,
              }
        ),
      });
      setSubject('');
      setMessageBody('');
      setShowComposer(false);
      setSuccess(
        isAdmin
          ? targetType === 'role_group'
            ? `Administration dispatch sent to ${res.recipientCount ?? 0} campus members.`
            : 'Direct message sent and recipient notified.'
          : 'Your message has been delivered to Mega College Administration.'
      );
      await loadThreads();
    } catch (err: any) {
      setError(err.message || 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleSendReply(e: FormEvent, threadId: number) {
    e.preventDefault();
    const text = (replyTextById[threadId] || '').trim();
    if (text.length < 2) return;
    setError('');
    setSuccess('');
    setReplyingId(threadId);
    try {
      await apiFetch(`/api/admin-contact/threads/${threadId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      });
      setReplyTextById({ ...replyTextById, [threadId]: '' });
      setReplyOpenId(null);
      setSuccess('Reply sent.');
      await loadThreads();
    } catch (err: any) {
      setError(err.message || 'Failed to post reply.');
    } finally {
      setReplyingId(null);
    }
  }

  async function handleUpdateStatus(threadId: number, status: 'open' | 'replied' | 'resolved') {
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/admin-contact/threads/${threadId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Conversation marked as ${status}.`);
      await loadThreads();
    } catch (err: any) {
      setError(err.message || 'Unable to update conversation status.');
    }
  }

  async function handleSaveDirectory(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSavingDir(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          settings: {
            admin_contact_email: dirForm.email.trim(),
            admin_contact_phone: dirForm.phone.trim(),
            admin_emergency_phone: dirForm.emergencyPhone.trim(),
            admin_office_hours: dirForm.officeHours.trim(),
            admin_office_location: dirForm.location.trim(),
          },
        }),
      });
      setEditingDirectory(false);
      setSuccess('Official Administration contact details updated across campus portals and landing page.');
      await loadThreads();
    } catch (err: any) {
      setError(err.message || 'Failed to update office contact directory.');
    } finally {
      setSavingDir(false);
    }
  }

  const openCount = threads.filter((t) => t.status === 'open').length;
  const repliedCount = threads.filter((t) => t.status === 'replied').length;
  const resolvedCount = threads.filter((t) => t.status === 'resolved').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">
            {isAdmin ? 'Administration Contact & Outreach Desk' : 'Contact Campus Administration'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {isAdmin
              ? 'Directly contact students, teachers, or staff, dispatch role/faculty notices, and reply to campus inquiries'
              : 'Receive official dispatches from Central Administration or send direct messages to the Administration Office'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowComposer(!showComposer)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showComposer ? 'Close Composer' : isAdmin ? 'Contact Member / Group' : 'Message Administration'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {success}
        </div>
      )}

      {/* Official Administration Contact Card */}
      {directory && (
        <div className="glass-panel rounded-xl p-5 space-y-4 border border-cyan-500/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Building2 className="w-4 h-4 text-cyan-400" />
              Official Central Administration Office Directory
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setEditingDirectory(!editingDirectory)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
              >
                <Edit3 className="w-3.5 h-3.5 text-cyan-400" />
                {editingDirectory ? 'Cancel Edit' : 'Edit Contact Info'}
              </button>
            )}
          </div>

          {!editingDirectory ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-1">
                <p className="text-slate-400 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-cyan-400" />
                  Administration Email
                </p>
                <a href={`mailto:${directory.email}`} className="font-mono text-cyan-200 hover:underline break-all block">
                  {directory.email}
                </a>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-1">
                <p className="text-slate-400 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-cyan-400" />
                  Office Phone &amp; Hotline
                </p>
                <p className="font-mono text-white">{directory.phone}</p>
                <p className="font-mono text-[11px] text-amber-300">Urgent: {directory.emergencyPhone}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-1">
                <p className="text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-cyan-400" />
                  Office Hours
                </p>
                <p className="text-white font-medium">{directory.officeHours}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-1">
                <p className="text-slate-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                  Campus Desk Location
                </p>
                <p className="text-slate-200">{directory.location}</p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveDirectory} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Administration Email</label>
                <input
                  type="email"
                  required
                  value={dirForm.email}
                  onChange={(e) => setDirForm({ ...dirForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Office Phone</label>
                <input
                  type="text"
                  required
                  value={dirForm.phone}
                  onChange={(e) => setDirForm({ ...dirForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Emergency / Urgent Hotline</label>
                <input
                  type="text"
                  required
                  value={dirForm.emergencyPhone}
                  onChange={(e) => setDirForm({ ...dirForm, emergencyPhone: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Office Hours</label>
                <input
                  type="text"
                  required
                  value={dirForm.officeHours}
                  onChange={(e) => setDirForm({ ...dirForm, officeHours: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">Office Location</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={dirForm.location}
                    onChange={(e) => setDirForm({ ...dirForm, location: e.target.value })}
                    className="flex-1 px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                  <button
                    type="submit"
                    disabled={savingDir}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap"
                  >
                    {savingDir ? 'Saving...' : 'Save Info'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Conversations', value: threads.length, sub: 'In current view', color: 'text-white' },
          { label: 'Open / Pending', value: openCount, sub: 'Awaiting attention', color: 'text-amber-300' },
          { label: 'Active Replies', value: repliedCount, sub: 'Two-way threads', color: 'text-cyan-300' },
          { label: 'Resolved', value: resolvedCount, sub: 'Completed inquiries', color: 'text-emerald-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${kpi.color}`}>{kpi.value}</p>
            <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Composer */}
      {showComposer && (
        <form onSubmit={handleCreateThread} className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Send className="w-4 h-4 text-cyan-400" />
              {isAdmin ? 'Initiate Administration Contact' : 'Send Message to Campus Administration'}
            </div>

            {isAdmin && (
              <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTargetType('user')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    targetType === 'user' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Direct Individual
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType('role_group')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    targetType === 'role_group' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Group / Role Dispatch
                </button>
              </div>
            )}
          </div>

          {isAdmin && targetType === 'user' && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-cyan-300">
                  Select Student, Teacher, or Staff Member to Contact
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={contactRoleFilter}
                    onChange={(e) => setContactRoleFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="all">All Roles</option>
                    <option value="student">Students</option>
                    <option value="teacher">Teachers</option>
                    <option value="staff">Staff</option>
                  </select>
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder="Filter by name, ID, email..."
                    className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
              <select
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
              >
                <option value="">-- Choose a campus member --</option>
                {filteredContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} · {c.role.toUpperCase()} ({c.institutional_code}) — {c.email}
                    {c.faculty ? ` · ${c.faculty}` : c.department ? ` · ${c.department}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isAdmin && targetType === 'role_group' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Campus Group</label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="all">All Campus Members (Students, Teachers &amp; Staff)</option>
                  <option value="student">All Students</option>
                  <option value="teacher">All Teachers</option>
                  <option value="staff">All Staff</option>
                </select>
              </div>
              {targetRole === 'student' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Filter Faculty (optional)</label>
                  <select
                    value={targetFaculty}
                    onChange={(e) => setTargetFaculty(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="">All Faculties</option>
                    <option value="BSc.CSIT">BSc.CSIT</option>
                    <option value="BCA">BCA</option>
                    <option value="BBA">BBA</option>
                    <option value="BBM">BBM</option>
                    <option value="BBS">BBS</option>
                    <option value="+2 Science">+2 Science</option>
                    <option value="+2 Management">+2 Management</option>
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdminContactCategory)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {CONTACT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={150}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Exam admit card / Document verification"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Message</label>
            <textarea
              required
              minLength={5}
              maxLength={3000}
              rows={4}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder={
                isAdmin
                  ? 'Write an official administration message, follow-up, or appointment instruction...'
                  : 'Write your inquiry or message for Mega College Central Administration...'
              }
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Sending...' : isAdmin ? 'Send Administration Message' : 'Send to Administration'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
            {(['all', 'open', 'replied', 'resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                  statusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {isAdmin && (
            <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
              {([
                ['all', 'All Types'],
                ['direct', '1-on-1'],
                ['group', 'Dispatches'],
                ['visitor', 'Public Inquiries'],
              ] as const).map(([tf, label]) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTypeFilter(tf)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    typeFilter === tf ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search subject, member, ID, email..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      {/* Threads List */}
      {loading ? (
        <div className="glass-panel rounded-xl p-8 text-sm text-slate-400">Loading administration messages...</div>
      ) : filteredThreads.length === 0 ? (
        <div className="glass-panel rounded-xl p-8 text-center space-y-2">
          <p className="text-sm text-slate-300">No administration contact threads match this filter.</p>
          {!showComposer && (
            <button
              type="button"
              onClick={() => setShowComposer(true)}
              className="mt-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
            >
              {isAdmin ? 'Start New Outreach Message' : 'Contact Administration Now'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredThreads.map((t) => {
            const isGroup = t.target_type === 'role_group';
            const isVisitor = t.initiated_by_role === 'visitor';
            const canReplyDirectly = isAdmin || !isGroup;

            const participantLabel = isVisitor
              ? `Visitor Inquiry: ${t.visitor_name} (${t.visitor_email}${t.visitor_phone ? ` · ${t.visitor_phone}` : ''})`
              : isGroup
                ? `Campus Dispatch → ${t.target_role === 'all' ? 'All Members' : `${t.target_role.toUpperCase()}s`}${
                    t.target_faculty ? ` · ${t.target_faculty}` : ''
                  }`
                : t.target_type === 'user'
                  ? `Admin ↔ ${t.target_user_name || 'Member'} (${t.target_user_code || t.target_user_role || ''})`
                  : `${t.creator_name || 'Campus Member'} (${t.creator_code || t.initiated_by_role}) → Administration`;

            return (
              <article key={t.id} className="glass-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{t.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          t.priority === 'urgent'
                            ? 'text-red-400 font-semibold'
                            : t.priority === 'important'
                              ? 'text-amber-300 font-medium'
                              : 'text-slate-400'
                        }
                      >
                        {t.priority}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        {isGroup ? <Users className="w-3.5 h-3.5 text-cyan-400" /> : <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />}
                        {participantLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{t.updated_at}</span>
                    </div>
                    <h3 className="text-base font-bold text-white break-words">{t.subject}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold capitalize border ${
                        t.status === 'resolved'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : t.status === 'replied'
                            ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200'
                            : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      {t.status === 'resolved' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      {t.status}
                    </span>

                    {canReplyDirectly && (
                      <button
                        type="button"
                        onClick={() => setReplyOpenId(replyOpenId === t.id ? null : t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {replyOpenId === t.id ? 'Close' : 'Reply'}
                      </button>
                    )}

                    {!isAdmin && isGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowComposer(true);
                          setCategory(t.category);
                          setSubject(`Re: ${t.subject}`.slice(0, 140));
                          setMessageBody('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/15"
                      >
                        Reply Privately to Admin
                      </button>
                    )}

                    {t.status !== 'resolved' ? (
                      (isAdmin || (!isGroup && (t.created_by === user.id || t.target_user_id === user.id))) && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(t.id, 'resolved')}
                          className="px-2.5 py-1 text-xs font-semibold rounded-md border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15"
                        >
                          Mark Resolved
                        </button>
                      )
                    ) : (
                      isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(t.id, 'open')}
                          className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-700 text-slate-300 hover:text-white"
                        >
                          Reopen
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Messages */}
                <div className="space-y-2.5">
                  {t.messages.map((m) => {
                    const isAdminMsg = m.sender_role === 'admin';
                    return (
                      <div
                        key={m.id}
                        className={`rounded-lg border p-3.5 space-y-1 ${
                          isAdminMsg
                            ? 'border-cyan-500/25 bg-cyan-950/20'
                            : 'border-slate-800 bg-slate-950/55'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold ${isAdminMsg ? 'text-cyan-300' : 'text-slate-200'}`}>
                            {m.sender_name}{' '}
                            <span className="text-[11px] font-normal uppercase text-slate-400">
                              ({m.sender_role})
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">{m.created_at}</span>
                        </div>
                        <p className="text-sm text-slate-100 whitespace-pre-line break-words leading-relaxed">{m.body}</p>
                      </div>
                    );
                  })}
                </div>

                {isVisitor && (
                  <p className="text-[11px] text-amber-300/90">
                    Note: Public visitor inquiries receive replies via their listed email ({t.visitor_email}) and internal notes recorded here.
                  </p>
                )}

                {replyOpenId === t.id && canReplyDirectly && (
                  <form onSubmit={(e) => handleSendReply(e, t.id)} className="border-t border-slate-800 pt-3.5 space-y-2.5">
                    <textarea
                      required
                      minLength={2}
                      maxLength={3000}
                      rows={3}
                      value={replyTextById[t.id] || ''}
                      onChange={(e) => setReplyTextById({ ...replyTextById, [t.id]: e.target.value })}
                      placeholder={isAdmin ? 'Write official administration reply...' : 'Write your reply to Administration...'}
                      className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={replyingId === t.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {replyingId === t.id ? 'Sending...' : 'Send Reply'}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
