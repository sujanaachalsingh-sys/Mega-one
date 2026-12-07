import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Code2, Play, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../api.ts';
import type { ProgrammingLesson, User } from '../../types.ts';

export function ProgrammingLabPanel({ user }: { user: User }) {
  const [lessons, setLessons] = useState<ProgrammingLesson[]>([]);
  const [trackFilter, setTrackFilter] = useState<string>('All');
  const [selected, setSelected] = useState<ProgrammingLesson | null>(null);
  const [code, setCode] = useState('');
  const [output, setOutput] = useState('');
  const [mentorText, setMentorText] = useState('');
  const [mentorLoading, setMentorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Teacher / Admin create lesson
  const [showCreate, setShowCreate] = useState(false);
  const [newTrack, setNewTrack] = useState<ProgrammingLesson['track']>('JavaScript');
  const [newTitle, setNewTitle] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<ProgrammingLesson['difficulty']>('Beginner');
  const [newDescription, setNewDescription] = useState('');
  const [newStarter, setNewStarter] = useState('console.log("Hello Mega College");');
  const [newHint, setNewHint] = useState('');
  const [newExpected, setNewExpected] = useState('Hello Mega College');

  const canCreate = ['teacher', 'admin'].includes(user.role);

  async function loadLessons(preserveId?: number) {
    try {
      const res = await apiFetch<{ lessons: ProgrammingLesson[] }>('/api/programming/lessons');
      setLessons(res.lessons);
      if (res.lessons.length > 0) {
        const target =
          (preserveId ? res.lessons.find((l) => l.id === preserveId) : null) ||
          (selected ? res.lessons.find((l) => l.id === selected.id) : null) ||
          res.lessons[0];
        setSelected(target);
        setCode(target.progress?.last_code || target.starter_code);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadLessons();
  }, []);

  function selectLesson(lesson: ProgrammingLesson) {
    setSelected(lesson);
    setCode(lesson.progress?.last_code || lesson.starter_code);
    setOutput('');
    setMentorText('');
    setError('');
  }

  function handleRunCode() {
    if (!selected) return;
    setError('');
    if (selected.track !== 'JavaScript') {
      setOutput(
        `[${selected.track} Reference Check]\nBrowser direct execution runs JavaScript natively.\n\nExpected Output:\n${selected.expected_output}\n\nStudy Hint:\n${selected.solution_hint}`
      );
      return;
    }

    const logs: string[] = [];
    const customConsole = {
      log: (...args: unknown[]) => {
        logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
      },
    };

    try {
      const runner = new Function('console', code);
      runner(customConsole);
      setOutput(logs.length > 0 ? logs.join('\n') : '(Program ran with no console.log output)');
    } catch (err: any) {
      setOutput(`Runtime Error: ${err?.message || String(err)}`);
    }
  }

  async function handleSaveProgress(status: 'in_progress' | 'completed') {
    if (!selected) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/programming/progress', {
        method: 'POST',
        body: JSON.stringify({ lessonId: selected.id, status, code }),
      });
      await loadLessons(selected.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAskMentor() {
    if (!selected) return;
    setMentorLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ guidance: string; mode: string; model: string | null }>('/api/ai/code-mentor', {
        method: 'POST',
        body: JSON.stringify({ lessonId: selected.id, code }),
      });
      setMentorText(`${res.mode === 'gemini' ? `AI Code Mentor (${res.model})` : 'Local Study Hint'}:\n${res.guidance}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setMentorLoading(false);
    }
  }

  async function handleCreateLesson(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ id: number }>('/api/programming/lessons', {
        method: 'POST',
        body: JSON.stringify({
          track: newTrack,
          title: newTitle,
          difficulty: newDifficulty,
          description: newDescription,
          starterCode: newStarter,
          solutionHint: newHint,
          expectedOutput: newExpected,
        }),
      });
      setShowCreate(false);
      setNewTitle('');
      setNewDescription('');
      await loadLessons(res.id);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const completedCount = lessons.filter((l) => l.progress?.status === 'completed').length;
  const visibleLessons = lessons.filter((l) => (trackFilter === 'All' ? true : l.track === trackFilter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Interactive Programming Learning Lab</h2>
          <p className="text-xs text-slate-400 mt-1">
            Learn JavaScript, Python, C &amp; Data Structures, and SQL · Completed{' '}
            <span className="font-mono tabular-nums text-cyan-300">
              {completedCount}/{lessons.length}
            </span>{' '}
            lessons
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
            {['All', 'JavaScript', 'Python', 'C & DSA', 'SQL'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTrackFilter(t)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  trackFilter === t ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate(!showCreate)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Lesson
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      {showCreate && canCreate && (
        <form onSubmit={handleCreateLesson} className="glass-panel rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-white">Publish New Coding Exercise</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={newTrack}
              onChange={(e) => setNewTrack(e.target.value as ProgrammingLesson['track'])}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="JavaScript">JavaScript</option>
              <option value="Python">Python</option>
              <option value="C & DSA">C &amp; DSA</option>
              <option value="SQL">SQL</option>
            </select>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Lesson Title"
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
            <select
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value as ProgrammingLesson['difficulty'])}
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <input
            type="text"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Problem description..."
            className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
          />
          <textarea
            rows={4}
            value={newStarter}
            onChange={(e) => setNewStarter(e.target.value)}
            placeholder="Starter code..."
            className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-cyan-200"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newHint}
              onChange={(e) => setNewHint(e.target.value)}
              placeholder="Solution hint"
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
            <input
              type="text"
              value={newExpected}
              onChange={(e) => setNewExpected(e.target.value)}
              placeholder="Expected output"
              className="px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950">
            Save Lesson
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Curriculum List */}
        <div className="lg:col-span-4 space-y-2.5">
          {visibleLessons.map((lesson) => {
            const isSelected = selected?.id === lesson.id;
            const isDone = lesson.progress?.status === 'completed';
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => selectLesson(lesson)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-cyan-400/60 bg-sky-500/15'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-cyan-300 font-medium">
                    {lesson.track} · {lesson.difficulty}
                  </span>
                  {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                </div>
                <p className="text-sm font-bold text-white mt-1">{lesson.title}</p>
              </button>
            );
          })}
        </div>

        {/* Code Workspace */}
        {selected && (
          <div className="lg:col-span-8 glass-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <p className="text-xs text-cyan-300 font-medium">
                  {selected.track} · {selected.difficulty}
                </p>
                <h3 className="text-lg font-bold text-white mt-0.5">{selected.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCode(selected.starter_code);
                  setOutput('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Code
              </button>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">{selected.description}</p>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400">
                  <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                  Code Editor ({selected.track})
                </span>
                <span className="text-[11px] font-mono text-slate-500">Expected: {selected.expected_output}</span>
              </div>
              <textarea
                rows={10}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                className="w-full p-4 text-xs font-mono leading-relaxed bg-[#040914] border border-slate-800 rounded-lg text-cyan-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunCode}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
                >
                  <Play className="w-3.5 h-3.5" />
                  {selected.track === 'JavaScript' ? 'Run JavaScript' : 'Check Expected Output'}
                </button>
                <button
                  type="button"
                  disabled={mentorLoading}
                  onClick={handleAskMentor}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {mentorLoading ? 'Analyzing...' : 'Code Mentor Hint'}
                </button>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveProgress('completed')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-200 hover:text-slate-950 border border-emerald-400/30 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {selected.progress?.status === 'completed' ? 'Completed (Save Again)' : 'Mark Completed'}
              </button>
            </div>

            {output && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5">
                <p className="text-[11px] font-mono text-slate-400 mb-1">Console / Verification Output</p>
                <pre className="text-xs font-mono text-emerald-300 whitespace-pre-wrap">{output}</pre>
              </div>
            )}

            {mentorText && (
              <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3.5">
                <pre className="text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">{mentorText}</pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
