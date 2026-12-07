import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Code2,
  Mail,
  MapPin,
  MessageSquareWarning,
  Phone,
  QrCode,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api.ts';
import type { AdminContactCategory, AdminContactDirectory, User, UserRole } from '../types.ts';
import { MegaOneLogo } from './MegaOneLogo.tsx';

interface PortalLandingProps {
  onOpenAuth: (mode: 'login' | 'register' | 'reset') => void;
  onOpenDocs: () => void;
  onAuthenticated: (data: { user: User; profile: any }) => void;
}

interface PublicOverview {
  counts: {
    students: number;
    teachers: number;
    staff: number;
    notices: number;
    resources: number;
    answeredQuestions: number;
  };
  recentNotices: Array<{
    id: number;
    title: string;
    category: string;
    priority: string;
    event_date: string;
    is_demo: number;
  }>;
  aiConfigured: boolean;
  adminContact?: AdminContactDirectory;
}

const PUBLIC_CONTACT_CATEGORIES: AdminContactCategory[] = [
  'General Inquiry',
  'Academic & Exam',
  'Fee & Scholarship',
  'ID & Verification',
  'Disciplinary / Conduct',
  'Emergency / Urgent',
];

const HERO_IMG = '/src/assets/images/hero_mega_campus_1796619474042.jpg';
const LAB_IMG = '/src/assets/images/campus_innovation_lab_1796619474805.jpg';

export function PortalLanding({ onOpenAuth, onOpenDocs, onAuthenticated }: PortalLandingProps) {
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [labImgFailed, setLabImgFailed] = useState(false);
  const [demoLoading, setDemoLoading] = useState<UserRole | null>(null);
  const [demoError, setDemoError] = useState('');

  // Public contact administration form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactCategory, setContactCategory] = useState<AdminContactCategory>('General Inquiry');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactSuccess, setContactSuccess] = useState('');

  useEffect(() => {
    apiFetch<PublicOverview>('/api/public/overview')
      .then(setOverview)
      .catch(() => {});
  }, []);

  async function handlePublicContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactError('');
    setContactSuccess('');
    setContactSending(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact-admin', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          phone: contactPhone,
          category: contactCategory,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setContactSubject('');
      setContactMessage('');
      setContactSuccess(res.message || 'Inquiry delivered to Mega College Central Administration.');
    } catch (err: any) {
      setContactError(err.message || 'Unable to send inquiry right now.');
    } finally {
      setContactSending(false);
    }
  }

  async function launchDemo(role: UserRole) {
    setDemoError('');
    setDemoLoading(role);
    try {
      const data = await apiFetch<{ token: string; user: User; profile: any }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setAuthToken(data.token);
      onAuthenticated({ user: data.user, profile: data.profile });
    } catch (err: any) {
      setDemoError(err.message || 'Unable to start demo session.');
    } finally {
      setDemoLoading(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 network-grid-bg">
      {/* Top Bar Contract: 3 exact zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060D1A]/85 backdrop-blur-md">
        <div className="max-w-[1360px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a href="#top" className="shrink-0">
            <MegaOneLogo size={32} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#ecosystem" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Ecosystem
            </a>
            <a href="#analysis" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Challenges
            </a>
            <a href="#roadmap" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Roadmap
            </a>
            <a href="#contact" className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0">
              Contact Admin
            </a>
            <button
              type="button"
              onClick={onOpenDocs}
              className="hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              Setup Docs
            </button>
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hidden sm:inline-block px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 text-slate-200 hover:border-cyan-400/50 transition-colors whitespace-nowrap shrink-0"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1360px] mx-auto px-6 py-10 md:py-14 space-y-16">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-medium text-cyan-300 tracking-wide">
                Mega College, Nepal · Smart Mega, Connected Mega — Technology in Education
              </p>
              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.12]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                One College. One Network. Infinite Possibilities.
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                MEGA ONE unifies students, teachers, campus operations staff, and administrators on a single relational
                platform—connecting academic doubt resolution, verified QR campus entry/exit tracking, notices, and a
                searchable knowledge library.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors"
                >
                  Sign In with Username &amp; Password
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-5 py-3 text-sm font-semibold rounded-lg border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 transition-colors"
                >
                  Create Account
                </button>
              </div>
              <p className="text-xs text-slate-400">
                Created by Sujan Mehta &amp; Devkaran Sah · Live Demonstration Mode available below
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] lg:min-h-[380px] rounded-xl overflow-hidden border border-sky-400/20 bg-slate-900">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMG}
                  alt="Mega College smart campus architecture in Nepal at twilight"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 via-[#0C1D3A] to-slate-950 p-8">
                  <div className="text-center space-y-2">
                    <Building2 className="w-10 h-10 text-cyan-400 mx-auto" />
                    <p className="text-sm font-semibold text-white">Mega College, Nepal</p>
                    <p className="text-xs text-slate-400">The Living Intelligence Network</p>
                  </div>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#060D1A]/90 via-[#060D1A]/25 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-cyan-300 font-medium">The Living Intelligence Network</p>
                  <p className="text-sm font-semibold text-white">Unified Academic &amp; Campus Operations Backbone</p>
                </div>
                <span className="text-xs font-mono text-slate-300 tabular-nums">
                  {overview?.aiConfigured ? 'Gemini Doubt Assistant Connected' : 'Local Search Index Active'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Column Live Database KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Registered Students', value: overview?.counts.students ?? '—', sub: 'Profiled in SQLite DB' },
            { label: 'Faculty & Staff', value: overview ? overview.counts.teachers + overview.counts.staff : '—', sub: 'Teachers & gate staff' },
            { label: 'Knowledge Resources', value: overview?.counts.resources ?? '—', sub: 'Notes, labs & past papers' },
            { label: 'Doubts Answered', value: overview?.counts.answeredQuestions ?? '—', sub: 'Teacher-verified threads' },
          ].map((item) => (
            <div key={item.label} className="glass-panel rounded-xl p-5">
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-white">{item.value}</p>
              <p className="mt-1 text-xs text-cyan-300/90">{item.sub}</p>
            </div>
          ))}
        </section>

        {/* Live Demonstration Mode Quick Access */}
        <section className="glass-panel rounded-xl p-6 md:p-8 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-xl font-bold text-white">Live Demonstration Mode</h2>
              <p className="text-sm text-slate-300 mt-1">
                Sign directly into any of the four role-based dashboards with clearly labeled sample campus data.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">SQLite Persistent Demo Environment</span>
          </div>

          {demoError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">{demoError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                role: 'student' as UserRole,
                title: 'Student Portal',
                name: 'Aarav Shrestha · BSc.CSIT',
                desc: 'Submit multi-image doubts, test AI Doubt Assistant, browse notices, and scan campus QR codes.',
              },
              {
                role: 'teacher' as UserRole,
                title: 'Teacher Portal',
                name: 'Prof. Priya Adhikari · CSIT',
                desc: 'Filter pending doubts by subject, inspect uploaded images, verify AI drafts, and share notes.',
              },
              {
                role: 'staff' as UserRole,
                title: 'Staff Portal',
                name: 'Bikram Thapa · Gate Control',
                desc: 'Generate scannable gate QR codes, verify pending entry/exit logs, and assist students.',
              },
              {
                role: 'admin' as UserRole,
                title: 'Administrator Portal',
                name: 'Sujan Mehta · System Admin',
                desc: 'Inspect live DB analytics charts, manage accounts, audit logs, settings, and JSON backups.',
              },
            ].map((demo) => (
              <div key={demo.role} className="glass-panel-subtle rounded-xl p-5 flex flex-col justify-between space-y-4">
                <div>
                  <p className="text-xs font-medium text-cyan-300">{demo.name}</p>
                  <h3 className="text-base font-bold text-white mt-1">{demo.title}</h3>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">{demo.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={demoLoading !== null}
                  onClick={() => launchDemo(demo.role)}
                  className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-sky-500/15 hover:bg-sky-500 text-cyan-200 hover:text-slate-950 border border-sky-400/30 transition-colors"
                >
                  {demoLoading === demo.role ? 'Launching...' : `Enter ${demo.title}`}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Ecosystem & Digital Lab Split */}
        <section id="ecosystem" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
              {!labImgFailed ? (
                <img
                  src={LAB_IMG}
                  alt="Mega College digital library and academic collaboration lab"
                  referrerPolicy="no-referrer"
                  onError={() => setLabImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-900 p-8">
                  <BookOpen className="w-10 h-10 text-cyan-400" />
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-xl p-6 md:p-8 flex flex-col justify-between space-y-6">
            <div>
              <h2 className="text-xl font-bold text-white">01. Core Academic &amp; Campus Modules</h2>
              <p className="text-sm text-slate-300 mt-2">
                Every workflow is backed by parameterized SQLite tables, role-based permissions, and explicit audit trails.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  Academic Doubt Resolution
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Students upload up to 4 images per question, receive optional Gemini study drafts, and get verified answers from faculty.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <QrCode className="w-4 h-4 text-cyan-400 shrink-0" />
                  Verified QR Campus Workflow
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Duplicate-scan protection plus mandatory staff verification—unverified scans never count as proof of physical presence.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Users className="w-4 h-4 text-cyan-400 shrink-0" />
                  Centralized Notices &amp; Library
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Targeted exam, routine, holiday, and workshop notices alongside searchable lecture notes, slides, and past papers.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                  Security &amp; Audit Governance
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Scrypt password hashing, rate limiting, file magic-byte checks, audit logs, and one-click JSON database backups.
                </p>
              </div>
            </div>

            {overview && overview.recentNotices.length > 0 && (
              <div className="border-t border-slate-800 pt-4">
                <p className="text-xs font-semibold text-slate-300 mb-2">Recent Campus Bulletins (Demo Data)</p>
                <div className="space-y-2">
                  {overview.recentNotices.slice(0, 3).map((n) => (
                    <div key={n.id} className="flex items-center justify-between gap-4 text-xs">
                      <span className="text-slate-200 truncate">{n.title}</span>
                      <span className="text-slate-400 font-mono shrink-0">
                        {n.category} · {n.event_date || 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Smart Mega, Connected Mega — Technology in Education */}
        <section className="glass-panel rounded-xl p-6 md:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs font-medium text-cyan-300">Official Theme · Technology in Education</p>
              <h2 className="text-2xl font-bold text-white mt-1">SMART MEGA, CONNECTED MEGA</h2>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              Empowering digital classrooms at Mega College with hands-on coding practice, homework accountability,
              attendance tracking, and transparent grievance resolution.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="glass-panel-subtle rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Code2 className="w-4 h-4 text-cyan-400 shrink-0" />
                Student Programming Learning Lab
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Structured curriculum across JavaScript, Python, C &amp; DSA, and SQL with live in-browser JavaScript
                execution, saved progress, and guided Code Mentor hints.
              </p>
            </div>

            <div className="glass-panel-subtle rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ClipboardList className="w-4 h-4 text-cyan-400 shrink-0" />
                Homework &amp; Missing Record Ledger
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Teachers publish subject assignments, review submissions, and explicitly log completed vs &ldquo;Did Not Do
                Homework&rdquo; records alongside daily class attendance.
              </p>
            </div>

            <div className="glass-panel-subtle rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquareWarning className="w-4 h-4 text-cyan-400 shrink-0" />
                Complaint Registration &amp; Tracking
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Campus members file academic, IT, security, or infrastructure complaints—optionally anonymous—while staff and
                administrators publish audited resolution notes.
              </p>
            </div>
          </div>
        </section>

        {/* Advantages & Limitations with Mitigation Strategies (Req 13) */}
        <section id="analysis" className="space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-white">02. Operational Advantages, Challenges &amp; Mitigations</h2>
            <p className="text-sm text-slate-400 mt-1">
              Transparent engineering assessment for deploying MEGA ONE across Mega College, Nepal.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-base font-bold text-white">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                System Advantages
              </div>
              <div className="divide-y divide-slate-800/80">
                {[
                  ['Centralized Campus Communication', 'Replaces fragmented messaging groups with role-targeted, searchable college notices.'],
                  ['Better Student–Teacher Interaction', 'Structured academic Q&A with multi-image support preserves solved doubts for future batches.'],
                  ['Easier Access to Learning Resources', 'Subject-indexed notes, lab manuals, and past papers stay available 24/7.'],
                  ['Organized Administration', 'Real-time database analytics, user lifecycle control, and instant audit trails in one console.'],
                  ['Reduced Repetitive Manual Work', 'QR-assisted entry queues and AI draft assistance cut routine clerical overhead.'],
                  ['Expandable Technology Architecture', 'Modular Express REST API and versioned SQLite migrations simplify future cloud migration.'],
                ].map(([title, desc]) => (
                  <div key={title} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-100">{title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-base font-bold text-white">
                <ShieldAlert className="w-5 h-5 text-amber-400" />
                Challenges &amp; Mitigation Strategies
              </div>
              <div className="divide-y divide-slate-800/80">
                {[
                  ['Internet Dependency', 'Mitigation: Campus-local server deployment option, lightweight SPA payloads, and graceful offline notice caching.'],
                  ['Maintenance Costs', 'Mitigation: Open-source TypeScript/SQLite stack with automated JSON backups eliminates costly proprietary licenses.'],
                  ['Cybersecurity Risks', 'Mitigation: Scrypt password hashing, RBAC checks, rate limiting, binary upload validation, and full audit logging.'],
                  ['User Training', 'Mitigation: Intuitive role-scoped dashboards, Live Demonstration Mode, and built-in documentation guide.'],
                  ['AI Response Accuracy', 'Mitigation: AI answers are explicitly labeled as drafts, require teacher verification, and fall back honestly when unconfigured.'],
                ].map(([challenge, mitigation]) => (
                  <div key={challenge} className="py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-slate-100">{challenge}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{mitigation}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Future Development Roadmap (Req 14) */}
        <section id="roadmap" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold text-white">03. Future Development Architecture</h2>
              <p className="text-sm text-slate-400 mt-1">
                Phased expansion blueprint — clearly marked to distinguish implemented software from planned phases.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                phase: 'Phase 1: Connected Campus',
                status: 'Active Core Foundation',
                desc: 'Unified web dashboards, RBAC authentication, academic doubts, notices, knowledge library, and QR verification workflows.',
              },
              {
                phase: 'Phase 2: AI-Powered Learning',
                status: 'Planned Expansion (Not Implemented)',
                desc: 'Adaptive semester-wide exam readiness diagnostics, Nepali/English bilingual voice tutoring, and automated syllabus mapping.',
              },
              {
                phase: 'Phase 3: Smart IoT Infrastructure',
                status: 'Planned Expansion (Not Implemented)',
                desc: 'Automated RFID/NFC turnstile telemetry, smart classroom energy scheduling, and real-time lab occupancy sensors.',
              },
              {
                phase: 'Phase 4: Multi-Campus Network',
                status: 'Planned Expansion (Not Implemented)',
                desc: 'Federated PostgreSQL multi-tenant architecture linking partner colleges across Nepal with shared academic libraries.',
              },
            ].map((item) => (
              <div key={item.phase} className="glass-panel rounded-xl p-5 flex flex-col justify-between space-y-3">
                <div>
                  <p className="text-xs font-mono text-cyan-300">{item.status}</p>
                  <h3 className="text-base font-bold text-white mt-1.5">{item.phase}</h3>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 04. Contact Central Administration */}
        <section id="contact" className="space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-white">04. Contact Central Administration</h2>
            <p className="text-sm text-slate-400 mt-1">
              Reach Mega College Central Administration directly for admissions, ID verification, transcripts, or campus support.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 glass-panel rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-base font-bold text-white">
                  <Building2 className="w-5 h-5 text-cyan-400" />
                  Official Administration Office
                </div>
                <div className="space-y-3 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1">
                    <p className="text-slate-400 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-cyan-400" />
                      Official Email
                    </p>
                    <a
                      href={`mailto:${overview?.adminContact?.email || 'administration@megacollege.edu.np'}`}
                      className="font-mono text-cyan-200 hover:underline break-all block"
                    >
                      {overview?.adminContact?.email || 'administration@megacollege.edu.np'}
                    </a>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1">
                    <p className="text-slate-400 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-cyan-400" />
                      Office Phone &amp; Emergency Hotline
                    </p>
                    <p className="font-mono text-white">{overview?.adminContact?.phone || '+977-01-4490123'}</p>
                    <p className="font-mono text-[11px] text-amber-300">
                      Urgent: {overview?.adminContact?.emergencyPhone || '+977-9801002026'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1">
                    <p className="text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-cyan-400" />
                      Office Hours
                    </p>
                    <p className="text-slate-100 font-medium">
                      {overview?.adminContact?.officeHours || 'Sun - Fri, 06:30 AM - 04:00 PM'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1">
                    <p className="text-slate-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                      Campus Desk Location
                    </p>
                    <p className="text-slate-200">
                      {overview?.adminContact?.location ||
                        'Block A, Ground Floor — Central Administration Office, Mega College, Nepal'}
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 border-t border-slate-800 pt-3">
                Already have a Student ID or Teacher ID? Sign in to use two-way Administration Messaging inside your dashboard.
              </p>
            </div>

            <form onSubmit={handlePublicContactSubmit} className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-white">Send an Inquiry to Administration</h3>
                <span className="text-[11px] font-mono text-cyan-300">Direct to Admin Desk</span>
              </div>

              {contactError && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
                  {contactError}
                </div>
              )}
              {contactSuccess && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
                  {contactSuccess}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Your Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="e.g. Ramesh Adhikari"
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Phone (optional)</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+977-98XXXXXXXX"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Inquiry Category</label>
                  <select
                    value={contactCategory}
                    onChange={(e) => setContactCategory(e.target.value as AdminContactCategory)}
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  >
                    {PUBLIC_CONTACT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={150}
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  placeholder="e.g. Admission inquiry / Student ID verification"
                  className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Message</label>
                <textarea
                  required
                  minLength={10}
                  maxLength={2500}
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Write your message for Mega College Central Administration..."
                  className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={contactSending}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {contactSending ? 'Sending Inquiry...' : 'Send to Administration'}
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-8 mt-12">
        <div className="max-w-[1360px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>
            MEGA ONE — The Living Intelligence Network · Mega College, Nepal · Created by Sujan Mehta &amp; Devkaran Sah
          </p>
          <div className="flex items-center gap-6">
            <button type="button" onClick={onOpenDocs} className="hover:text-cyan-300 transition-colors">
              Architecture &amp; Setup Docs
            </button>
            <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-cyan-300 transition-colors">
              Portal Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
