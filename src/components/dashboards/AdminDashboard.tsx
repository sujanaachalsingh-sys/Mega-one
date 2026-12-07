import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Edit3,
  FileCheck2,
  Flame,
  HardDrive,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../api.ts';
import {
  type AnalyticsData,
  type AuditLogItem,
  type QRRecordItem,
  type QuestionItem,
  SUBJECT_OPTIONS,
  type User,
  type UserRole,
} from '../../types.ts';
import { evaluatePasswordStrength } from '../../utils/passwordStrength.ts';
import {
  KnowledgeLibraryPanel,
  NoticesPanel,
  ProfileSettingsPanel,
  SmartAnalyticsCharts,
} from '../shared/CampusSharedModules.tsx';
import { AdminContactPanel } from '../shared/AdminContactPanel.tsx';
import { ApplicationsPanel } from '../shared/ApplicationsPanel.tsx';
import { AttendancePanel } from '../shared/AttendancePanel.tsx';
import { ComplaintsPanel } from '../shared/ComplaintsPanel.tsx';
import { HomeworkPanel } from '../shared/HomeworkPanel.tsx';
import { ProgrammingLabPanel } from '../shared/ProgrammingLabPanel.tsx';
import { StaffQRTools, StaffVerificationQueue } from './StaffDashboard.tsx';

export type AdminTab =
  | 'overview'
  | 'analytics'
  | 'users'
  | 'contact'
  | 'questions'
  | 'complaints'
  | 'homework'
  | 'programming'
  | 'attendance'
  | 'applications'
  | 'notices'
  | 'resources'
  | 'qr'
  | 'audit'
  | 'settings'
  | 'profile';

interface AdminDashboardProps {
  user: User;
  profile: any;
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  onProfileUpdated: (user: User, profile: any) => void;
  onOpenDocs: () => void;
}

export function AdminDashboard({
  user,
  profile,
  activeTab,
  onTabChange,
  onProfileUpdated,
  onOpenDocs,
}: AdminDashboardProps) {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [qrRecords, setQrRecords] = useState<QRRecordItem[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Create user form
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newFaculty, setNewFaculty] = useState('BSc.CSIT');
  const [newSemester, setNewSemester] = useState('1st Semester');
  const [newDept, setNewDept] = useState('Computer Science');
  const [newInstitutionalCode, setNewInstitutionalCode] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  // Inline edit user ID / password reset
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editResetPassword, setEditResetPassword] = useState('');
  const [preselectedContactUserId, setPreselectedContactUserId] = useState<number | null>(null);

  // Admin doubt management state
  const [doubtSubjectFilter, setDoubtSubjectFilter] = useState('All');
  const [doubtStatusFilter, setDoubtStatusFilter] = useState<'all' | 'pending' | 'answered'>('all');
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [verifyAi, setVerifyAi] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);

  // Security & Backup Vault state
  const [securityOverview, setSecurityOverview] = useState<any | null>(null);
  const [backupsList, setBackupsList] = useState<
    Array<{
      filename: string;
      sizeBytes: number;
      createdAt: string;
      checksumSha256: string;
      totalRows: number;
    }>
  >([]);
  const [blockIpInput, setBlockIpInput] = useState('');
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [blockMinutesInput, setBlockMinutesInput] = useState('60');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [verifyingBackupFile, setVerifyingBackupFile] = useState<string | null>(null);
  const [backupVerifyMsg, setBackupVerifyMsg] = useState('');

  async function loadAdminOverview() {
    setError('');
    try {
      const results = await Promise.allSettled([
        apiFetch<AnalyticsData>('/api/admin/analytics'),
        apiFetch<{ users: any[] }>('/api/admin/users'),
        apiFetch<{ logs: AuditLogItem[] }>('/api/admin/audit-logs'),
        apiFetch<{ settings: Array<{ key: string; value: string }> }>('/api/admin/settings'),
        apiFetch<{ records: QRRecordItem[] }>('/api/qr/records'),
        apiFetch<{ questions: QuestionItem[] }>('/api/questions'),
        apiFetch<any>('/api/admin/security/overview'),
        apiFetch<{ backups: any[] }>('/api/admin/backups'),
      ]);

      if (results[0].status === 'fulfilled') setAnalytics(results[0].value);
      if (results[1].status === 'fulfilled') setUsersList(results[1].value.users);
      if (results[2].status === 'fulfilled') setAuditLogs(results[2].value.logs);
      if (results[3].status === 'fulfilled') {
        const map: Record<string, string> = {};
        for (const s of results[3].value.settings) map[s.key] = s.value;
        setSettingsMap(map);
      }
      if (results[4].status === 'fulfilled') setQrRecords(results[4].value.records);
      if (results[5].status === 'fulfilled') setQuestions(results[5].value.questions);
      if (results[6].status === 'fulfilled') setSecurityOverview(results[6].value);
      if (results[7].status === 'fulfilled') setBackupsList(results[7].value.backups || []);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAdminOverview();
  }, [activeTab]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newFullName,
          email: newEmail,
          password: newPassword,
          role: newRole,
          faculty: newFaculty,
          semester: newSemester,
          department: newDept,
          institutionalCode: newInstitutionalCode,
        }),
      });
      setNewFullName('');
      setNewEmail('');
      setNewPassword('');
      setNewInstitutionalCode('');
      setShowCreateUser(false);
      setMsg('New account created and recorded in audit log.');
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleSaveUserEdit(e: FormEvent, uId: number) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/admin/users/${uId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          institutionalCode: editCode.trim() || undefined,
          resetPassword: editResetPassword.trim() || undefined,
        }),
      });
      setEditingUserId(null);
      setEditCode('');
      setEditResetPassword('');
      setMsg('User ID / credentials updated and logged.');
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleToggleUserActive(u: any) {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.is_active }),
      });
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleChangeUserRole(uId: number, role: UserRole) {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${uId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleAdminAnswerQuestion(e: FormEvent, questionId: number) {
    e.preventDefault();
    setSubmittingAnswer(true);
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/questions/${questionId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ body: replyBody, isAiVerified: verifyAi }),
      });
      setReplyTargetId(null);
      setReplyBody('');
      setVerifyAi(false);
      setMsg('Academic response published.');
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingAnswer(false);
    }
  }

  async function handleDeleteQuestion(questionId: number) {
    setError('');
    try {
      await apiFetch(`/api/questions/${questionId}`, { method: 'DELETE' });
      setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      setMsg('Question removed from queue.');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings: settingsMap }),
      });
      setMsg('System settings updated.');
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDownloadBackup() {
    setError('');
    try {
      const token = getAuthToken();
      const res = await fetch('/api/admin/backup', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Backup download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mega-one-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg('Database JSON snapshot exported.');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateServerBackup() {
    setError('');
    setMsg('');
    setBackupVerifyMsg('');
    setCreatingBackup(true);
    try {
      const res = await apiFetch<{ backup: any }>('/api/admin/backups/create', { method: 'POST' });
      setMsg(`Encrypted-integrity snapshot created: ${res.backup.filename} (SHA-256 verified)`);
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message || 'Failed to create server backup.');
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleVerifyBackup(filename: string) {
    setError('');
    setBackupVerifyMsg('');
    setVerifyingBackupFile(filename);
    try {
      const res = await apiFetch<{ valid: boolean; checksumSha256?: string; reason?: string }>(
        `/api/admin/backups/${encodeURIComponent(filename)}/verify`,
        { method: 'POST' }
      );
      if (res.valid) {
        setBackupVerifyMsg(`Verified ${filename}: SHA-256 ${res.checksumSha256?.slice(0, 16)}... intact.`);
      } else {
        setError(`Backup integrity check failed for ${filename}: ${res.reason || 'Mismatch'}`);
      }
    } catch (err: any) {
      setError(err.message || 'Verification failed.');
    } finally {
      setVerifyingBackupFile(null);
    }
  }

  async function handleDownloadVaultBackup(filename: string) {
    setError('');
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(filename)}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Snapshot download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleBlockIp(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch('/api/admin/security/firewall/block', {
        method: 'POST',
        body: JSON.stringify({
          ip: blockIpInput.trim(),
          reason: blockReasonInput.trim() || 'Blocked manually by administrator',
          minutes: Number(blockMinutesInput) || 60,
        }),
      });
      setBlockIpInput('');
      setBlockReasonInput('');
      setMsg('IP address added to active WAF blocklist.');
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message || 'Unable to block IP address.');
    }
  }

  async function handleUnblockIp(ip: string) {
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/admin/security/firewall/unblock?ip=${encodeURIComponent(ip)}`, {
        method: 'DELETE',
      });
      setMsg(`Removed ${ip} from firewall blocklist.`);
      await loadAdminOverview();
    } catch (err: any) {
      setError(err.message || 'Unable to unblock IP address.');
    }
  }

  if (activeTab === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Smart Campus Analytics</h2>
            <p className="text-xs text-slate-400 mt-1">Live metrics computed directly from SQLite database tables</p>
          </div>
          <button
            type="button"
            onClick={loadAdminOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
        <SmartAnalyticsCharts data={analytics} />
      </div>
    );
  }

  if (activeTab === 'contact') {
    return (
      <AdminContactPanel
        user={user}
        preselectedUserId={preselectedContactUserId}
        onClearPreselectedUser={() => setPreselectedContactUserId(null)}
      />
    );
  }
  if (activeTab === 'notices') return <NoticesPanel user={user} />;
  if (activeTab === 'resources') return <KnowledgeLibraryPanel user={user} />;
  if (activeTab === 'complaints') return <ComplaintsPanel user={user} />;
  if (activeTab === 'homework') return <HomeworkPanel user={user} />;
  if (activeTab === 'programming') return <ProgrammingLabPanel user={user} />;
  if (activeTab === 'attendance') return <AttendancePanel user={user} />;
  if (activeTab === 'applications') return <ApplicationsPanel user={user} />;
  if (activeTab === 'profile') {
    return <ProfileSettingsPanel user={user} profile={profile} onProfileUpdated={onProfileUpdated} />;
  }
  if (activeTab === 'qr') {
    return (
      <div className="space-y-8">
        <StaffQRTools user={user} />
        <StaffVerificationQueue />
      </div>
    );
  }

  if (activeTab === 'questions') {
    const filteredQuestions = questions.filter((q) => {
      if (doubtSubjectFilter !== 'All' && q.subject !== doubtSubjectFilter) return false;
      if (doubtStatusFilter !== 'all' && q.status !== doubtStatusFilter) return false;
      return true;
    });
    const pendingTotal = questions.filter((q) => q.status === 'pending').length;

    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">
              Campus Student Doubts &amp; Moderation{' '}
              {pendingTotal > 0 && <span className="ml-2 text-xs font-mono text-amber-300">({pendingTotal} pending)</span>}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Review all student questions across subjects, publish verified answers, or moderate entries
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={doubtSubjectFilter}
              onChange={(e) => setDoubtSubjectFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            >
              <option value="All">All Subjects</option>
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
              {(['all', 'pending', 'answered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDoubtStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    doubtStatusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {msg}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {filteredQuestions.length === 0 ? (
          <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">
            No student questions match the selected filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((q) => (
              <article key={q.id} className="glass-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{q.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.student_name} ({q.student_code || 'Student'}
                        {q.faculty ? ` · ${q.faculty}` : ''})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={q.status === 'answered' ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        {q.status}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white break-words">{q.title}</h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTargetId(replyTargetId === q.id ? null : q.id);
                        setReplyBody(q.ai_draft_answer ? `${q.ai_draft_answer}\n\n[Admin/Faculty Verification]: ` : '');
                        setVerifyAi(Boolean(q.ai_draft_answer));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {replyTargetId === q.id ? 'Close' : 'Answer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      aria-label="Delete question"
                      className="p-1.5 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-300 whitespace-pre-line break-words">{q.body}</p>

                {q.answers.map((ans) => (
                  <div key={ans.id} className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-300">
                        {ans.teacher_name} {ans.is_ai_verified ? '· Verified AI Draft' : ''}
                      </span>
                      <span className="font-mono text-slate-400">{ans.created_at}</span>
                    </div>
                    <p className="text-sm text-slate-100 whitespace-pre-line break-words">{ans.body}</p>
                  </div>
                ))}

                {replyTargetId === q.id && (
                  <form onSubmit={(e) => handleAdminAnswerQuestion(e, q.id)} className="border-t border-slate-800 pt-4 space-y-3">
                    <textarea
                      required
                      rows={3}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write an official answer..."
                      className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={verifyAi}
                          onChange={(e) => setVerifyAi(e.target.checked)}
                          className="rounded border-slate-600 bg-slate-900 text-cyan-400"
                        />
                        Mark as Verified Response
                      </label>
                      <button
                        type="submit"
                        disabled={submittingAnswer}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submittingAnswer ? 'Publishing...' : 'Publish Answer'}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'users') {
    const q = userSearch.toLowerCase();
    const filtered = usersList.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.student_code && u.student_code.toLowerCase().includes(q)) ||
        (u.employee_code && u.employee_code.toLowerCase().includes(q)) ||
        (u.staff_code && u.staff_code.toLowerCase().includes(q))
      );
    });
    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">User &amp; Institutional ID Management</h2>
            <p className="text-xs text-slate-400 mt-1">
              Manage Student IDs, Teacher IDs, Staff IDs, role permissions, and password resets
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, ID, email, role..."
              className="px-3 py-2 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            />
            <button
              type="button"
              onClick={() => setShowCreateUser(!showCreateUser)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {showCreateUser ? 'Close' : 'Add User'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'student', 'teacher', 'staff', 'admin'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize border transition-colors ${
                roleFilter === r
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-white'
              }`}
            >
              {r === 'all' ? `All Users (${usersList.length})` : `${r}s`}
            </button>
          ))}
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {msg}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {showCreateUser && (
          <form onSubmit={handleCreateUser} className="glass-panel rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white">Provision New Account</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Full Name"
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email address"
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Initial password (min 8 chars)"
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              >
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
                <option value="staff">Staff</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            {newRole === 'student' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={newFaculty}
                  onChange={(e) => setNewFaculty(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="BSc.CSIT">BSc.CSIT</option>
                  <option value="BCA">BCA</option>
                  <option value="BBA">BBA</option>
                  <option value="BBM">BBM</option>
                  <option value="BBS">BBS</option>
                  <option value="+2 Science">+2 Science</option>
                  <option value="+2 Management">+2 Management</option>
                </select>
                <input
                  type="text"
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value)}
                  placeholder="Semester"
                  className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
                <input
                  type="text"
                  value={newInstitutionalCode}
                  onChange={(e) => setNewInstitutionalCode(e.target.value)}
                  placeholder="Student ID (optional, auto-assigned)"
                  className="px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white placeholder:font-sans"
                />
              </div>
            ) : newRole === 'admin' ? (
              <input
                type="text"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                placeholder="Department"
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value)}
                  placeholder="Department"
                  className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
                <input
                  type="text"
                  value={newInstitutionalCode}
                  onChange={(e) => setNewInstitutionalCode(e.target.value)}
                  placeholder={newRole === 'teacher' ? 'Teacher ID (optional, e.g. MC-FAC-0201)' : 'Staff ID (optional, e.g. MC-STF-0101)'}
                  className="px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white placeholder:font-sans"
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950">
                Create Account
              </button>
              {newPassword && (
                <span
                  className={`text-xs font-medium ${
                    evaluatePasswordStrength(newPassword).valid ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  Password Policy: {evaluatePasswordStrength(newPassword).label} (Requires 8+ chars, A-Z, a-z, 0-9 &amp; symbol)
                </span>
              )}
            </div>
          </form>
        )}

        <div className="glass-panel rounded-xl p-5 overflow-x-auto space-y-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">User</th>
                <th className="py-2.5 pr-3 font-medium">Email</th>
                <th className="py-2.5 pr-3 font-medium">Student / Teacher / Staff ID</th>
                <th className="py-2.5 pr-3 font-medium">Role</th>
                <th className="py-2.5 pr-3 font-medium">Status</th>
                <th className="py-2.5 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((u) => {
                const currentCode =
                  u.role === 'student'
                    ? u.student_code || 'MC-STUDENT'
                    : u.role === 'teacher'
                      ? u.employee_code || 'MC-FAC'
                      : u.role === 'staff'
                        ? u.staff_code || 'MC-STF'
                        : 'ADMIN';
                return (
                  <tr key={u.id} className="hover:bg-slate-900/40">
                    <td className="py-3 pr-3 font-semibold text-white">
                      {u.full_name} {u.is_demo ? <span className="text-[11px] font-normal text-slate-500">· Demo</span> : null}
                      {u.role === 'student' && u.faculty ? (
                        <p className="text-[11px] font-normal text-slate-400">{u.faculty} · {u.semester}</p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-300">{u.email}</td>
                    <td className="py-3 pr-3 text-cyan-300 font-mono">{currentCode}</td>
                    <td className="py-3 pr-3">
                      <select
                        value={u.role}
                        disabled={u.id === user.id}
                        onChange={(e) => handleChangeUserRole(u.id, e.target.value as UserRole)}
                        className="px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-cyan-200 disabled:opacity-60"
                      >
                        <option value="student">student</option>
                        <option value="teacher">teacher</option>
                        <option value="staff">staff</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <span className={u.is_active ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreselectedContactUserId(u.id);
                              onTabChange('contact');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500 hover:text-slate-950"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Contact
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (editingUserId === u.id) {
                              setEditingUserId(null);
                            } else {
                              setEditingUserId(u.id);
                              setEditCode(u.role === 'admin' ? '' : currentCode);
                              setEditResetPassword('');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-sky-500/15 text-cyan-200 hover:bg-sky-500 hover:text-slate-950"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit ID
                        </button>
                        <button
                          type="button"
                          disabled={u.id === user.id}
                          onClick={() => handleToggleUserActive(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold disabled:opacity-40 ${
                            u.is_active
                              ? 'bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-white'
                              : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950'
                          }`}
                        >
                          {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          {u.is_active ? 'Disable' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {editingUserId !== null && (
            <form
              onSubmit={(e) => handleSaveUserEdit(e, editingUserId)}
              className="border-t border-slate-800 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Update Student / Teacher / Staff ID
                </label>
                <input
                  type="text"
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  placeholder="e.g. MC-2026-0105"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Reset Password (optional, min 8 chars)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={editResetPassword}
                  onChange={(e) => setEditResetPassword(e.target.value)}
                  placeholder="Leave blank to keep unchanged"
                  className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUserId(null)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
                >
                  Save Changes
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'audit') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-white">Security &amp; Operations Audit Logs</h2>
          <p className="text-xs text-slate-400 mt-1">
            Immutable activity trail covering authentication, permissions, QR scans, and administrative edits
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Timestamp</th>
                <th className="py-2.5 pr-3 font-medium">Actor</th>
                <th className="py-2.5 pr-3 font-medium">Action</th>
                <th className="py-2.5 pr-3 font-medium">Target</th>
                <th className="py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-900/40">
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">{log.created_at}</td>
                  <td className="py-2.5 pr-3 text-slate-200">
                    {log.actor_email} <span className="text-slate-500">({log.actor_role})</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-cyan-300 whitespace-nowrap">{log.action}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-400">
                    {log.target_type}
                    {log.target_id ? ` #${log.target_id}` : ''}
                  </td>
                  <td className="py-2.5 text-slate-300">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeTab === 'settings') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Security Center, Policies &amp; Backup Vault</h2>
            <p className="text-xs text-slate-400 mt-1">
              Manage HTTPS/HSTS, Cloudflare edge protection, WAF firewall rules, password + 2FA policies, and SHA-256 backups
            </p>
          </div>
          <button
            type="button"
            onClick={loadAdminOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-white self-start"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Telemetry
          </button>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {msg}
          </div>
        )}
        {backupVerifyMsg && (
          <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-4 py-3 text-sm text-cyan-200">
            {backupVerifyMsg}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {/* Security Status Telemetry Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-panel rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>HTTPS &amp; HSTS Transport</span>
              <Lock className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-base font-bold text-white font-mono uppercase">
              {securityOverview?.transport?.protocol || 'https'} ·{' '}
              {securityOverview?.transport?.httpsEnforced ? 'Enforced' : 'Flexible'}
            </p>
            <p className="text-[11px] text-cyan-300">
              HSTS {securityOverview?.transport?.hstsActive ? 'Active (1yr + preload)' : 'Ready on TLS'}
            </p>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Cloudflare Edge Shield</span>
              <Cloud className="w-4 h-4 text-cyan-400" />
            </div>
            <p className="text-base font-bold text-white capitalize">
              {securityOverview?.cloudflare?.mode === 'strict_origin' ? 'Strict Origin' : 'Standard Edge'}
            </p>
            <p className="text-[11px] text-slate-300 font-mono truncate">
              {securityOverview?.cloudflare?.detected
                ? `CF-Ray: ${securityOverview.cloudflare.cfRay || 'Active'}`
                : `Client IP: ${securityOverview?.cloudflare?.clientIp || '127.0.0.1'}`}
            </p>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Web Application Firewall</span>
              <Flame className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-base font-bold text-white">
              {securityOverview?.firewall?.enabled ? 'Active WAF' : 'Paused'} ·{' '}
              <span className="font-mono">{securityOverview?.firewall?.blockedCount24h ?? 0}</span> hits (24h)
            </p>
            <p className="text-[11px] text-cyan-300 font-mono">
              Rate Shield: {securityOverview?.firewall?.rateLimitRpm || 180} req/min
            </p>
          </div>

          <div className="glass-panel rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Strong Password &amp; 2FA</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-base font-bold text-white font-mono">
              {securityOverview?.authHardening?.usersWith2fa ?? 0} / {securityOverview?.authHardening?.totalUsers ?? usersList.length} on 2FA
            </p>
            <p className="text-[11px] text-emerald-300">
              Password Policy: {securityOverview?.authHardening?.strongPasswordPolicy !== false ? 'Strict Enforced' : 'Standard'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveSettings} className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white">Campus Governance &amp; Security Policy Configuration</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Institution Name</label>
                <input
                  type="text"
                  value={settingsMap.campus_name || ''}
                  onChange={(e) => setSettingsMap({ ...settingsMap, campus_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Academic Session</label>
                <input
                  type="text"
                  value={settingsMap.academic_session || ''}
                  onChange={(e) => setSettingsMap({ ...settingsMap, academic_session: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  QR Duplicate-Scan Block Window (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={settingsMap.qr_duplicate_window_minutes || '10'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, qr_duplicate_window_minutes: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Public Self-Registration</label>
                <select
                  value={settingsMap.allow_student_registration || 'true'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, allow_student_registration: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled (Admin Only)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">HTTPS Redirect &amp; HSTS</label>
                <select
                  value={settingsMap.enforce_https_redirect || 'true'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, enforce_https_redirect: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="true">Enforced (301 TLS Redirect + Headers)</option>
                  <option value="false">Headers Only (No Redirect)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Cloudflare Protection Mode</label>
                <select
                  value={settingsMap.cloudflare_protection_mode || 'standard'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, cloudflare_protection_mode: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="standard">Standard (CF-Connecting-IP + Ray Aware)</option>
                  <option value="strict_origin">Strict Origin (Reject Non-Cloudflare Proxy)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Web Application Firewall (WAF)</label>
                <select
                  value={settingsMap.firewall_enabled || 'true'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, firewall_enabled: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="true">Active (Block SQLi, XSS, Scanners &amp; Traversal)</option>
                  <option value="false">Disabled</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">WAF Rate Limit (req/min per IP)</label>
                <input
                  type="number"
                  min={30}
                  max={2000}
                  value={settingsMap.firewall_rate_limit_rpm || '180'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, firewall_rate_limit_rpm: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Strong Password Policy</label>
                <select
                  value={settingsMap.strong_password_policy || 'true'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, strong_password_policy: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="true">Strict (8+ chars, Upper, Lower, Digit, Symbol)</option>
                  <option value="false">Minimum Length Only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">AI Doubt Assistant Module</label>
                <select
                  value={settingsMap.ai_doubt_assist_enabled || 'true'}
                  onChange={(e) => setSettingsMap({ ...settingsMap, ai_doubt_assist_enabled: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="true">Enabled (Uses Gemini when configured, local index otherwise)</option>
                  <option value="false">Disabled Campus-Wide</option>
                </select>
              </div>
            </div>

            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950">
              Save Security &amp; System Settings
            </button>
          </form>

          {/* Verified Backup Vault */}
          <div className="lg:col-span-5 glass-panel rounded-xl p-6 space-y-4 h-fit">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <HardDrive className="w-4 h-4 text-cyan-400" />
                Verified Backup Vault (SHA-256)
              </div>
              <span className="text-xs font-mono text-slate-400">{backupsList.length} snapshots</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Create timestamped, SHA-256 checksummed snapshots stored on the server vault (omitting password hashes and 2FA secrets).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={creatingBackup}
                onClick={handleCreateServerBackup}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {creatingBackup ? 'Creating Snapshot...' : 'Create Verified Snapshot'}
              </button>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-lg border border-slate-700 text-slate-200 hover:border-cyan-400/50"
              >
                <Download className="w-4 h-4 text-cyan-400" />
                Instant Export
              </button>
            </div>

            {backupsList.length > 0 && (
              <div className="divide-y divide-slate-800/80 max-h-60 overflow-y-auto pr-1">
                {backupsList.slice(0, 8).map((bk) => (
                  <div key={bk.filename} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-white truncate">{bk.filename}</p>
                      <p className="text-[11px] text-slate-400 font-mono truncate">
                        {(bk.sizeBytes / 1024).toFixed(1)} KB · {bk.totalRows} rows · {bk.checksumSha256.slice(0, 12)}...
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={verifyingBackupFile === bk.filename}
                        onClick={() => handleVerifyBackup(bk.filename)}
                        title="Verify SHA-256 integrity"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadVaultBackup(bk.filename)}
                        title="Download verified snapshot"
                        className="p-1.5 rounded border border-slate-700 text-slate-300 hover:text-white"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenDocs}
              className="w-full py-2 px-4 text-xs font-semibold rounded-lg border border-slate-700 text-slate-200 hover:border-cyan-400/50"
            >
              View Setup &amp; Deployment Documentation
            </button>
          </div>
        </div>

        {/* Firewall IP Blocklist & Live Security Events */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              Firewall IP Blocklist Control
            </div>
            <form onSubmit={handleBlockIp} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={blockIpInput}
                  onChange={(e) => setBlockIpInput(e.target.value)}
                  placeholder="IP e.g. 203.0.113.9"
                  className="sm:col-span-2 px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={43200}
                  value={blockMinutesInput}
                  onChange={(e) => setBlockMinutesInput(e.target.value)}
                  placeholder="Minutes"
                  className="px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={blockReasonInput}
                  onChange={(e) => setBlockReasonInput(e.target.value)}
                  placeholder="Reason (e.g. Repeated probing)"
                  className="flex-1 px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 whitespace-nowrap"
                >
                  Block IP
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-800/80 max-h-56 overflow-y-auto">
              {(securityOverview?.firewall?.blockedIps || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-3">No IPs currently blocked by the firewall.</p>
              ) : (
                (securityOverview?.firewall?.blockedIps || []).map((entry: any) => (
                  <div key={entry.ip} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-amber-300">{entry.ip}</p>
                      <p className="text-[11px] text-slate-400 truncate">{entry.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblockIp(entry.ip)}
                      className="px-2.5 py-1 rounded border border-slate-700 text-slate-200 hover:border-cyan-400/50 shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4 overflow-x-auto">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Shield className="w-4 h-4 text-cyan-400" />
              Recent Firewall &amp; Edge Intrusion Events
            </div>
            {(securityOverview?.firewall?.events || []).length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No blocked intrusions or rate-limit triggers logged yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">Rule</th>
                    <th className="py-2 pr-3 font-medium">IP</th>
                    <th className="py-2 font-medium">Path &amp; Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(securityOverview?.firewall?.events || []).slice(0, 15).map((ev: any) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-3 font-mono text-slate-400 whitespace-nowrap">{ev.created_at}</td>
                      <td className="py-2 pr-3 font-mono text-amber-300 whitespace-nowrap">{ev.rule_triggered}</td>
                      <td className="py-2 pr-3 font-mono text-cyan-300 whitespace-nowrap">{ev.client_ip}</td>
                      <td className="py-2 text-slate-300">
                        <span className="font-mono text-slate-400">{ev.path}</span> · {ev.action_taken} ({ev.severity})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Command Overview
  const pendingDoubts = questions.filter((q) => q.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-cyan-300 font-medium">
            Central Network Administration · {settingsMap.campus_name || 'Mega College, Nepal'}
          </p>
          <h2 className="text-2xl font-bold text-white mt-1">Welcome, {user.full_name}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onTabChange('users')}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
          >
            Users &amp; IDs ({usersList.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('contact')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
          >
            <Mail className="w-3.5 h-3.5" />
            Contact Desk
          </button>
          <button
            type="button"
            onClick={() => onTabChange('questions')}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Student Doubts ({pendingDoubts} pending)
          </button>
          <button
            type="button"
            onClick={() => onTabChange('qr')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            <QrCode className="w-3.5 h-3.5 text-cyan-400" />
            Campus QR Control
          </button>
          <button
            type="button"
            onClick={() => onTabChange('analytics')}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Live Analytics
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Backup
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <SmartAnalyticsCharts data={analytics} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <QrCode className="w-4 h-4 text-cyan-400" />
              Recent Campus Entry &amp; Exit (All Faculties)
            </div>
            <button type="button" onClick={() => onTabChange('qr')} className="text-xs text-cyan-300 hover:underline">
              Manage QR &amp; Queue
            </button>
          </div>
          {qrRecords.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">No campus QR entry/exit scans recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {qrRecords.slice(0, 6).map((rec) => (
                <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">
                      {rec.user_name}{' '}
                      <span className="font-mono font-normal text-cyan-300">
                        ({rec.student_code || rec.user_role}{rec.faculty ? ` · ${rec.faculty}` : ''})
                      </span>
                    </p>
                    <p className="text-slate-400 mt-0.5">
                      {rec.gate_name} · <span className="uppercase font-mono">{rec.event_type}</span> ·{' '}
                      <span className="font-mono">{rec.scanned_at}</span>
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 shrink-0 font-semibold ${
                      rec.status === 'verified' || rec.status === 'corrected'
                        ? 'text-emerald-400'
                        : rec.status === 'rejected'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {rec.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Shield className="w-4 h-4 text-cyan-400" />
              Latest Audit Events
            </div>
            <button type="button" onClick={() => onTabChange('audit')} className="text-xs text-cyan-300 hover:underline">
              View Full Audit Trail
            </button>
          </div>
          <div className="divide-y divide-slate-800/80">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-cyan-300">{log.action}</span>
                  <span className="text-slate-400"> · {log.actor_email}</span>
                  {log.details && <p className="text-slate-400 mt-0.5 break-words">{log.details}</p>}
                </div>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">{log.created_at}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
