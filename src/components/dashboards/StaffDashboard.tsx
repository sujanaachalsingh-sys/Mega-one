import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Mail,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../api.ts';
import type { QRRecordItem, QRTokenItem, User } from '../../types.ts';
import { NoticesPanel, ProfileSettingsPanel } from '../shared/CampusSharedModules.tsx';
import { AdminContactPanel } from '../shared/AdminContactPanel.tsx';
import { AttendancePanel } from '../shared/AttendancePanel.tsx';
import { ComplaintsPanel } from '../shared/ComplaintsPanel.tsx';

export type StaffTab =
  | 'overview'
  | 'qr-generator'
  | 'verification'
  | 'attendance'
  | 'complaints'
  | 'assistance'
  | 'notices'
  | 'contact'
  | 'profile';

interface StaffDashboardProps {
  user: User;
  profile: any;
  activeTab: StaffTab;
  onTabChange: (tab: StaffTab) => void;
  onProfileUpdated: (user: User, profile: any) => void;
}

export function StaffQRTools({ user }: { user: User }) {
  const [tokens, setTokens] = useState<QRTokenItem[]>([]);
  const [gateName, setGateName] = useState('Main Gate A');
  const [eventType, setEventType] = useState<'entry' | 'exit'>('entry');
  const [validHours, setValidHours] = useState(8);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function loadTokens() {
    try {
      const res = await apiFetch<{ tokens: QRTokenItem[] }>('/api/qr/tokens');
      setTokens(res.tokens);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadTokens();
  }, []);

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      await apiFetch('/api/qr/tokens', {
        method: 'POST',
        body: JSON.stringify({ gateName, eventType, validHours }),
      });
      await loadTokens();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeactivate(id: number) {
    try {
      await apiFetch(`/api/qr/tokens/${id}/deactivate`, { method: 'PATCH' });
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Authorized Campus QR Code Generator</h2>
        <p className="text-xs text-slate-400 mt-1">
          Issue gate-specific entry or exit QR codes for authenticated student scanning ({user.role})
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <form onSubmit={handleGenerate} className="glass-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Campus Gate / Wing</label>
          <select
            value={gateName}
            onChange={(e) => setGateName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
          >
            <option value="Main Gate A">Main Gate A</option>
            <option value="Academic Block B">Academic Block B</option>
            <option value="Digital Library Wing">Digital Library Wing</option>
            <option value="Computer Lab Wing">Computer Lab Wing</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Event Type</label>
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value as 'entry' | 'exit')}
            className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
          >
            <option value="entry">Campus Entry</option>
            <option value="exit">Campus Exit</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Validity (Hours)</label>
          <input
            type="number"
            min={1}
            max={72}
            value={validHours}
            onChange={(e) => setValidHours(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono bg-slate-900/80 border border-slate-700 rounded-lg text-white"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Generating...' : 'Generate Gate QR'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {tokens.map((t) => (
          <div key={t.id} className="glass-panel rounded-xl p-5 flex flex-col items-center text-center space-y-3">
            <div className="bg-white p-2.5 rounded-lg">
              <img src={t.qrDataUrl} alt={`QR for ${t.gate_name}`} className="w-40 h-40 object-contain" />
            </div>
            <div className="space-y-1 w-full">
              <p className="text-sm font-bold text-white">
                {t.gate_name} · {t.event_type.toUpperCase()}
              </p>
              <p className="text-xs font-mono text-cyan-300 break-all">{t.code}</p>
              {t.scanUrl && (
                <p className="text-[11px] font-mono text-slate-400 truncate" title={t.scanUrl}>
                  Direct URL: {t.scanUrl}
                </p>
              )}
              <p className="text-[11px] font-mono text-slate-400 tabular-nums">Expires: {t.expires_at}</p>
            </div>
            <div className="w-full flex gap-2">
              {t.scanUrl && (
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(t.scanUrl || t.code).catch(() => {})}
                  className="flex-1 py-1.5 text-xs font-medium rounded-lg border border-cyan-500/35 text-cyan-200 hover:bg-cyan-950/40"
                >
                  Copy URL
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeactivate(t.id)}
                className="flex-1 py-1.5 text-xs font-medium rounded-lg border border-red-500/35 text-red-300 hover:bg-red-950/40"
              >
                Revoke
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StaffVerificationQueue() {
  const [records, setRecords] = useState<QRRecordItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [facultyFilter, setFacultyFilter] = useState('All');
  const [eventFilter, setEventFilter] = useState('all');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [correctGate, setCorrectGate] = useState('Main Gate A');
  const [correctEvent, setCorrectEvent] = useState<'entry' | 'exit'>('entry');
  const [correctionNote, setCorrectionNote] = useState('');
  const [error, setError] = useState('');

  async function loadRecords() {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (facultyFilter !== 'All') qs.set('faculty', facultyFilter);
      if (eventFilter !== 'all') qs.set('eventType', eventFilter);
      const query = qs.toString();
      const res = await apiFetch<{ records: QRRecordItem[] }>(`/api/qr/records${query ? `?${query}` : ''}`);
      setRecords(res.records);
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadRecords();
  }, [statusFilter, facultyFilter, eventFilter]);

  async function handleAction(id: number, action: 'verified' | 'corrected' | 'rejected') {
    setError('');
    try {
      await apiFetch(`/api/qr/records/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify(
          action === 'corrected'
            ? { action, gateName: correctGate, eventType: correctEvent, correctionNote }
            : { action, correctionNote: action === 'rejected' ? 'Flagged during physical gate inspection.' : '' }
        ),
      });
      setEditingId(null);
      setCorrectionNote('');
      await loadRecords();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Campus Entry/Exit Verification Queue</h2>
          <p className="text-xs text-slate-400 mt-1">
            Verify physical presence for pending QR scans across all student faculties or record audited corrections
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={facultyFilter}
            onChange={(e) => setFacultyFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
          >
            <option value="All">All Faculties</option>
            <option value="BSc.CSIT">BSc.CSIT</option>
            <option value="BCA">BCA</option>
            <option value="BBA">BBA</option>
            <option value="BBM">BBM</option>
            <option value="BBS">BBS</option>
            <option value="+2 Science">+2 Science</option>
            <option value="+2 Management">+2 Management</option>
          </select>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
          >
            <option value="all">Entry &amp; Exit</option>
            <option value="entry">Entry Only</option>
            <option value="exit">Exit Only</option>
          </select>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
            {['all', 'pending_verification', 'verified', 'corrected', 'rejected'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                  statusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="glass-panel rounded-xl p-5 overflow-x-auto space-y-4">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2.5 pr-3 font-medium">Student / User</th>
              <th className="py-2.5 pr-3 font-medium">Gate</th>
              <th className="py-2.5 pr-3 font-medium">Event</th>
              <th className="py-2.5 pr-3 font-medium">Status</th>
              <th className="py-2.5 pr-3 font-medium">Timestamp</th>
              <th className="py-2.5 font-medium text-right">Verification Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {records.map((rec) => (
              <tr key={rec.id} className="hover:bg-slate-900/40">
                <td className="py-3 pr-3">
                  <p className="font-semibold text-white">{rec.user_name}</p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {rec.student_code || rec.user_role} {rec.faculty ? `· ${rec.faculty}` : ''}
                  </p>
                </td>
                <td className="py-3 pr-3 text-slate-200">{rec.gate_name}</td>
                <td className="py-3 pr-3 uppercase font-mono text-cyan-300">{rec.event_type}</td>
                <td className="py-3 pr-3">
                  <span
                    className={
                      rec.status === 'verified'
                        ? 'text-emerald-400 font-semibold'
                        : rec.status === 'corrected'
                        ? 'text-sky-300 font-semibold'
                        : rec.status === 'rejected'
                        ? 'text-red-400 font-semibold'
                        : 'text-amber-300 font-semibold'
                    }
                  >
                    {rec.status.replace('_', ' ')}
                  </span>
                  {rec.correction_note && <p className="text-[11px] text-slate-400 mt-0.5">{rec.correction_note}</p>}
                </td>
                <td className="py-3 pr-3 font-mono tabular-nums text-slate-400">{rec.scanned_at}</td>
                <td className="py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAction(rec.id, 'verified')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editingId === rec.id ? null : rec.id);
                        setCorrectGate(rec.gate_name);
                        setCorrectEvent(rec.event_type);
                        setCorrectionNote('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Correct
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction(rec.id, 'rejected')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500 text-red-300 hover:text-white font-semibold"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {editingId !== null && (
          <div className="border-t border-slate-800 pt-4 space-y-3">
            <p className="text-xs font-semibold text-cyan-300">Record Audited Correction (Record #{editingId})</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={correctGate}
                onChange={(e) => setCorrectGate(e.target.value)}
                placeholder="Corrected Gate"
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
              <select
                value={correctEvent}
                onChange={(e) => setCorrectEvent(e.target.value as 'entry' | 'exit')}
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              >
                <option value="entry">entry</option>
                <option value="exit">exit</option>
              </select>
              <input
                type="text"
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                placeholder="Reason for correction (min 5 chars)..."
                className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleAction(editingId, 'corrected')}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
              >
                Save Correction
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function StaffDashboard({
  user,
  profile,
  activeTab,
  onTabChange,
  onProfileUpdated,
}: StaffDashboardProps) {
  const [records, setRecords] = useState<QRRecordItem[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [studentQuery, setStudentQuery] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<{ records: QRRecordItem[] }>('/api/qr/records'),
      apiFetch<{ students: any[] }>('/api/students/directory'),
    ])
      .then(([r, s]) => {
        setRecords(r.records);
        setStudents(s.students);
      })
      .catch(() => {});
  }, [activeTab]);

  if (activeTab === 'qr-generator') return <StaffQRTools user={user} />;
  if (activeTab === 'verification') return <StaffVerificationQueue />;
  if (activeTab === 'attendance') return <AttendancePanel user={user} />;
  if (activeTab === 'complaints') return <ComplaintsPanel user={user} />;
  if (activeTab === 'notices') return <NoticesPanel user={user} />;
  if (activeTab === 'contact') return <AdminContactPanel user={user} />;
  if (activeTab === 'profile') {
    return <ProfileSettingsPanel user={user} profile={profile} onProfileUpdated={onProfileUpdated} />;
  }

  if (activeTab === 'assistance') {
    const filtered = students.filter(
      (st) =>
        st.full_name.toLowerCase().includes(studentQuery.toLowerCase()) ||
        st.student_code.toLowerCase().includes(studentQuery.toLowerCase()) ||
        st.faculty.toLowerCase().includes(studentQuery.toLowerCase())
    );
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Student Assistance Desk</h2>
            <p className="text-xs text-slate-400 mt-1">Verify student ID badges, semester enrollment, and campus contact info</p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Search name, ID, or faculty..."
              className="pl-9 pr-3 py-2 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            />
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Student Code</th>
                <th className="py-2.5 pr-4 font-medium">Full Name</th>
                <th className="py-2.5 pr-4 font-medium">Faculty &amp; Semester</th>
                <th className="py-2.5 pr-4 font-medium">Phone</th>
                <th className="py-2.5 font-medium">Account Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((st) => (
                <tr key={st.id} className="hover:bg-slate-900/40">
                  <td className="py-2.5 pr-4 font-mono text-cyan-300">{st.student_code}</td>
                  <td className="py-2.5 pr-4 font-semibold text-white">{st.full_name}</td>
                  <td className="py-2.5 pr-4 text-slate-300">
                    {st.faculty} · {st.semester}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-400">{st.phone || 'Not listed'}</td>
                  <td className="py-2.5">
                    <span className={st.is_active ? 'text-emerald-400' : 'text-red-400'}>
                      {st.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const pending = records.filter((r) => r.status === 'pending_verification');
  const verified = records.filter((r) => r.status === 'verified' || r.status === 'corrected');

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-cyan-300 font-medium">
            Staff Operations · {profile?.gate_assignment || 'Main Gate A'} ·{' '}
            <span className="font-mono">Staff ID: {profile?.staff_code || 'MC-STF'}</span>
          </p>
          <h2 className="text-2xl font-bold text-white mt-1">Welcome, {user.full_name}</h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange('verification')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
          >
            <ShieldCheck className="w-4 h-4" />
            Verify Scans ({pending.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange('qr-generator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 text-slate-200"
          >
            <QrCode className="w-4 h-4 text-cyan-400" />
            Generate Gate QR
          </button>
          <button
            type="button"
            onClick={() => onTabChange('contact')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            <Mail className="w-4 h-4 text-cyan-400" />
            Contact Admin
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Pending QR Scans', value: pending.length, sub: 'Require physical check' },
          { label: 'Verified Records', value: verified.length, sub: 'Confirmed entry/exit' },
          { label: 'Registered Students', value: students.length, sub: 'Assistance directory' },
          { label: 'Assigned Gate', value: profile?.gate_assignment || 'Gate A', sub: profile?.shift_window || 'Morning Shift' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-white truncate">{kpi.value}</p>
            <p className="mt-1 text-xs text-cyan-300 truncate">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <StaffVerificationQueue />
    </div>
  );
}
