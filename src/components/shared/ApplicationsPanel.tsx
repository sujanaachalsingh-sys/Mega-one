import { useEffect, useState, type FormEvent } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../api.ts';
import {
  type LeaveApplicationItem,
  type LeaveReasonCategory,
  SUBJECT_OPTIONS,
  type User,
} from '../../types.ts';

const REASON_CATEGORIES: LeaveReasonCategory[] = [
  'Medical / Illness',
  'Family Emergency',
  'College / Official Event',
  'Travel / Transport',
  'Personal / Other',
];

export interface ApplicationPrefill {
  subject?: string;
  absenceDate?: string;
  title?: string;
}

interface TeacherOption {
  id: number;
  full_name: string;
  employee_code?: string;
  department?: string;
}

export function ApplicationsPanel({
  user,
  prefill,
  onClearPrefill,
}: {
  user: User;
  prefill?: ApplicationPrefill | null;
  onClearPrefill?: () => void;
}) {
  const [applications, setApplications] = useState<LeaveApplicationItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'rejected'>('all');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Student submit form state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [showForm, setShowForm] = useState(Boolean(prefill));
  const [teacherId, setTeacherId] = useState<string>('');
  const [subject, setSubject] = useState<string>(prefill?.subject || '');
  const [absenceDate, setAbsenceDate] = useState<string>(prefill?.absenceDate || todayStr);
  const [endDate, setEndDate] = useState<string>(prefill?.absenceDate || todayStr);
  const [reasonCategory, setReasonCategory] = useState<LeaveReasonCategory>('Medical / Illness');
  const [title, setTitle] = useState<string>(prefill?.title || '');
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Teacher / Admin review state
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [remarkById, setRemarkById] = useState<Record<number, string>>({});
  const [recordExcusedById, setRecordExcusedById] = useState<Record<number, boolean>>({});
  const [processingId, setProcessingId] = useState<number | null>(null);

  const canReview = user.role === 'teacher' || user.role === 'admin';
  const canApply = user.role === 'student' || user.role === 'admin';

  useEffect(() => {
    if (prefill) {
      setShowForm(true);
      if (prefill.subject !== undefined) setSubject(prefill.subject);
      if (prefill.absenceDate) {
        setAbsenceDate(prefill.absenceDate);
        setEndDate(prefill.absenceDate);
      }
      if (prefill.title) setTitle(prefill.title);
      onClearPrefill?.();
    }
  }, [prefill]);

  async function loadApplications() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (user.role === 'teacher' && scope === 'mine') qs.set('scope', 'mine');
      const query = qs.toString();
      const res = await apiFetch<{ applications: LeaveApplicationItem[]; teachers: TeacherOption[] }>(
        `/api/applications${query ? `?${query}` : ''}`
      );
      setApplications(res.applications);
      setTeachers(res.teachers || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadApplications();
  }, [statusFilter, scope]);

  async function handleSubmitApplication(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiFetch('/api/applications', {
        method: 'POST',
        body: JSON.stringify({
          teacherId: teacherId ? Number(teacherId) : null,
          subject,
          absenceDate,
          endDate: endDate || absenceDate,
          reasonCategory,
          title,
          description,
        }),
      });
      setTitle('');
      setDescription('');
      setShowForm(false);
      setSuccess('Your absence application has been sent to the teacher for review.');
      await loadApplications();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewDecision(app: LeaveApplicationItem, decision: 'accepted' | 'rejected') {
    setError('');
    setSuccess('');
    setProcessingId(app.id);
    try {
      await apiFetch(`/api/applications/${app.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: decision,
          reviewerRemark: remarkById[app.id] ?? app.reviewer_remark ?? '',
          recordExcusedAbsence: recordExcusedById[app.id] ?? true,
        }),
      });
      setReviewingId(null);
      setSuccess(
        decision === 'accepted'
          ? `Accepted ${app.student_name}'s absence request and notified the student.`
          : `Declined ${app.student_name}'s absence request and notified the student.`
      );
      await loadApplications();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setProcessingId(null);
    }
  }

  async function handleWithdraw(id: number) {
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/applications/${id}`, { method: 'DELETE' });
      setSuccess('Leave application withdrawn.');
      await loadApplications();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const pendingCount = applications.filter((a) => a.status === 'pending').length;
  const acceptedCount = applications.filter((a) => a.status === 'accepted').length;
  const rejectedCount = applications.filter((a) => a.status === 'rejected').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Student Leave &amp; Absence Applications</h2>
          <p className="text-xs text-slate-400 mt-1">
            {canReview
              ? 'Review why students are absent today, read their problem details, and accept or decline requests'
              : 'Explain why you are absent today or request leave by describing your problem to your teacher'}
          </p>
        </div>
        {canApply && (
          <button
            type="button"
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showForm ? 'Close Form' : 'Submit Absence Application'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {success}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Applications', value: applications.length, sub: 'In current view', color: 'text-white' },
          { label: 'Pending Review', value: pendingCount, sub: 'Awaiting teacher decision', color: 'text-amber-300' },
          { label: 'Accepted Requests', value: acceptedCount, sub: 'Approved absences', color: 'text-emerald-400' },
          { label: 'Declined Requests', value: rejectedCount, sub: 'Not approved', color: 'text-red-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${kpi.color}`}>{kpi.value}</p>
            <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {canApply && showForm && (
        <form onSubmit={handleSubmitApplication} className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <FileCheck2 className="w-4 h-4 text-cyan-400" />
            Describe Your Absence Problem to Teacher
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Absence Date</label>
              <input
                type="date"
                required
                value={absenceDate}
                onChange={(e) => {
                  setAbsenceDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Return / End Date</label>
              <input
                type="date"
                value={endDate}
                min={absenceDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Reason Category</label>
              <select
                value={reasonCategory}
                onChange={(e) => setReasonCategory(e.target.value as LeaveReasonCategory)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {REASON_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Address to Teacher</label>
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                <option value="">All / Subject Faculty</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} {t.employee_code ? `(${t.employee_code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Affected Subject / Class</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                <option value="">All Classes / Full Day</option>
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Application Subject / Headline</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Absent today due to sudden fever and clinic appointment"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Describe Your Problem / Reason for Absence
            </label>
            <textarea
              required
              minLength={10}
              maxLength={2500}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain clearly why you could not attend class today (or need leave), which lectures are affected, and how you will catch up..."
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Sending Application...' : 'Send Application to Teacher'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
          {(['all', 'pending', 'accepted', 'rejected'] as const).map((st) => (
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

        {user.role === 'teacher' && (
          <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
            {([
              ['all', 'All Student Applications'],
              ['mine', 'Addressed to Me'],
            ] as const).map(([sc, label]) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScope(sc)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  scope === sc ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="glass-panel rounded-xl p-8 text-sm text-slate-400">Loading leave applications...</div>
      ) : applications.length === 0 ? (
        <div className="glass-panel rounded-xl p-8 text-center space-y-2">
          <p className="text-sm text-slate-300">No absence or leave applications match this filter.</p>
          {canApply && !showForm && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="mt-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
            >
              Submit Your First Leave Application
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map((app) => {
            const isEditingReview = reviewingId === app.id;
            const showDecisionControls = canReview && (app.status === 'pending' || isEditingReview);
            const dateDisplay =
              app.end_date && app.end_date !== app.absence_date
                ? `${app.absence_date} → ${app.end_date}`
                : app.absence_date;

            return (
              <article key={app.id} className="glass-panel rounded-xl p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{app.reason_category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-200 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                        {dateDisplay}
                      </span>
                      {app.subject && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-200">{app.subject}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        Student: <strong className="text-white">{app.student_name}</strong>
                        {app.student_code ? ` (${app.student_code})` : ''}
                        {app.faculty ? ` · ${app.faculty}` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        To: {app.teacher_name ? app.teacher_name : 'All / Subject Faculty'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white break-words">{app.title}</h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold capitalize border ${
                        app.status === 'accepted'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : app.status === 'rejected'
                            ? 'bg-red-500/15 border-red-500/35 text-red-300'
                            : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      {app.status === 'accepted' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : app.status === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {app.status}
                    </span>

                    {canReview && app.status !== 'pending' && (
                      <button
                        type="button"
                        onClick={() => setReviewingId(isEditingReview ? null : app.id)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-700 hover:border-cyan-400/50 text-slate-200"
                      >
                        {isEditingReview ? 'Cancel' : 'Update Decision'}
                      </button>
                    )}

                    {(user.role === 'admin' || (app.student_id === user.id && app.status === 'pending')) && (
                      <button
                        type="button"
                        onClick={() => handleWithdraw(app.id)}
                        title={app.status === 'pending' ? 'Withdraw application' : 'Delete application'}
                        className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800/80 bg-slate-950/45 p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Student Problem / Absence Explanation
                  </p>
                  <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line break-words">
                    {app.description}
                  </p>
                </div>

                {(app.reviewer_remark || app.reviewer_name) && (
                  <div
                    className={`rounded-lg border p-3.5 text-xs space-y-1 ${
                      app.status === 'accepted'
                        ? 'border-emerald-500/30 bg-emerald-950/20'
                        : 'border-red-500/30 bg-red-950/20'
                    }`}
                  >
                    <p
                      className={`font-semibold ${
                        app.status === 'accepted' ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      Teacher Response {app.reviewer_name ? `· ${app.reviewer_name}` : ''}
                      {app.reviewed_at ? ` · ${app.reviewed_at.slice(0, 16).replace('T', ' ')}` : ''}
                    </p>
                    <p className="text-slate-200">
                      {app.reviewer_remark || `Request ${app.status} without additional remarks.`}
                    </p>
                  </div>
                )}

                {showDecisionControls && (
                  <div className="border-t border-slate-800 pt-3.5 space-y-3">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                      <input
                        type="text"
                        value={remarkById[app.id] ?? app.reviewer_remark ?? ''}
                        onChange={(e) => setRemarkById({ ...remarkById, [app.id]: e.target.value })}
                        placeholder="Optional teacher remark (e.g. Accepted, please submit lab notes tomorrow)..."
                        className="lg:col-span-7 px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                      />
                      <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={processingId === app.id}
                          onClick={() => handleReviewDecision(app, 'accepted')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {processingId === app.id ? 'Saving...' : 'Accept Request'}
                        </button>
                        <button
                          type="button"
                          disabled={processingId === app.id}
                          onClick={() => handleReviewDecision(app, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500 text-red-200 hover:text-white disabled:opacity-60"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Decline
                        </button>
                      </div>
                    </div>
                    {app.subject && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={recordExcusedById[app.id] ?? true}
                          onChange={(e) =>
                            setRecordExcusedById({ ...recordExcusedById, [app.id]: e.target.checked })
                          }
                          className="rounded border-slate-600 bg-slate-900 text-cyan-400"
                        />
                        Sync accepted leave note to Class Attendance Ledger ({app.subject} · {app.absence_date})
                      </label>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
