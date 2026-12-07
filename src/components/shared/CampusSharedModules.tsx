import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Copy,
  Eye,
  KeyRound,
  Pin,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, setAuthToken } from '../../api.ts';
import {
  type AnalyticsData,
  type LearningResource,
  type NoticeItem,
  SUBJECT_OPTIONS,
  type User,
} from '../../types.ts';
import { evaluatePasswordStrength } from '../../utils/passwordStrength.ts';

// ---------------- NOTICES PANEL ----------------

export function NoticesPanel({ user }: { user: User }) {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Smart search state
  const [smartQuery, setSmartQuery] = useState('');
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartResult, setSmartResult] = useState<{
    mode: string;
    model: string | null;
    summary: string;
    matchedNotices: Array<{ id: number; title: string; category: string }>;
  } | null>(null);

  // Create notice modal/panel
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [newCategory, setNewCategory] = useState<NoticeItem['category']>('Event');
  const [priority, setPriority] = useState<NoticeItem['priority']>('normal');
  const [targetRole, setTargetRole] = useState<NoticeItem['target_role']>('all');
  const [eventDate, setEventDate] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canPublish = ['teacher', 'staff', 'admin'].includes(user.role);

  async function loadNotices() {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (category !== 'All') qs.set('category', category);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ notices: NoticeItem[] }>(`/api/notices?${qs.toString()}`);
      setNotices(res.notices);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotices();
  }, [category]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    loadNotices();
  }

  async function handleSmartSearch(e: FormEvent) {
    e.preventDefault();
    if (!smartQuery.trim()) return;
    setSmartLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/ai/smart-search', {
        method: 'POST',
        body: JSON.stringify({ query: smartQuery }),
      });
      setSmartResult(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSmartLoading(false);
    }
  }

  async function handleCreateNotice(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/notices', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category: newCategory,
          priority,
          targetRole,
          eventDate,
          content,
          isPinned,
        }),
      });
      setTitle('');
      setContent('');
      setEventDate('');
      setIsPinned(false);
      setShowForm(false);
      await loadNotices();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePin(notice: NoticeItem) {
    try {
      await apiFetch(`/api/notices/${notice.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned: !notice.is_pinned }),
      });
      loadNotices();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiFetch(`/api/notices/${id}`, { method: 'DELETE' });
      setNotices((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  }

  const categories = ['All', 'Exam', 'Routine', 'Holiday', 'Event', 'Workshop', 'Program', 'Operational'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">College Notices &amp; Bulletins</h2>
          <p className="text-xs text-slate-400 mt-1">
            Official exams, routines, holidays, workshops, and operational advisories
          </p>
        </div>
        {canPublish && (
          <button
            type="button"
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showForm ? 'Close Composer' : 'Publish Notice'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      {showForm && canPublish && (
        <form onSubmit={handleCreateNotice} className="glass-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">New Campus Notice</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Notice Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Revised Lab Routine for 5th Semester"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as NoticeItem['category'])}
                  className="w-full px-2.5 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                >
                  {categories.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as NoticeItem['priority'])}
                  className="w-full px-2.5 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                >
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Audience</label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as NoticeItem['target_role'])}
                  className="w-full px-2.5 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                >
                  <option value="all">All Campus</option>
                  <option value="student">Students</option>
                  <option value="teacher">Teachers</option>
                  <option value="staff">Staff</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Event / Effective Date</label>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
            {user.role === 'admin' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 mt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-cyan-400"
                />
                Pin notice to top of campus feed
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Notice Body</label>
            <textarea
              required
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write complete official announcement details..."
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              {submitting ? 'Publishing...' : 'Publish Notice'}
            </button>
          </div>
        </form>
      )}

      {/* Intelligent Campus Search Bar */}
      <div className="glass-panel rounded-xl p-4 space-y-3">
        <form onSubmit={handleSmartSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Sparkles className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={smartQuery}
              onChange={(e) => setSmartQuery(e.target.value)}
              placeholder="Intelligent notice & resource search (e.g. 'When do 5th semester exams start?')"
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            disabled={smartLoading}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 whitespace-nowrap shrink-0"
          >
            {smartLoading ? 'Searching...' : 'Smart Search'}
          </button>
        </form>

        {smartResult && (
          <div className="rounded-lg border border-cyan-500/25 bg-slate-950/60 p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between text-cyan-300 font-medium">
              <span>
                {smartResult.mode === 'gemini'
                  ? `AI Assistant (${smartResult.model})`
                  : 'Standard Keyword Search (AI Model Not Configured)'}
              </span>
              <button type="button" onClick={() => setSmartResult(null)} className="text-slate-400 hover:text-white">
                Dismiss
              </button>
            </div>
            <p className="text-slate-200 leading-relaxed">{smartResult.summary}</p>
            {smartResult.matchedNotices.length > 0 && (
              <p className="text-slate-400">
                Matched notices: {smartResult.matchedNotices.map((m) => m.title).join(' · ')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Category Filter + Standard Filter Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === cat ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter notices..."
              className="pl-9 pr-3 py-1.5 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button type="submit" className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-white">
            Filter
          </button>
        </form>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="glass-panel rounded-xl p-5 h-24 animate-pulse bg-slate-900/40" />
          ))}
        </div>
      ) : notices.length === 0 ? (
        <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">
          No notices match your current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {notices.map((notice) => (
            <article key={notice.id} className="glass-panel rounded-xl p-5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-medium text-cyan-300">{notice.category}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        notice.priority === 'urgent'
                          ? 'text-red-400 font-semibold'
                          : notice.priority === 'important'
                          ? 'text-amber-300 font-medium'
                          : 'text-slate-400'
                      }
                    >
                      {notice.priority.charAt(0).toUpperCase() + notice.priority.slice(1)} Priority
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Audience: {notice.target_role}</span>
                    {notice.is_pinned ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-300 font-medium">Pinned</span>
                      </>
                    ) : null}
                    {notice.is_demo ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">Demo Data</span>
                      </>
                    ) : null}
                  </div>
                  <h3 className="text-base font-bold text-white">{notice.title}</h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {notice.event_date && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 tabular-nums">
                      <Calendar className="w-3.5 h-3.5" />
                      {notice.event_date}
                    </span>
                  )}
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleTogglePin(notice)}
                      title={notice.is_pinned ? 'Unpin' : 'Pin notice'}
                      className="p-1.5 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70"
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                  )}
                  {(user.role === 'admin' || notice.published_by === user.id) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(notice.id)}
                      title="Delete notice"
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-slate-800/70"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">{notice.content}</p>
              <p className="text-xs text-slate-500">
                Published by {notice.author_name} · <span className="font-mono tabular-nums">{notice.created_at}</span>
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- KNOWLEDGE LIBRARY PANEL ----------------

export function KnowledgeLibraryPanel({ user }: { user: User }) {
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<LearningResource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Recommendations state
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsData, setRecsData] = useState<{
    mode: string;
    model: string | null;
    recommendations: Array<{ title: string; subject: string; reason: string }>;
  } | null>(null);

  // Upload resource form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [resCategory, setResCategory] = useState<LearningResource['category']>('Notes');
  const [faculty, setFaculty] = useState('BSc.CSIT');
  const [semester, setSemester] = useState('5th Semester');
  const [description, setDescription] = useState('');
  const [contentSummary, setContentSummary] = useState('');
  const [fileName, setFileName] = useState('');

  const canManage = ['teacher', 'admin'].includes(user.role);

  async function loadResources() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== 'All') qs.set('category', category);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ resources: LearningResource[] }>(`/api/resources?${qs.toString()}`);
      setResources(res.resources);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadResources();
  }, [category]);

  async function openResource(res: LearningResource) {
    setSelected(res);
    try {
      await apiFetch(`/api/resources/${res.id}/view`, { method: 'POST' });
      setResources((prev) => prev.map((r) => (r.id === res.id ? { ...r, views_count: r.views_count + 1 } : r)));
    } catch {
      // ignore view count failure
    }
  }

  async function handleCreateResource(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/resources', {
        method: 'POST',
        body: JSON.stringify({
          title,
          subject,
          category: resCategory,
          faculty,
          semester,
          description,
          contentSummary,
          fileName,
        }),
      });
      setTitle('');
      setDescription('');
      setContentSummary('');
      setFileName('');
      setShowForm(false);
      await loadResources();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiFetch(`/api/resources/${id}`, { method: 'DELETE' });
      setResources((prev) => prev.filter((r) => r.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleFetchRecommendations() {
    setRecsLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/ai/recommendations', { method: 'POST' });
      setRecsData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRecsLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Knowledge Library</h2>
          <p className="text-xs text-slate-400 mt-1">
            Curated lecture notes, lab manuals, slide decks, and solved past papers
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleFetchRecommendations}
            disabled={recsLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {recsLoading ? 'Analyzing...' : 'Study Recommendations'}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowForm(!showForm)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showForm ? 'Cancel' : 'Add Resource'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      {recsData && (
        <div className="glass-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-cyan-300">
              {recsData.mode === 'gemini'
                ? `AI Personalized Study Plan (${recsData.model})`
                : 'Recommended Campus Resources (Local Index — AI Model Not Configured)'}
            </span>
            <button type="button" onClick={() => setRecsData(null)} className="text-xs text-slate-400 hover:text-white">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {recsData.recommendations.map((rec, i) => (
              <div key={i} className="p-3.5 rounded-lg border border-slate-800 bg-slate-900/60 space-y-1">
                <p className="text-xs text-cyan-300">{rec.subject}</p>
                <p className="text-sm font-semibold text-white">{rec.title}</p>
                <p className="text-xs text-slate-400">{rec.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {showForm && canManage && (
        <form onSubmit={handleCreateResource} className="glass-panel rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-white">Upload / Publish Academic Material</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Resource Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Normalization 1NF to BCNF Worked Examples"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Type</label>
              <select
                value={resCategory}
                onChange={(e) => setResCategory(e.target.value as LearningResource['category'])}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {['Notes', 'Slides', 'Lab Manual', 'Past Paper', 'Reference'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Faculty</label>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Semester</label>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Reference Filename</label>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="notes_unit3.pdf"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Short Description</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of topics covered..."
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Study Notes / Full Content Summary</label>
            <textarea
              rows={4}
              value={contentSummary}
              onChange={(e) => setContentSummary(e.target.value)}
              placeholder="Include formulas, key definitions, or reading guide..."
              className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950">
              Publish Resource
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
          {['All', 'Notes', 'Slides', 'Lab Manual', 'Past Paper', 'Reference'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === c ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadResources();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subjects or titles..."
              className="pl-9 pr-3 py-1.5 text-xs bg-slate-900/80 border border-slate-700 rounded-lg text-white"
            />
          </div>
          <button type="submit" className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300">
            Search
          </button>
        </form>
      </div>

      {selected && (
        <div className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs text-cyan-300">
                {selected.subject} · {selected.category} · {selected.faculty} ({selected.semester})
              </p>
              <h3 className="text-lg font-bold text-white mt-1">{selected.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300 hover:text-white"
            >
              Close Reader
            </button>
          </div>
          <p className="text-sm text-slate-300">{selected.description}</p>
          <div className="p-4 rounded-lg bg-slate-950/75 border border-slate-800 text-sm text-slate-200 whitespace-pre-line leading-relaxed font-mono">
            {selected.content_url_or_summary}
          </div>
          <p className="text-xs text-slate-400">
            Uploaded by {selected.uploaded_by_name}
            {selected.file_name ? ` · File reference: ${selected.file_name}` : ''}
          </p>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-panel rounded-xl p-5 h-32 animate-pulse bg-slate-900/40" />
          ))}
        </div>
      ) : resources.length === 0 ? (
        <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">
          No learning resources found for this search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {resources.map((res) => (
            <div key={res.id} className="glass-panel rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="text-cyan-300 font-medium">
                    {res.category} · {res.subject}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Eye className="w-3.5 h-3.5" />
                    {res.views_count}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">{res.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{res.description}</p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800/80 pt-3">
                <span className="text-xs text-slate-500">
                  {res.faculty} · {res.semester}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openResource(res)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Read Notes
                  </button>
                  {canManage && (user.role === 'admin' || res.uploaded_by === user.id) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(res.id)}
                      aria-label="Delete resource"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800/60"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- PROFILE & PASSWORD SETTINGS ----------------

export function ProfileSettingsPanel({
  user,
  profile,
  onProfileUpdated,
}: {
  user: User;
  profile: any;
  onProfileUpdated: (user: User, profile: any) => void;
}) {
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [faculty, setFaculty] = useState(profile?.faculty || 'BSc.CSIT');
  const [semester, setSemester] = useState(profile?.semester || '5th Semester');
  const [department, setDepartment] = useState(profile?.department || '');
  const [qualification, setQualification] = useState(profile?.qualification || '');
  const [officeHours, setOfficeHours] = useState(profile?.office_hours || '');
  const [subjects, setSubjects] = useState<string[]>(Array.isArray(profile?.subjects) ? profile.subjects : []);
  const [shiftWindow, setShiftWindow] = useState(profile?.shift_window || '');
  const [gateAssignment, setGateAssignment] = useState(profile?.gate_assignment || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [revokingSessions, setRevokingSessions] = useState(false);

  // Two-Factor Authentication (TOTP)
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaVerifiedAt, setTwoFaVerifiedAt] = useState<string | null>(null);
  const [remainingRecoveryCodes, setRemainingRecoveryCodes] = useState(0);
  const [twoFaSetup, setTwoFaSetup] = useState<{ secretBase32: string; qrDataUrl: string } | null>(null);
  const [twoFaVerifyCode, setTwoFaVerifyCode] = useState('');
  const [twoFaRecoveryCodes, setTwoFaRecoveryCodes] = useState<string[]>([]);
  const [twoFaDisableBox, setTwoFaDisableBox] = useState(false);
  const [twoFaDisablePassword, setTwoFaDisablePassword] = useState('');
  const [twoFaDisableCode, setTwoFaDisableCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  async function loadTwoFaStatus() {
    try {
      const res = await apiFetch<{ enabled: boolean; verifiedAt: string | null; remainingRecoveryCodes: number }>('/api/me/2fa');
      setTwoFaEnabled(res.enabled);
      setTwoFaVerifiedAt(res.verifiedAt);
      setRemainingRecoveryCodes(res.remainingRecoveryCodes);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadTwoFaStatus();
  }, [user.id]);

  function toggleSubject(sub: string) {
    setSubjects((prev) => (prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]));
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      const res = await apiFetch<{ user: User; profile: any }>('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone,
          bio,
          faculty,
          semester,
          department,
          qualification,
          officeHours,
          subjects: user.role === 'teacher' ? subjects : undefined,
          shiftWindow,
          gateAssignment,
        }),
      });
      onProfileUpdated(res.user, res.profile);
      setMsg('Profile updated successfully.');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      await apiFetch('/api/me/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMsg('Password changed securely.');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleRevokeOtherSessions() {
    setRevokingSessions(true);
    setMsg('');
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; token: string; message: string }>('/api/me/revoke-other-sessions', {
        method: 'POST',
      });
      if (res.token) setAuthToken(res.token);
      setMsg(res.message || 'All other sessions signed out.');
    } catch (err: any) {
      setError(err.message || 'Unable to lock other sessions.');
    } finally {
      setRevokingSessions(false);
    }
  }

  async function handleStart2faSetup() {
    setError('');
    setMsg('');
    setTwoFaBusy(true);
    setTwoFaRecoveryCodes([]);
    try {
      const res = await apiFetch<{ secretBase32: string; otpauthUri: string; qrDataUrl: string }>('/api/me/2fa/setup', {
        method: 'POST',
      });
      setTwoFaSetup({ secretBase32: res.secretBase32, qrDataUrl: res.qrDataUrl });
      setTwoFaVerifyCode('');
    } catch (err: any) {
      setError(err.message || 'Unable to generate 2FA authenticator setup.');
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function handleEnable2fa(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setTwoFaBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; recoveryCodes: string[] }>('/api/me/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaVerifyCode.trim() }),
      });
      setTwoFaSetup(null);
      setTwoFaVerifyCode('');
      setTwoFaRecoveryCodes(res.recoveryCodes || []);
      setMsg('Two-Factor Authentication enabled. Save your one-time recovery codes securely.');
      await loadTwoFaStatus();
    } catch (err: any) {
      setError(err.message || 'Invalid 6-digit verification code.');
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function handleDisable2fa(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setTwoFaBusy(true);
    try {
      await apiFetch('/api/me/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: twoFaDisablePassword || undefined,
          code: twoFaDisableCode.trim() || undefined,
        }),
      });
      setTwoFaDisableBox(false);
      setTwoFaDisablePassword('');
      setTwoFaDisableCode('');
      setTwoFaRecoveryCodes([]);
      setMsg('Two-Factor Authentication disabled.');
      await loadTwoFaStatus();
    } catch (err: any) {
      setError(err.message || 'Unable to disable 2FA.');
    } finally {
      setTwoFaBusy(false);
    }
  }

  const passwordStrength = evaluatePasswordStrength(newPassword);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Account Profile &amp; Security</h2>
        <p className="text-xs text-slate-400 mt-1">Manage your institutional identity and credentials</p>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {msg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSaveProfile} className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-4 border-b border-slate-800 pb-4">
            <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center font-display font-bold text-cyan-200">
              {user.avatar_initials}
            </div>
            <div>
              <p className="text-base font-bold text-white">{user.full_name}</p>
              <p className="text-xs text-slate-400 font-mono">
                {user.email} · Role: {user.role.toUpperCase()}
                {user.role === 'student' && profile?.student_code ? ` · Student ID: ${profile.student_code}` : ''}
                {user.role === 'teacher' && profile?.employee_code ? ` · Teacher ID: ${profile.employee_code}` : ''}
                {user.role === 'staff' && profile?.staff_code ? ` · Staff ID: ${profile.staff_code}` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>

            {user.role === 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                />
              </div>
            )}

            {user.role !== 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                />
              </div>
            )}
          </div>

          {user.role === 'student' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Faculty</label>
                  <input
                    type="text"
                    value={faculty}
                    onChange={(e) => setFaculty(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Semester</label>
                  <input
                    type="text"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Academic Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                />
              </div>
            </>
          )}

          {user.role === 'teacher' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Office Hours</label>
                  <input
                    type="text"
                    value={officeHours}
                    onChange={(e) => setOfficeHours(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  My Teaching Subjects (Quick Queue Filters)
                </label>
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_OPTIONS.map((sub) => {
                    const selected = subjects.includes(sub);
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => toggleSubject(sub)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          selected
                            ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-white'
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {user.role === 'staff' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Duty Shift</label>
                <input
                  type="text"
                  value={shiftWindow}
                  onChange={(e) => setShiftWindow(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Gate Assignment</label>
                <input
                  type="text"
                  value={gateAssignment}
                  onChange={(e) => setGateAssignment(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                />
              </div>
            </div>
          )}

          <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950">
            Save Profile Changes
          </button>
        </form>

        <div className="lg:col-span-5 space-y-5 h-fit">
          <form onSubmit={handleChangePassword} className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <KeyRound className="w-4 h-4 text-cyan-400" />
              Update Password
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-300">New Strong Password</label>
                {newPassword && (
                  <span className={`text-[11px] font-semibold ${passwordStrength.valid ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {passwordStrength.label}
                  </span>
                )}
              </div>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                className="w-full px-3 py-2 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              />
              {newPassword && (
                <div className="grid grid-cols-5 gap-1 text-[10px] mt-2">
                  {[
                    { label: '8+ chars', ok: passwordStrength.checks.length },
                    { label: 'A-Z', ok: passwordStrength.checks.upper },
                    { label: 'a-z', ok: passwordStrength.checks.lower },
                    { label: '0-9', ok: passwordStrength.checks.number },
                    { label: 'Symbol', ok: passwordStrength.checks.special },
                  ].map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center justify-center gap-0.5 py-1 rounded border ${
                        rule.ok
                          ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                          : 'border-slate-800 bg-slate-900/50 text-slate-500'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                      {rule.label}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              type="submit"
              className="w-full py-2 px-4 text-xs font-semibold rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 transition-colors"
            >
              Update Password
            </button>
          </form>

          {/* Two-Factor Authentication (2FA) */}
          <div className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                Two-Factor Authentication (2FA)
              </div>
              <span
                className={`text-xs font-semibold ${twoFaEnabled ? 'text-emerald-400' : 'text-amber-300'}`}
              >
                {twoFaEnabled ? 'Active' : 'Not Enabled'}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Protect your institutional account with an Authenticator app (Google Authenticator, Authy, or Microsoft Authenticator) using 6-digit TOTP codes.
            </p>

            {twoFaRecoveryCodes.length > 0 && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3.5 space-y-2">
                <p className="text-xs font-semibold text-emerald-300">
                  Save Your One-Time Recovery Codes (shown once)
                </p>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-xs text-white">
                  {twoFaRecoveryCodes.map((code) => (
                    <div key={code} className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800 text-center">
                      {code}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!twoFaEnabled && !twoFaSetup && (
              <button
                type="button"
                disabled={twoFaBusy}
                onClick={handleStart2faSetup}
                className="w-full py-2 px-4 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
              >
                {twoFaBusy ? 'Generating Authenticator QR...' : 'Enable 2FA Authenticator'}
              </button>
            )}

            {twoFaSetup && (
              <form onSubmit={handleEnable2fa} className="space-y-3 border-t border-slate-800 pt-3">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={twoFaSetup.qrDataUrl}
                    alt="Scan 2FA QR Code"
                    className="w-32 h-32 rounded-lg bg-white p-1.5 shrink-0"
                  />
                  <div className="space-y-2 min-w-0 w-full">
                    <p className="text-xs text-slate-300">
                      1. Scan this QR code in your Authenticator app, or enter the manual secret key:
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 truncate px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-cyan-300">
                        {twoFaSetup.secretBase32}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(twoFaSetup.secretBase32);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 1800);
                        }}
                        className="p-1.5 rounded border border-slate-700 text-slate-300 hover:text-white"
                        title="Copy Secret Key"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {copiedSecret && <p className="text-[11px] text-emerald-400">Secret copied.</p>}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    2. Enter 6-Digit Verification Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={twoFaVerifyCode}
                      onChange={(e) => setTwoFaVerifyCode(e.target.value)}
                      placeholder="6-digit code"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-slate-900/80 border border-slate-700 rounded-lg text-white"
                    />
                    <button
                      type="submit"
                      disabled={twoFaBusy}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                    >
                      {twoFaBusy ? 'Verifying...' : 'Verify & Activate'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {twoFaEnabled && (
              <div className="space-y-3 border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Recovery codes remaining: <strong className="text-white font-mono">{remainingRecoveryCodes}</strong></span>
                  {twoFaVerifiedAt && <span className="font-mono">{twoFaVerifiedAt.slice(0, 10)}</span>}
                </div>
                {!twoFaDisableBox ? (
                  <button
                    type="button"
                    onClick={() => setTwoFaDisableBox(true)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-500/35 text-red-300 hover:bg-red-500/15"
                  >
                    Disable 2FA
                  </button>
                ) : (
                  <form onSubmit={handleDisable2fa} className="space-y-2.5 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                    <p className="text-[11px] text-slate-300">Confirm with your current password or 6-digit 2FA code:</p>
                    <input
                      type="password"
                      value={twoFaDisablePassword}
                      onChange={(e) => setTwoFaDisablePassword(e.target.value)}
                      placeholder="Current password (or leave blank if using 2FA code)"
                      className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-white"
                    />
                    <input
                      type="text"
                      value={twoFaDisableCode}
                      onChange={(e) => setTwoFaDisableCode(e.target.value)}
                      placeholder="6-digit 2FA code (optional if password given)"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-slate-900 border border-slate-700 rounded text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setTwoFaDisableBox(false)}
                        className="px-3 py-1.5 text-xs rounded border border-slate-700 text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={twoFaBusy}
                        className="flex-1 py-1.5 px-3 text-xs font-semibold rounded bg-red-500 hover:bg-red-400 text-white"
                      >
                        Confirm Disable 2FA
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Shield className="w-4 h-4 text-cyan-400" />
              Account Session Control
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Protect your campus account by signing out older sessions on other devices.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={revokingSessions}
                onClick={handleRevokeOtherSessions}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 disabled:opacity-50"
              >
                {revokingSessions ? 'Signing Out Other Sessions...' : 'Sign Out All Other Sessions'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- SMART ANALYTICS CHARTS ----------------

const CHART_COLORS = ['#38BDF8', '#22D3EE', '#3B82F6', '#10B981', '#F59E0B'];

export function SmartAnalyticsCharts({ data }: { data: AnalyticsData | null }) {
  if (!data) {
    return <div className="glass-panel rounded-xl p-8 text-sm text-slate-400">Loading database analytics...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Accounts', value: data.totals.totalUsers, sub: `${data.totals.activeUsers} active` },
          { label: 'Academic Doubts', value: data.totals.totalQuestions, sub: `${data.totals.totalAnswers} answers posted` },
          { label: 'Library Materials', value: data.totals.totalResources, sub: `${data.totals.totalNotices} active notices` },
          { label: 'QR Gate Records', value: data.totals.totalQrRecords, sub: `${data.totals.pendingVerifications} pending verification` },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">{kpi.value}</p>
            <p className="mt-1 text-xs text-cyan-300 font-mono tabular-nums">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Campus QR Entry &amp; Exit Activity (SQLite Records)</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.qrDaily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1528', borderColor: '#1E3A5F', fontSize: '12px', color: '#F1F5F9' }}
                />
                <Legend />
                <Area type="monotone" dataKey="entries" name="Gate Entries" stroke="#22D3EE" fill="#22D3EE" fillOpacity={0.22} />
                <Area type="monotone" dataKey="exits" name="Gate Exits" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Academic Doubts by Subject</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.questionsBySubject} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <YAxis type="category" dataKey="subject" stroke="#94A3B8" fontSize={11} width={140} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1528', borderColor: '#1E3A5F', fontSize: '12px', color: '#F1F5F9' }}
                />
                <Bar dataKey="count" name="Questions" fill="#38BDF8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Top Viewed Knowledge Library Resources</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.resourcesTop}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="subject" stroke="#94A3B8" fontSize={10} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1528', borderColor: '#1E3A5F', fontSize: '12px', color: '#F1F5F9' }}
                />
                <Bar dataKey="views_count" name="Views" fill="#22D3EE" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">User Distribution &amp; QR Verification Breakdown</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.usersByRole} dataKey="count" nameKey="role" outerRadius={70} label>
                  {data.usersByRole.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1528', borderColor: '#1E3A5F', fontSize: '12px', color: '#F1F5F9' }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>

            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.qrByStatus} dataKey="count" nameKey="status" outerRadius={70} label>
                  {data.qrByStatus.map((_, idx) => (
                    <Cell key={idx} fill={CHART_COLORS[(idx + 1) % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1528', borderColor: '#1E3A5F', fontSize: '12px', color: '#F1F5F9' }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
