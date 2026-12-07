import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, MessageSquareWarning, Plus, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../api.ts';
import type { ComplaintItem, User } from '../../types.ts';

const COMPLAINT_CATEGORIES: ComplaintItem['category'][] = [
  'Academic',
  'Infrastructure',
  'IT & Network',
  'Faculty & Grading',
  'Campus Security',
  'Other',
];

export function ComplaintsPanel({ user }: { user: User }) {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Submit form state
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState<ComplaintItem['category']>('IT & Network');
  const [priority, setPriority] = useState<ComplaintItem['priority']>('normal');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Staff / Admin resolution editor
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nextStatus, setNextStatus] = useState<ComplaintItem['status']>('under_review');
  const [resolutionNote, setResolutionNote] = useState('');

  const canHandle = ['staff', 'admin'].includes(user.role);

  async function loadComplaints() {
    setLoading(true);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const res = await apiFetch<{ complaints: ComplaintItem[] }>(`/api/complaints${qs}`);
      setComplaints(res.complaints);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadComplaints();
  }, [statusFilter]);

  async function handleSubmitComplaint(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      await apiFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({ category, priority, title, description, isAnonymous }),
      });
      setTitle('');
      setDescription('');
      setIsAnonymous(false);
      setShowForm(false);
      setSuccess('Complaint registered and routed to campus operations & administration.');
      await loadComplaints();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateComplaint(e: FormEvent, id: number) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/api/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, resolutionNote }),
      });
      setEditingId(null);
      setResolutionNote('');
      setSuccess('Complaint record updated.');
      await loadComplaints();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Complaint Registration &amp; Grievance Desk</h2>
          <p className="text-xs text-slate-400 mt-1">
            {canHandle
              ? 'Review, investigate, and resolve campus complaints with full audit history'
              : 'Register academic, IT, facility, or campus complaints and track resolution status'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Close Form' : 'Register Complaint'}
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

      {showForm && (
        <form onSubmit={handleSubmitComplaint} className="glass-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-white">File New Campus Complaint</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplaintItem['category'])}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Urgency</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ComplaintItem['priority'])}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-400"
                />
                Hide my name from staff view (Anonymous)
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Complaint Subject</label>
            <input
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Briefly state the issue (e.g. Lab 2 projector calibration issue)"
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Detailed Description</label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide location, date/time, and exact details..."
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              {submitting ? 'Submitting...' : 'Submit Complaint'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
        {['all', 'submitted', 'under_review', 'resolved', 'dismissed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
              statusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="glass-panel rounded-xl p-8 text-sm text-slate-400">Loading complaints...</div>
      ) : complaints.length === 0 ? (
        <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">
          No complaints registered under this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {complaints.map((c) => (
            <article key={c.id} className="glass-panel rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="text-cyan-300 font-medium">{c.category}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        c.priority === 'urgent'
                          ? 'text-red-400 font-semibold'
                          : c.priority === 'high'
                          ? 'text-amber-300 font-medium'
                          : 'text-slate-400'
                      }
                    >
                      {c.priority} priority
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Reporter: {c.reporter_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{c.created_at}</span>
                  </div>
                  <h3 className="text-base font-bold text-white">{c.title}</h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      c.status === 'resolved'
                        ? 'text-emerald-400'
                        : c.status === 'under_review'
                        ? 'text-cyan-300'
                        : c.status === 'dismissed'
                        ? 'text-slate-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {c.status === 'resolved' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : c.priority === 'urgent' ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <MessageSquareWarning className="w-3.5 h-3.5" />
                    )}
                    {c.status.replace('_', ' ')}
                  </span>

                  {canHandle && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editingId === c.id ? null : c.id);
                        setNextStatus(c.status);
                        setResolutionNote(c.resolution_note || '');
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-700 hover:border-cyan-400/50 text-slate-200"
                    >
                      {editingId === c.id ? 'Cancel' : 'Update Status'}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">{c.description}</p>

              {c.resolution_note && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs space-y-1">
                  <p className="font-semibold text-cyan-300">
                    Official Resolution Note {c.handler_name ? `(${c.handler_name})` : ''}
                  </p>
                  <p className="text-slate-200">{c.resolution_note}</p>
                </div>
              )}

              {canHandle && editingId === c.id && (
                <form onSubmit={(e) => handleUpdateComplaint(e, c.id)} className="border-t border-slate-800 pt-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as ComplaintItem['status'])}
                        className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under Review</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-300 mb-1">Resolution Note</label>
                      <input
                        type="text"
                        value={resolutionNote}
                        onChange={(e) => setResolutionNote(e.target.value)}
                        placeholder="Describe action taken or findings..."
                        className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950">
                      Save Resolution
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
