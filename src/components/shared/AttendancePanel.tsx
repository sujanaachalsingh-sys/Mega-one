import { useEffect, useState, type FormEvent } from 'react';
import { CalendarCheck2, CheckCircle2, Clock, Plus, XCircle } from 'lucide-react';
import { apiFetch } from '../../api.ts';
import { type AttendanceRecordItem, SUBJECT_OPTIONS, type User } from '../../types.ts';

export function AttendancePanel({
  user,
  onApplyAbsence,
}: {
  user: User;
  onApplyAbsence?: (prefill: { subject: string; absenceDate: string; title: string }) => void;
}) {
  const [records, setRecords] = useState<AttendanceRecordItem[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Teacher / Staff / Admin attendance marking state
  const [studentId, setStudentId] = useState<number>(0);
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<'present' | 'absent' | 'late'>('present');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const canMark = ['teacher', 'staff', 'admin'].includes(user.role);

  async function loadAttendance() {
    setLoading(true);
    try {
      const qs = subjectFilter !== 'All' ? `?subject=${encodeURIComponent(subjectFilter)}` : '';
      const res = await apiFetch<{ records: AttendanceRecordItem[]; students: any[] }>(`/api/attendance${qs}`);
      setRecords(res.records);
      if (res.students && res.students.length > 0) {
        setStudents(res.students);
        if (studentId === 0) setStudentId(res.students[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAttendance();
  }, [subjectFilter]);

  async function handleMarkAttendance(e: FormEvent) {
    e.preventDefault();
    if (!studentId) return;
    setSaving(true);
    setError('');
    setMsg('');
    try {
      await apiFetch('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({ studentId, subject, attendanceDate, status, note }),
      });
      setNote('');
      setMsg(`Attendance marked as "${status}" for ${attendanceDate}.`);
      await loadAttendance();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const presentCount = records.filter((r) => r.status === 'present').length;
  const lateCount = records.filter((r) => r.status === 'late').length;
  const absentCount = records.filter((r) => r.status === 'absent').length;
  const attendancePct =
    records.length > 0 ? Math.round(((presentCount + lateCount) / records.length) * 100) : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Subject &amp; Class Attendance Ledger</h2>
          <p className="text-xs text-slate-400 mt-1">
            {canMark
              ? 'Record daily lecture and laboratory attendance across subjects'
              : 'Track your subject-wise presence, late arrivals, and absence remarks'}
          </p>
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white w-fit"
        >
          <option value="All">All Subjects</option>
          {SUBJECT_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Attendance Rate', value: `${attendancePct}%`, sub: `${records.length} recorded sessions`, color: 'text-cyan-300' },
          { label: 'Present', value: presentCount, sub: 'On-time participation', color: 'text-emerald-400' },
          { label: 'Late', value: lateCount, sub: 'Delayed check-in', color: 'text-amber-300' },
          { label: 'Absent', value: absentCount, sub: 'Missed sessions', color: 'text-red-400' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${kpi.color}`}>{kpi.value}</p>
            <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {canMark && (
        <form onSubmit={handleMarkAttendance} className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <CalendarCheck2 className="w-4 h-4 text-cyan-400" />
            Record Student Class Attendance
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              value={studentId}
              onChange={(e) => setStudentId(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.student_code})
                </option>
              ))}
            </select>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'present' | 'absent' | 'late')}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
            </select>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional lecture / lab remark..."
            className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
          />
        </form>
      )}

      <div className="glass-panel rounded-xl p-5 overflow-x-auto">
        {loading ? (
          <p className="text-xs text-slate-400">Loading attendance records...</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                {canMark && <th className="py-2.5 pr-3 font-medium">Student</th>}
                <th className="py-2.5 pr-3 font-medium">Subject</th>
                <th className="py-2.5 pr-3 font-medium">Date</th>
                <th className="py-2.5 pr-3 font-medium">Status</th>
                <th className="py-2.5 pr-3 font-medium">Marked By</th>
                <th className="py-2.5 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {records.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-900/40">
                  {canMark && (
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-white">{rec.student_name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{rec.student_code}</p>
                    </td>
                  )}
                  <td className="py-2.5 pr-3 text-slate-200 font-medium">{rec.subject}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300">{rec.attendance_date}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold capitalize ${
                        rec.status === 'present'
                          ? 'text-emerald-400'
                          : rec.status === 'late'
                          ? 'text-amber-300'
                          : 'text-red-400'
                      }`}
                    >
                      {rec.status === 'present' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : rec.status === 'late' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      {rec.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300">{rec.marked_by_name || 'Faculty'}</td>
                  <td className="py-2.5 text-slate-400">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{rec.note || '—'}</span>
                      {!canMark && onApplyAbsence && rec.status === 'absent' && (
                        <button
                          type="button"
                          onClick={() =>
                            onApplyAbsence({
                              subject: rec.subject,
                              absenceDate: rec.attendance_date,
                              title: `Absence Application for ${rec.subject} (${rec.attendance_date})`,
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors whitespace-nowrap"
                        >
                          Submit Leave Reason
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {records.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    No subject attendance records recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
