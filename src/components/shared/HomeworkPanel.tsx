import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Plus, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api.ts';
import {
  type HomeworkAssignment,
  type HomeworkSubmission,
  SUBJECT_OPTIONS,
  type User,
} from '../../types.ts';

export function HomeworkPanel({ user }: { user: User }) {
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>([]);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [recordFilter, setRecordFilter] = useState<'all' | 'completed' | 'not_done' | 'submitted'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Student submit state
  const [activeSubmitId, setActiveSubmitId] = useState<number | null>(null);
  const [submissionText, setSubmissionText] = useState('');

  // Teacher assign homework state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [faculty, setFaculty] = useState('BSc.CSIT');
  const [semester, setSemester] = useState('5th Semester');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');

  // Teacher log Done / Not Done state
  const [logAssignmentId, setLogAssignmentId] = useState<number>(0);
  const [logStudentId, setLogStudentId] = useState<number>(0);
  const [logStatus, setLogStatus] = useState<'completed' | 'not_done'>('not_done');
  const [logGrade, setLogGrade] = useState('');
  const [logRemark, setLogRemark] = useState('');
  const [assignmentScope, setAssignmentScope] = useState<'all' | 'mine'>('all');

  const isTeacherOrAdmin = ['teacher', 'admin'].includes(user.role);

  async function loadHomework() {
    setLoading(true);
    try {
      const qs = isTeacherOrAdmin && assignmentScope === 'mine' ? '?scope=mine' : '';
      const res = await apiFetch<{
        assignments: HomeworkAssignment[];
        submissions?: HomeworkSubmission[];
        records?: HomeworkSubmission[];
        students?: any[];
      }>(`/api/homework${qs}`);
      setAssignments(res.assignments);
      if (res.assignments.length > 0 && logAssignmentId === 0) {
        setLogAssignmentId(res.assignments[0].id);
      }
      if (res.submissions) setSubmissions(res.submissions);
      if (res.records) setSubmissions(res.records);
      if (res.students) {
        setStudents(res.students);
        if (res.students.length > 0 && logStudentId === 0) {
          setLogStudentId(res.students[0].id);
        }
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHomework();
  }, [assignmentScope]);

  async function handleDeleteAssignment(id: number) {
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/homework/${id}`, { method: 'DELETE' });
      setMsg('Assignment deleted.');
      await loadHomework();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleStudentSubmit(e: FormEvent, assignmentId: number) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/homework/${assignmentId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ submissionText }),
      });
      setActiveSubmitId(null);
      setSubmissionText('');
      setMsg('Homework submitted for teacher review.');
      await loadHomework();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateAssignment(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await apiFetch('/api/homework', {
        method: 'POST',
        body: JSON.stringify({ subject, faculty, semester, title, instructions, dueDate }),
      });
      setTitle('');
      setInstructions('');
      setDueDate('');
      setShowCreateForm(false);
      setMsg('Homework assigned and students notified.');
      await loadHomework();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleSaveHomeworkRecord(e: FormEvent) {
    e.preventDefault();
    if (!logAssignmentId || !logStudentId) return;
    setError('');
    setMsg('');
    try {
      await apiFetch(`/api/homework/${logAssignmentId}/record`, {
        method: 'PATCH',
        body: JSON.stringify({
          studentId: logStudentId,
          status: logStatus,
          grade: logStatus === 'not_done' ? '0/20' : logGrade || 'A',
          teacherRemark:
            logRemark ||
            (logStatus === 'not_done' ? 'Did not complete homework by deadline.' : 'Homework completed and verified.'),
        }),
      });
      setLogRemark('');
      setLogGrade('');
      setMsg(
        logStatus === 'not_done'
          ? 'Recorded as "Not Done (Missing Homework)" in student log.'
          : 'Homework marked Completed.'
      );
      await loadHomework();
    } catch (err: any) {
      setError(err.message);
    }
  }

  // Student KPIs
  const studentCompleted = assignments.filter((a) => a.mySubmission?.status === 'completed').length;
  const studentNotDone = assignments.filter((a) => a.mySubmission?.status === 'not_done').length;
  const studentPending = assignments.filter((a) => !a.mySubmission || a.mySubmission.status === 'submitted').length;

  const filteredSubmissions = submissions.filter((s) => (recordFilter === 'all' ? true : s.status === recordFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Student Homework &amp; Missing Homework Record</h2>
          <p className="text-xs text-slate-400 mt-1">
            Track assigned coursework, student submissions, completed grades, and explicit Not-Done (missing homework) records
          </p>
        </div>
        {isTeacherOrAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
              {([
                ['all', 'All Assignments'],
                ['mine', 'My Assignments Only'],
              ] as const).map(([sc, label]) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setAssignmentScope(sc)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    assignmentScope === sc ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showCreateForm ? 'Close' : 'Assign Homework'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {msg}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {user.role === 'student' ? (
          <>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Homework Completed</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-400">{studentCompleted}</p>
              <p className="mt-1 text-xs text-slate-400">Verified by faculty</p>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Pending / Submitted</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-cyan-300">{studentPending}</p>
              <p className="mt-1 text-xs text-slate-400">Open or awaiting review</p>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Did Not Do Homework (Not Done)</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-400">{studentNotDone}</p>
              <p className="mt-1 text-xs text-slate-400">Missing or incomplete records</p>
            </div>
          </>
        ) : (
          <>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Total Assignments</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">{assignments.length}</p>
              <p className="mt-1 text-xs text-cyan-300">Active coursework</p>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Completed Submissions</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {submissions.filter((s) => s.status === 'completed').length}
              </p>
              <p className="mt-1 text-xs text-slate-400">Graded &amp; verified</p>
            </div>
            <div className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">Not Done (Missing Homework)</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-400">
                {submissions.filter((s) => s.status === 'not_done').length}
              </p>
              <p className="mt-1 text-xs text-slate-400">Logged incomplete entries</p>
            </div>
          </>
        )}
      </div>

      {/* Assign Homework Form (Teacher / Admin) */}
      {showCreateForm && isTeacherOrAdmin && (
        <form onSubmit={handleCreateAssignment} className="glass-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white">Create Homework Assignment</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Faculty</label>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Semester</label>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Due Date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Assignment Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lab Exercise 4: SQL Indexing & Join Optimization"
              className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Instructions</label>
            <textarea
              required
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Describe required deliverables and evaluation criteria..."
              className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950">
              Publish Assignment
            </button>
          </div>
        </form>
      )}

      {/* Teacher / Admin Quick Homework Status Logger (Completed vs Not Done) */}
      {isTeacherOrAdmin && (
        <form onSubmit={handleSaveHomeworkRecord} className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <ClipboardCheck className="w-4 h-4 text-cyan-400" />
            Log Student Homework Status (Completed / Did Not Do Homework)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              value={logAssignmentId}
              onChange={(e) => setLogAssignmentId(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
            <select
              value={logStudentId}
              onChange={(e) => setLogStudentId(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.student_code})
                </option>
              ))}
            </select>
            <select
              value={logStatus}
              onChange={(e) => setLogStatus(e.target.value as 'completed' | 'not_done')}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="not_done">Did Not Do Homework (Not Done)</option>
              <option value="completed">Homework Completed</option>
            </select>
            <input
              type="text"
              value={logGrade}
              onChange={(e) => setLogGrade(e.target.value)}
              placeholder={logStatus === 'not_done' ? 'Grade (0/20)' : 'Grade (e.g. A 19/20)'}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              Save Record
            </button>
          </div>
          <input
            type="text"
            value={logRemark}
            onChange={(e) => setLogRemark(e.target.value)}
            placeholder="Optional teacher remark (e.g. Missing submission / Well structured solution)..."
            className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
          />
        </form>
      )}

      {/* Assignments List */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-white">Assigned Coursework</h3>
        {loading ? (
          <div className="glass-panel rounded-xl p-6 text-sm text-slate-400">Loading homework...</div>
        ) : (
          assignments.map((hw) => {
            const sub = hw.mySubmission;
            return (
              <article key={hw.id} className="glass-panel rounded-xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="text-xs text-cyan-300 font-medium">
                      {hw.subject} · {hw.faculty} ({hw.semester}) · Due <span className="font-mono">{hw.due_date}</span>
                    </p>
                    <h4 className="text-base font-bold text-white">{hw.title}</h4>
                  </div>

                  {isTeacherOrAdmin && (hw.teacher_id === user.id || user.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAssignment(hw.id)}
                      title="Delete assignment"
                      className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg shrink-0 self-start"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  {user.role === 'student' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {sub ? (
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            sub.status === 'completed'
                              ? 'text-emerald-400'
                              : sub.status === 'not_done'
                              ? 'text-red-400'
                              : 'text-cyan-300'
                          }`}
                        >
                          {sub.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : sub.status === 'not_done' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {sub.status === 'not_done' ? 'Not Done (Missing)' : sub.status}
                          {sub.grade ? ` · ${sub.grade}` : ''}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-300 font-medium">Pending Submission</span>
                      )}

                      {(!sub || sub.status !== 'completed') && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSubmitId(activeSubmitId === hw.id ? null : hw.id);
                            setSubmissionText(sub?.submission_text || '');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30"
                        >
                          {sub?.submission_text ? 'Update Submission' : 'Submit Homework'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{hw.instructions}</p>

                {sub && sub.teacher_remark && (
                  <p className="text-xs text-slate-400 border-t border-slate-800/70 pt-2">
                    Teacher Remark: <span className="text-slate-200">{sub.teacher_remark}</span>
                  </p>
                )}

                {user.role === 'student' && activeSubmitId === hw.id && (
                  <form onSubmit={(e) => handleStudentSubmit(e, hw.id)} className="border-t border-slate-800 pt-3 space-y-3">
                    <textarea
                      required
                      minLength={10}
                      rows={4}
                      value={submissionText}
                      onChange={(e) => setSubmissionText(e.target.value)}
                      placeholder="Write your homework solution, code, or explanation..."
                      className="w-full px-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSubmitId(null)}
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Submit Work
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Homework & Do-Not-Homework Record Ledger */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Homework &amp; &ldquo;Not Done&rdquo; Accountability Ledger</h3>
            <p className="text-xs text-slate-400">Complete log of submitted, completed, and missing (did not do) homework records</p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
            {([
              ['all', 'All'],
              ['completed', 'Completed'],
              ['not_done', 'Not Done (Missing)'],
              ['submitted', 'Awaiting Review'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRecordFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  recordFilter === key ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                {isTeacherOrAdmin && <th className="py-2.5 pr-3 font-medium">Student</th>}
                <th className="py-2.5 pr-3 font-medium">Assignment</th>
                <th className="py-2.5 pr-3 font-medium">Status</th>
                <th className="py-2.5 pr-3 font-medium">Grade</th>
                <th className="py-2.5 font-medium">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredSubmissions.map((sub) => {
                const matchedAssign = assignments.find((a) => a.id === sub.assignment_id);
                return (
                  <tr key={sub.id} className="hover:bg-slate-900/40">
                    {isTeacherOrAdmin && (
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-white">{sub.student_name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{sub.student_code}</p>
                      </td>
                    )}
                    <td className="py-2.5 pr-3 text-slate-200">{sub.assignment_title || matchedAssign?.title}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={
                          sub.status === 'completed'
                            ? 'text-emerald-400 font-semibold'
                            : sub.status === 'not_done'
                            ? 'text-red-400 font-semibold'
                            : 'text-cyan-300 font-medium'
                        }
                      >
                        {sub.status === 'not_done' ? 'Did Not Do Homework' : sub.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300">{sub.grade || '—'}</td>
                    <td className="py-2.5 text-slate-400">{sub.teacher_remark || '—'}</td>
                  </tr>
                );
              })}
              {filteredSubmissions.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No homework records match this status filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
