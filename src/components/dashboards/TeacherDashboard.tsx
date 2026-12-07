import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Edit3, Mail, MessageSquare, Send, Trash2, Users } from 'lucide-react';
import { apiFetch } from '../../api.ts';
import { type NoticeItem, type QuestionItem, SUBJECT_OPTIONS, type User } from '../../types.ts';
import {
  KnowledgeLibraryPanel,
  NoticesPanel,
  ProfileSettingsPanel,
} from '../shared/CampusSharedModules.tsx';
import { AdminContactPanel } from '../shared/AdminContactPanel.tsx';
import { ApplicationsPanel } from '../shared/ApplicationsPanel.tsx';
import { AttendancePanel } from '../shared/AttendancePanel.tsx';
import { ComplaintsPanel } from '../shared/ComplaintsPanel.tsx';
import { HomeworkPanel } from '../shared/HomeworkPanel.tsx';
import { ProgrammingLabPanel } from '../shared/ProgrammingLabPanel.tsx';

export type TeacherTab =
  | 'overview'
  | 'questions'
  | 'homework'
  | 'programming'
  | 'attendance'
  | 'applications'
  | 'library'
  | 'notices'
  | 'students'
  | 'complaints'
  | 'contact'
  | 'profile';

interface TeacherDashboardProps {
  user: User;
  profile: any;
  activeTab: TeacherTab;
  onTabChange: (tab: TeacherTab) => void;
  onProfileUpdated: (user: User, profile: any) => void;
}

export function TeacherDashboard({
  user,
  profile,
  activeTab,
  onTabChange,
  onProfileUpdated,
}: TeacherDashboardProps) {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('all');
  const [answeredScope, setAnsweredScope] = useState<'all' | 'mine'>('all');
  const [selfSummary, setSelfSummary] = useState<{
    myAnswers?: number;
    myHomework?: number;
    myResources?: number;
    myAttendanceMarked?: number;
    myComplaints?: number;
    pendingApplications?: number;
  }>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Active answer draft per question ID
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [verifyAi, setVerifyAi] = useState(false);
  const [editingAnswerId, setEditingAnswerId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const autoOpenedRef = useRef(false);

  const teacherSubjects: string[] = Array.isArray(profile?.subjects) ? profile.subjects : [];

  async function loadTeacherData() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (subjectFilter !== 'All') qs.set('subject', subjectFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (answeredScope === 'mine') qs.set('answeredBy', 'mine');

      const [qRes, nRes, sRes, selfRes] = await Promise.allSettled([
        apiFetch<{ questions: QuestionItem[] }>(`/api/questions?${qs.toString()}`),
        apiFetch<{ notices: NoticeItem[] }>('/api/notices'),
        apiFetch<{ students: any[] }>('/api/students/directory'),
        apiFetch<{ metrics: any }>('/api/me/self-summary'),
      ]);
      if (qRes.status === 'fulfilled') {
        setQuestions(qRes.value.questions);
        if (!autoOpenedRef.current) {
          const firstPending = qRes.value.questions.find((q) => q.status === 'pending');
          if (firstPending) {
            autoOpenedRef.current = true;
            setReplyTargetId(firstPending.id);
            setEditingAnswerId(null);
            setReplyBody(
              firstPending.ai_draft_answer ? `${firstPending.ai_draft_answer}\n\n[Teacher Verification Notes]: ` : ''
            );
            setVerifyAi(Boolean(firstPending.ai_draft_answer));
          }
        }
      } else {
        setError(qRes.reason?.message || 'Unable to load student questions.');
      }
      if (nRes.status === 'fulfilled') setNotices(nRes.value.notices);
      if (sRes.status === 'fulfilled') setStudents(sRes.value.students);
      if (selfRes.status === 'fulfilled' && selfRes.value.metrics) setSelfSummary(selfRes.value.metrics);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeacherData();
  }, [subjectFilter, statusFilter, answeredScope]);

  async function handleDeleteAnswer(answerId: number) {
    setError('');
    try {
      await apiFetch(`/api/answers/${answerId}`, { method: 'DELETE' });
      await loadTeacherData();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleSubmitAnswer(e: FormEvent, questionId: number) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (editingAnswerId) {
        await apiFetch(`/api/answers/${editingAnswerId}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: replyBody, isAiVerified: verifyAi }),
        });
      } else {
        await apiFetch(`/api/questions/${questionId}/answer`, {
          method: 'POST',
          body: JSON.stringify({ body: replyBody, isAiVerified: verifyAi }),
        });
      }
      setReplyTargetId(null);
      setEditingAnswerId(null);
      setReplyBody('');
      setVerifyAi(false);
      await loadTeacherData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (activeTab === 'library') return <KnowledgeLibraryPanel user={user} />;
  if (activeTab === 'notices') return <NoticesPanel user={user} />;
  if (activeTab === 'homework') return <HomeworkPanel user={user} />;
  if (activeTab === 'programming') return <ProgrammingLabPanel user={user} />;
  if (activeTab === 'attendance') return <AttendancePanel user={user} />;
  if (activeTab === 'applications') return <ApplicationsPanel user={user} />;
  if (activeTab === 'complaints') return <ComplaintsPanel user={user} />;
  if (activeTab === 'contact') return <AdminContactPanel user={user} />;
  if (activeTab === 'profile') {
    return <ProfileSettingsPanel user={user} profile={profile} onProfileUpdated={onProfileUpdated} />;
  }

  if (activeTab === 'students') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-white">Enrolled Student Directory</h2>
          <p className="text-xs text-slate-400 mt-1">Verify student academic batches, faculties, and contact IDs</p>
        </div>
        <div className="glass-panel rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Student ID</th>
                <th className="py-2.5 pr-4 font-medium">Name</th>
                <th className="py-2.5 pr-4 font-medium">Faculty</th>
                <th className="py-2.5 pr-4 font-medium">Semester</th>
                <th className="py-2.5 font-medium">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {students.map((st) => (
                <tr key={st.id} className="hover:bg-slate-900/40">
                  <td className="py-2.5 pr-4 font-mono text-cyan-300">{st.student_code}</td>
                  <td className="py-2.5 pr-4 font-medium text-white">{st.full_name}</td>
                  <td className="py-2.5 pr-4 text-slate-300">{st.faculty}</td>
                  <td className="py-2.5 pr-4 text-slate-300">{st.semester}</td>
                  <td className="py-2.5 font-mono text-slate-400">{st.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeTab === 'questions') {
    const pendingQuestionsCount = questions.filter((q) => q.status === 'pending').length;
    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">
              Student Doubt Resolution Queue{' '}
              {pendingQuestionsCount > 0 && (
                <span className="ml-2 text-xs font-mono text-amber-300">({pendingQuestionsCount} pending)</span>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Questions from any subject appear here immediately — review attachments and publish your faculty answer
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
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
              {([
                ['all', 'All Queue'],
                ['mine', 'Answered by Me'],
              ] as const).map(([sc, label]) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setAnsweredScope(sc)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    answeredScope === sc ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
              {(['all', 'pending', 'answered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    statusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {teacherSubjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-slate-400">Quick Subject Filter:</span>
            <button
              type="button"
              onClick={() => setSubjectFilter('All')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                subjectFilter === 'All'
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              All Subjects
            </button>
            {teacherSubjects.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubjectFilter(sub)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                  subjectFilter === sub
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        {loading ? (
          <div className="glass-panel rounded-xl p-8 text-sm text-slate-400">Loading student questions...</div>
        ) : questions.length === 0 ? (
          <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">
            No questions match this subject/status filter.
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((q) => (
              <article key={q.id} className="glass-panel rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{q.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.student_name} ({q.student_code || 'Student'})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={q.status === 'answered' ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        {q.status}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white">{q.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReplyTargetId(replyTargetId === q.id ? null : q.id);
                      setEditingAnswerId(null);
                      setReplyBody(q.ai_draft_answer ? `${q.ai_draft_answer}\n\n[Teacher Verification Notes]: ` : '');
                      setVerifyAi(Boolean(q.ai_draft_answer));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors shrink-0"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {replyTargetId === q.id ? 'Close Reply' : 'Answer Doubt'}
                  </button>
                </div>

                <p className="text-sm text-slate-300 whitespace-pre-line">{q.body}</p>

                {q.images.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {q.images.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg overflow-hidden border border-slate-700 bg-slate-950 aspect-video block"
                      >
                        <img src={url} alt="Student uploaded problem" className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}

                {q.ai_draft_answer && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-cyan-300">AI Preliminary Study Draft ({q.ai_model_used || 'Draft'})</p>
                    <p className="text-slate-300 whitespace-pre-line">{q.ai_draft_answer}</p>
                  </div>
                )}

                {q.answers.map((ans) => (
                  <div key={ans.id} className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-300">
                        {ans.teacher_name} {ans.is_ai_verified ? '· Verified AI Draft' : ''}
                      </span>
                      {(ans.teacher_id === user.id || user.role === 'admin') && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTargetId(q.id);
                              setEditingAnswerId(ans.id);
                              setReplyBody(ans.body);
                              setVerifyAi(Boolean(ans.is_ai_verified));
                            }}
                            className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnswer(ans.id)}
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-slate-100 whitespace-pre-line">{ans.body}</p>
                  </div>
                ))}

                {replyTargetId === q.id && (
                  <form onSubmit={(e) => handleSubmitAnswer(e, q.id)} className="border-t border-slate-800 pt-4 space-y-3">
                    <textarea
                      required
                      rows={4}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write a clear, verified academic explanation..."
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
                        Mark response as Teacher-Verified (reviewed AI draft / canonical answer)
                      </label>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submitting ? 'Saving...' : editingAnswerId ? 'Update Response' : 'Publish Answer'}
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

  // Overview Tab
  const pending = questions.filter((q) => q.status === 'pending');
  const answered = questions.filter((q) => q.status === 'answered');

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-cyan-300 font-medium">
            Smart Mega, Connected Mega · {profile?.department || 'Faculty Department'} ·{' '}
            <span className="font-mono">Teacher ID: {profile?.employee_code || 'MC-FAC'}</span>
          </p>
          <h2 className="text-2xl font-bold text-white mt-1">Welcome, {user.full_name}</h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange('questions')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
          >
            Review Pending Doubts ({pending.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('homework')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
          >
            Homework &amp; Not-Done Log
          </button>
          <button
            type="button"
            onClick={() => onTabChange('attendance')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => onTabChange('applications')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Leave Applications ({selfSummary.pendingApplications ?? 0})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('library')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Share Study Material
          </button>
          <button
            type="button"
            onClick={() => onTabChange('contact')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            <Mail className="w-3.5 h-3.5 text-cyan-400" />
            Contact Admin
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Pending Student Doubts', value: pending.length, sub: 'Awaiting teacher response' },
          { label: 'Answered Doubts', value: answered.length, sub: 'Completed threads' },
          { label: 'Enrolled Students', value: students.length, sub: 'Active student profiles' },
          { label: 'Campus Notices', value: notices.length, sub: 'Active bulletins' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">{kpi.value}</p>
            <p className="mt-1 text-xs text-cyan-300">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Urgent Unanswered Questions</h3>
          <button type="button" onClick={() => onTabChange('questions')} className="text-xs text-cyan-300 hover:underline">
            Open Full Queue
          </button>
        </div>
        {pending.length === 0 ? (
          <p className="text-xs text-slate-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            All student questions have been answered.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {pending.slice(0, 5).map((q) => (
              <div key={q.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{q.title}</p>
                  <p className="text-xs text-slate-400">
                    {q.subject} · {q.student_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTargetId(q.id);
                    setEditingAnswerId(null);
                    setReplyBody(q.ai_draft_answer ? `${q.ai_draft_answer}\n\n[Teacher Verification Notes]: ` : '');
                    setVerifyAi(Boolean(q.ai_draft_answer));
                    onTabChange('questions');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors shrink-0"
                >
                  <Clock className="w-3.5 h-3.5" />
                  Answer Now
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
