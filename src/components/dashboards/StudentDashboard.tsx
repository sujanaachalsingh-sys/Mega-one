import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Mail,
  QrCode,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../api.ts';
import {
  type NoticeItem,
  type QRRecordItem,
  type QRTokenItem,
  type QuestionItem,
  SUBJECT_OPTIONS,
  type User,
} from '../../types.ts';
import {
  KnowledgeLibraryPanel,
  NoticesPanel,
  ProfileSettingsPanel,
} from '../shared/CampusSharedModules.tsx';
import { AdminContactPanel } from '../shared/AdminContactPanel.tsx';
import { ApplicationsPanel, type ApplicationPrefill } from '../shared/ApplicationsPanel.tsx';
import { AttendancePanel } from '../shared/AttendancePanel.tsx';
import { ComplaintsPanel } from '../shared/ComplaintsPanel.tsx';
import { HomeworkPanel } from '../shared/HomeworkPanel.tsx';
import { ProgrammingLabPanel } from '../shared/ProgrammingLabPanel.tsx';

export type StudentTab =
  | 'overview'
  | 'ask'
  | 'questions'
  | 'homework'
  | 'programming'
  | 'notices'
  | 'library'
  | 'attendance'
  | 'applications'
  | 'records'
  | 'complaints'
  | 'contact'
  | 'profile';

interface StudentDashboardProps {
  user: User;
  profile: any;
  activeTab: StudentTab;
  qrRefreshKey?: number;
  onTabChange: (tab: StudentTab) => void;
  onProfileUpdated: (user: User, profile: any) => void;
}

export function StudentDashboard({
  user,
  profile,
  activeTab,
  qrRefreshKey = 0,
  onTabChange,
  onProfileUpdated,
}: StudentDashboardProps) {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [qrRecords, setQrRecords] = useState<QRRecordItem[]>([]);
  const [activeTokens, setActiveTokens] = useState<QRTokenItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'answered'>('all');
  const [questionScope, setQuestionScope] = useState<'all' | 'mine'>('all');
  const [questionSubject, setQuestionSubject] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Ask Doubt State
  const [subject, setSubject] = useState(SUBJECT_OPTIONS[0]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [uploadedImages, setUploadedImages] = useState<Array<{ filename: string; url: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [aiDraft, setAiDraft] = useState<{
    answer: string;
    suggestedCategory: string;
    mode: string;
    model: string | null;
    disclaimer: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState('');

  // QR Scanner State
  const [qrInput, setQrInput] = useState('');
  const [qrScanMsg, setQrScanMsg] = useState('');
  const [qrScanError, setQrScanError] = useState('');
  const [qrEventFilter, setQrEventFilter] = useState<'all' | 'entry' | 'exit'>('all');
  const [cameraActive, setCameraActive] = useState(false);
  const [selfSummary, setSelfSummary] = useState<{
    myDoubts?: number;
    myAnswered?: number;
    hwDone?: number;
    hwNotDone?: number;
    attendancePct?: number;
    qrTotal?: number;
    codingDone?: number;
    myComplaints?: number;
    myApplicationsPending?: number;
    myApplicationsAccepted?: number;
  }>({});
  const [appPrefill, setAppPrefill] = useState<ApplicationPrefill | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  async function loadStudentData() {
    setLoading(true);
    setError('');
    try {
      const results = await Promise.allSettled([
        apiFetch<{ questions: QuestionItem[] }>('/api/questions'),
        apiFetch<{ notices: NoticeItem[] }>('/api/notices'),
        apiFetch<{ records: QRRecordItem[] }>('/api/qr/records'),
        apiFetch<{ tokens: QRTokenItem[] }>('/api/qr/tokens'),
        apiFetch<{ metrics: any }>('/api/me/self-summary'),
      ]);

      if (results[0].status === 'fulfilled') setQuestions(results[0].value.questions);
      else setError(results[0].reason?.message || 'Unable to load student doubts.');

      if (results[1].status === 'fulfilled') setNotices(results[1].value.notices);
      if (results[2].status === 'fulfilled') setQrRecords(results[2].value.records);
      if (results[3].status === 'fulfilled') setActiveTokens(results[3].value.tokens);
      if (results[4].status === 'fulfilled' && results[4].value.metrics) setSelfSummary(results[4].value.metrics);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudentData();
    return () => {
      stopCamera();
    };
  }, [qrRefreshKey]);

  async function handleImageFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (uploadedImages.length + files.length > 4) {
      setError('You can attach at most 4 images per question.');
      return;
    }

    setError('');
    setUploading(true);
    try {
      const payloadImages: Array<{ name: string; dataUrl: string }> = [];
      for (const file of Array.from(files)) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          throw new Error('Only PNG, JPEG, and WebP images are permitted.');
        }
        if (file.size > 2 * 1024 * 1024) {
          throw new Error(`${file.name} exceeds 2 MB limit.`);
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Failed to read image file.'));
          reader.readAsDataURL(file);
        });
        payloadImages.push({ name: file.name, dataUrl });
      }

      const res = await apiFetch<{ files: Array<{ filename: string; url: string }> }>('/api/uploads/images', {
        method: 'POST',
        body: JSON.stringify({ images: payloadImages }),
      });
      setUploadedImages((prev) => [...prev, ...res.files]);
    } catch (err: any) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleRequestAiDraft() {
    if (!title.trim() || !body.trim()) {
      setError('Enter a question title and details before requesting assistance.');
      return;
    }
    setError('');
    setAiLoading(true);
    try {
      const res = await apiFetch<any>('/api/ai/doubt-assist', {
        method: 'POST',
        body: JSON.stringify({
          subject,
          title,
          body,
          imageFilenames: uploadedImages.map((i) => i.filename),
        }),
      });
      setAiDraft(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmitQuestion(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitSuccess('');
    setSubmittingQuestion(true);
    try {
      await apiFetch('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          subject,
          title,
          body,
          images: uploadedImages.map((i) => i.url),
          aiDraftAnswer: aiDraft?.answer || '',
          aiCategory: aiDraft?.suggestedCategory || '',
          aiModelUsed: aiDraft ? (aiDraft.model || 'Local Campus Index') : '',
        }),
      });
      setTitle('');
      setBody('');
      setUploadedImages([]);
      setAiDraft(null);
      setSubmitSuccess('Your doubt has been submitted to subject teachers.');
      await loadStudentData();
      onTabChange('questions');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingQuestion(false);
    }
  }

  async function handleDeleteQuestion(id: number) {
    try {
      await apiFetch(`/api/questions/${id}`, { method: 'DELETE' });
      setQuestions((prev) => prev.filter((q) => q.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function submitQrScan(codeOrPayload: string) {
    setQrScanError('');
    setQrScanMsg('');
    try {
      const res = await apiFetch<{ message: string; gateName: string; eventType: string }>('/api/qr/scan', {
        method: 'POST',
        body: JSON.stringify({ rawInput: codeOrPayload }),
      });
      setQrScanMsg(res.message);
      setQrInput('');
      await loadStudentData();
    } catch (err: any) {
      setQrScanError(err.message);
    }
  }

  async function startCameraScanner() {
    setQrScanError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);

      // Use native BarcodeDetector if browser supports it
      const Detector = (window as any).BarcodeDetector;
      if (Detector) {
        const detector = new Detector({ formats: ['qr_code'] });
        const interval = window.setInterval(async () => {
          if (!videoRef.current || !streamRef.current) {
            window.clearInterval(interval);
            return;
          }
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              window.clearInterval(interval);
              stopCamera();
              await submitQrScan(barcodes[0].rawValue);
            }
          } catch {
            // continue scanning
          }
        }, 650);
      }
    } catch {
      setQrScanError('Camera access unavailable or denied. Use manual QR code entry or active campus QR quick-scan below.');
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  const pendingCount = questions.filter((q) => q.status === 'pending').length;
  const answeredCount = questions.filter((q) => q.status === 'answered').length;
  const myQuestionsCount = questions.filter((q) => q.student_id === user.id).length;
  const verifiedVisits = qrRecords.filter((r) => r.status === 'verified' || r.status === 'corrected').length;
  const filteredQuestions = questions.filter((q) => {
    if (questionScope === 'mine' && q.student_id !== user.id) return false;
    if (questionSubject !== 'All' && q.subject !== questionSubject) return false;
    if (statusFilter !== 'all' && q.status !== statusFilter) return false;
    return true;
  });

  if (activeTab === 'notices') return <NoticesPanel user={user} />;
  if (activeTab === 'library') return <KnowledgeLibraryPanel user={user} />;
  if (activeTab === 'homework') return <HomeworkPanel user={user} />;
  if (activeTab === 'programming') return <ProgrammingLabPanel user={user} />;
  if (activeTab === 'attendance') {
    return (
      <AttendancePanel
        user={user}
        onApplyAbsence={(prefill) => {
          setAppPrefill(prefill);
          onTabChange('applications');
        }}
      />
    );
  }
  if (activeTab === 'applications') {
    return (
      <ApplicationsPanel
        user={user}
        prefill={appPrefill}
        onClearPrefill={() => setAppPrefill(null)}
      />
    );
  }
  if (activeTab === 'complaints') return <ComplaintsPanel user={user} />;
  if (activeTab === 'contact') return <AdminContactPanel user={user} />;
  if (activeTab === 'profile') {
    return <ProfileSettingsPanel user={user} profile={profile} onProfileUpdated={onProfileUpdated} />;
  }

  if (activeTab === 'ask') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-white">Ask an Academic Doubt</h2>
          <p className="text-xs text-slate-400 mt-1">
            Attach up to 4 problem/notebook images, preview an optional AI study draft, and send to Mega College faculty
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
        )}

        <form onSubmit={handleSubmitQuestion} className="glass-panel rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Question Headline</label>
              <input
                type="text"
                required
                minLength={5}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summarize your doubt concisely..."
                className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Detailed Question</label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Explain what you tried and where you got stuck..."
              className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          {/* Multi-Image Upload */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-300">
                Attach Problem Images (PNG, JPEG, WebP · max 4 files, 2 MB each)
              </label>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-cyan-400" />
                {uploading ? 'Uploading...' : 'Select Images'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  disabled={uploading || uploadedImages.length >= 4}
                  onChange={handleImageFiles}
                  className="hidden"
                />
              </label>
            </div>

            {uploadedImages.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {uploadedImages.map((img) => (
                  <div key={img.filename} className="relative rounded-lg overflow-hidden border border-slate-700 bg-slate-950 aspect-video">
                    <img src={img.url} alt="Uploaded doubt attachment" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setUploadedImages((prev) => prev.filter((x) => x.filename !== img.filename))}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-slate-950/85 text-slate-200 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {aiDraft && (
            <div className="rounded-xl border border-cyan-400/30 bg-slate-950/75 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-cyan-300">{aiDraft.disclaimer}</span>
                <span className="font-mono text-slate-400">
                  Topic: {aiDraft.suggestedCategory} {aiDraft.model ? `· ${aiDraft.model}` : ''}
                </span>
              </div>
              <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">{aiDraft.answer}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleRequestAiDraft}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
            >
              <Sparkles className="w-4 h-4" />
              {aiLoading ? 'Generating Study Draft...' : 'Preview AI / Local Study Draft'}
            </button>

            <button
              type="submit"
              disabled={submittingQuestion}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
            >
              <Send className="w-4 h-4" />
              {submittingQuestion ? 'Submitting...' : 'Submit Doubt to Teachers'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (activeTab === 'questions') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Student Doubts &amp; Faculty Answers</h2>
            <p className="text-xs text-slate-400 mt-1">
              Browse doubts across Mega College students or filter to your own submitted questions
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onTabChange('ask')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap"
            >
              Ask New Doubt
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
            {([
              ['all', 'All Student Doubts'],
              ['mine', 'My Doubts'],
            ] as const).map(([sc, label]) => (
              <button
                key={sc}
                type="button"
                onClick={() => setQuestionScope(sc)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  questionScope === sc ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg w-fit">
            {(['all', 'pending', 'answered'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                  statusFilter === st ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <select
            value={questionSubject}
            onChange={(e) => setQuestionSubject(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-900/80 border border-slate-800 rounded-lg text-white"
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

        {submitSuccess && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {submitSuccess}
          </div>
        )}

        {loading ? (
          <div className="glass-panel rounded-xl p-8 text-center text-sm text-slate-400">Loading student doubts...</div>
        ) : filteredQuestions.length === 0 ? (
          <div className="glass-panel rounded-xl p-8 text-center space-y-3">
            <p className="text-sm text-slate-300">No student doubts match this filter yet.</p>
            <button
              type="button"
              onClick={() => onTabChange('ask')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950"
            >
              Ask Your First Doubt
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((q) => (
              <article key={q.id} className="glass-panel rounded-xl p-4 sm:p-5 space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{q.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {q.student_id === user.id ? 'Asked by You' : q.student_name}
                        {q.student_code ? ` (${q.student_code})` : ''}
                      </span>
                      {q.ai_category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{q.ai_category}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={q.status === 'answered' ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-medium'}>
                        {q.status === 'answered' ? 'Answered by Faculty' : 'Pending Review'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{q.created_at}</span>
                    </div>
                    <h3 className="text-base font-bold text-white break-words">{q.title}</h3>
                  </div>

                  {q.student_id === user.id && q.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg self-start shrink-0"
                      title="Delete pending question"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line break-words">{q.body}</p>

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
                        <img src={url} alt="Question attachment" className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}

                {q.ai_draft_answer && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 space-y-1.5">
                    <p className="text-xs font-medium text-cyan-300">
                      Preliminary Study Draft ({q.ai_model_used || 'Assistant'}) — Not a replacement for teacher verification
                    </p>
                    <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed break-words">{q.ai_draft_answer}</p>
                  </div>
                )}

                {q.answers.map((ans) => (
                  <div key={ans.id} className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-300">
                        {ans.teacher_name} ({ans.teacher_department || 'Faculty'})
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {ans.is_ai_verified ? 'Verified AI Draft + Faculty Review · ' : ''}
                        {ans.created_at}
                      </span>
                    </div>
                    <p className="text-sm text-slate-100 whitespace-pre-line leading-relaxed break-words">{ans.body}</p>
                  </div>
                ))}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (activeTab === 'records') {
    const entryCount = qrRecords.filter((r) => r.event_type === 'entry').length;
    const exitCount = qrRecords.filter((r) => r.event_type === 'exit').length;
    const filteredQrRecords = qrRecords.filter((r) =>
      qrEventFilter === 'all' ? true : r.event_type === qrEventFilter
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Smart Campus QR &amp; Entry/Exit Records</h2>
            <p className="text-xs text-slate-400 mt-1">
              Scan any gate QR with your phone camera to visit this portal and log campus entry/exit across every faculty.
            </p>
          </div>
          <div className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200 font-mono">
            {profile?.faculty || 'All Faculties'} · {profile?.student_code || 'MC-STUDENT'}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="glass-panel rounded-xl p-4">
            <p className="text-[11px] text-slate-400">Campus Entries</p>
            <p className="mt-1 text-xl font-bold font-mono text-emerald-300 tabular-nums">{entryCount}</p>
          </div>
          <div className="glass-panel rounded-xl p-4">
            <p className="text-[11px] text-slate-400">Campus Exits</p>
            <p className="mt-1 text-xl font-bold font-mono text-sky-300 tabular-nums">{exitCount}</p>
          </div>
          <div className="glass-panel rounded-xl p-4">
            <p className="text-[11px] text-slate-400">Verified Visits</p>
            <p className="mt-1 text-xl font-bold font-mono text-white tabular-nums">{verifiedVisits}</p>
          </div>
        </div>

        {qrScanMsg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {qrScanMsg}
          </div>
        )}
        {qrScanError && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {qrScanError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 glass-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">QR Gate Scanner</h3>
              <button
                type="button"
                onClick={() => (cameraActive ? stopCamera() : startCameraScanner())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/15"
              >
                <Camera className="w-3.5 h-3.5" />
                {cameraActive ? 'Stop Camera' : 'Use Camera'}
              </button>
            </div>

            {cameraActive && (
              <div className="rounded-lg overflow-hidden border border-cyan-400/30 bg-black aspect-video">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQrScan(qrInput);
              }}
              className="space-y-3"
            >
              <label className="block text-xs font-medium text-slate-300">Enter Gate Code or Scanned Website URL</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="e.g. MEGA-GATE-A-ENTRY-2026 or https://.../?qr=..."
                  className="flex-1 px-3 py-2 text-xs font-mono bg-slate-900/80 border border-slate-700 rounded-lg text-white placeholder:font-sans"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap"
                >
                  Record Scan
                </button>
              </div>
            </form>

            <div className="border-t border-slate-800 pt-4 space-y-2.5">
              <p className="text-xs font-semibold text-cyan-300">Active Campus Gate QR Codes (All Faculties)</p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {activeTokens.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-800 bg-slate-900/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {t.gate_name} · {t.event_type.toUpperCase()}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">{t.code}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => submitQrScan(t.code)}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded bg-sky-500/20 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 whitespace-nowrap shrink-0"
                    >
                      Scan Now
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">My Campus Entry &amp; Exit History</h3>
              <div className="flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
                {(['all', 'entry', 'exit'] as const).map((ev) => (
                  <button
                    key={ev}
                    type="button"
                    onClick={() => setQrEventFilter(ev)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded capitalize ${
                      qrEventFilter === ev ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {ev}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Gate</th>
                    <th className="py-2.5 pr-3 font-medium">Event</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 pr-3 font-medium">Scanned At</th>
                    <th className="py-2.5 font-medium">Staff Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredQrRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 pr-3 text-slate-200 font-medium">{rec.gate_name}</td>
                      <td className="py-2.5 pr-3 uppercase font-mono text-cyan-300">{rec.event_type}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={
                            rec.status === 'verified'
                              ? 'text-emerald-400 font-semibold'
                              : rec.status === 'corrected'
                              ? 'text-sky-300 font-semibold'
                              : rec.status === 'rejected'
                              ? 'text-red-400 font-semibold'
                              : 'text-amber-300'
                          }
                        >
                          {rec.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400">{rec.scanned_at}</td>
                      <td className="py-2.5 text-slate-400">
                        {rec.correction_note || (rec.verified_by_name ? `Verified by ${rec.verified_by_name}` : 'Awaiting staff check')}
                      </td>
                    </tr>
                  ))}
                  {filteredQrRecords.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No QR campus records recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Overview Tab
  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-cyan-300 font-medium">
            Smart Mega, Connected Mega · {profile?.faculty || 'BSc.CSIT'} · {profile?.semester || 'Semester'} ·{' '}
            <span className="font-mono">Student ID: {profile?.student_code || 'MC-STUDENT'}</span>
          </p>
          <h2 className="text-2xl font-bold text-white mt-1">Welcome, {user.full_name}</h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onTabChange('ask')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
          >
            Ask Academic Doubt
          </button>
          <button
            type="button"
            onClick={() => onTabChange('programming')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
          >
            Programming Lab
          </button>
          <button
            type="button"
            onClick={() => onTabChange('homework')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Homework &amp; Records
          </button>
          <button
            type="button"
            onClick={() => onTabChange('applications')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            Leave Applications
          </button>
          <button
            type="button"
            onClick={() => onTabChange('records')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-cyan-400/50 text-slate-200"
          >
            <QrCode className="w-3.5 h-3.5 text-cyan-400" />
            Campus QR Check-In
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

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Student Doubts', value: questions.length, sub: `${myQuestionsCount} yours · ${pendingCount} pending` },
          { label: 'Answered Doubts', value: answeredCount, sub: 'Teacher explanations' },
          { label: 'Verified Campus Visits', value: verifiedVisits, sub: `${qrRecords.length} total scans` },
          { label: 'Active Notices', value: notices.length, sub: 'Campus bulletins' },
        ].map((kpi) => (
          <div key={kpi.label} className="glass-panel rounded-xl p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">{kpi.value}</p>
            <p className="mt-1 text-xs text-cyan-300">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Recent Student Doubts</h3>
            <button type="button" onClick={() => onTabChange('questions')} className="text-xs text-cyan-300 hover:underline">
              View All
            </button>
          </div>
          {loading ? (
            <p className="text-xs text-slate-400">Loading doubts...</p>
          ) : questions.length === 0 ? (
            <div className="py-4 space-y-2">
              <p className="text-xs text-slate-400">No doubts posted yet.</p>
              <button
                type="button"
                onClick={() => onTabChange('ask')}
                className="text-xs font-semibold text-cyan-300 hover:underline"
              >
                Ask your first academic doubt
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {questions.slice(0, 4).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onTabChange('questions')}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-90"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white break-words">{q.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {q.subject} · {q.student_id === user.id ? 'You' : q.student_name}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs shrink-0 ${
                      q.status === 'answered' ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {q.status === 'answered' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    {q.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Latest College Notices</h3>
            <button type="button" onClick={() => onTabChange('notices')} className="text-xs text-cyan-300 hover:underline">
              Browse All
            </button>
          </div>
          <div className="divide-y divide-slate-800/80">
            {notices.slice(0, 4).map((n) => (
              <div key={n.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="text-cyan-300 font-medium">{n.category}</span>
                  <span className="font-mono tabular-nums">{n.event_date || n.created_at.slice(0, 10)}</span>
                </div>
                <p className="text-sm font-semibold text-white">{n.title}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
