import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  ClipboardList,
  Code2,
  FileCheck2,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquarePlus,
  MessageSquareWarning,
  QrCode,
  Settings,
  Shield,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './api.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { AdminDashboard, type AdminTab } from './components/dashboards/AdminDashboard.tsx';
import { StaffDashboard, type StaffTab } from './components/dashboards/StaffDashboard.tsx';
import { StudentDashboard, type StudentTab } from './components/dashboards/StudentDashboard.tsx';
import { TeacherDashboard, type TeacherTab } from './components/dashboards/TeacherDashboard.tsx';
import { DocsModal } from './components/DocsModal.tsx';
import { MegaOneLogo } from './components/MegaOneLogo.tsx';
import { PortalLanding } from './components/PortalLanding.tsx';
import type { NotificationItem, User, UserRole } from './types.ts';

interface NavItem {
  id: string;
  label: string;
  icon: any;
}

const ROLE_NAVS: Record<User['role'], NavItem[]> = {
  student: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'ask', label: 'Ask Doubts', icon: MessageSquarePlus },
    { id: 'questions', label: 'Student Doubts', icon: HelpCircle },
    { id: 'homework', label: 'Homework & Not-Done', icon: ClipboardList },
    { id: 'programming', label: 'Programming Lab', icon: Code2 },
    { id: 'attendance', label: 'Class Attendance', icon: CalendarCheck2 },
    { id: 'applications', label: 'Leave Applications', icon: FileCheck2 },
    { id: 'notices', label: 'College Notices', icon: FileText },
    { id: 'library', label: 'Knowledge Library', icon: BookOpen },
    { id: 'records', label: 'Campus QR & Gate', icon: QrCode },
    { id: 'complaints', label: 'Register Complaint', icon: MessageSquareWarning },
    { id: 'contact', label: 'Contact Admin', icon: Mail },
    { id: 'profile', label: 'My Profile', icon: UserIcon },
  ],
  teacher: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'questions', label: 'Student Questions', icon: HelpCircle },
    { id: 'homework', label: 'Homework & Not-Done', icon: ClipboardList },
    { id: 'programming', label: 'Programming Lab', icon: Code2 },
    { id: 'attendance', label: 'Class Attendance', icon: CalendarCheck2 },
    { id: 'applications', label: 'Leave Applications', icon: FileCheck2 },
    { id: 'library', label: 'Knowledge Library', icon: BookOpen },
    { id: 'notices', label: 'College Notices', icon: FileText },
    { id: 'students', label: 'Student Directory', icon: Users },
    { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning },
    { id: 'contact', label: 'Contact Admin', icon: Mail },
    { id: 'profile', label: 'Teacher Profile', icon: UserIcon },
  ],
  staff: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'qr-generator', label: 'Gate QR Generator', icon: QrCode },
    { id: 'verification', label: 'Verification Queue', icon: ClipboardCheck },
    { id: 'attendance', label: 'Class Attendance', icon: CalendarCheck2 },
    { id: 'complaints', label: 'Complaints Desk', icon: MessageSquareWarning },
    { id: 'assistance', label: 'Student Assistance', icon: Users },
    { id: 'notices', label: 'Operational Notices', icon: FileText },
    { id: 'contact', label: 'Contact Admin', icon: Mail },
    { id: 'profile', label: 'Staff Profile', icon: UserIcon },
  ],
  admin: [
    { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
    { id: 'analytics', label: 'Smart Analytics', icon: BarChart3 },
    { id: 'users', label: 'User & ID Control', icon: Users },
    { id: 'contact', label: 'Admin Contact Desk', icon: Mail },
    { id: 'questions', label: 'Student Doubts', icon: HelpCircle },
    { id: 'complaints', label: 'Complaints Desk', icon: MessageSquareWarning },
    { id: 'homework', label: 'Homework & Not-Done', icon: ClipboardList },
    { id: 'programming', label: 'Programming Lab', icon: Code2 },
    { id: 'attendance', label: 'Class Attendance', icon: CalendarCheck2 },
    { id: 'applications', label: 'Leave Applications', icon: FileCheck2 },
    { id: 'notices', label: 'Manage Notices', icon: FileText },
    { id: 'resources', label: 'Academic Library', icon: BookOpen },
    { id: 'qr', label: 'Campus QR Control', icon: QrCode },
    { id: 'audit', label: 'Audit Logs', icon: Shield },
    { id: 'settings', label: 'Settings & Backup', icon: Settings },
    { id: 'profile', label: 'Admin Profile', icon: UserIcon },
  ],
};

export default function App() {
  const [pendingQrCode, setPendingQrCode] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('qr')?.trim() || '';
    } catch {
      return '';
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('overview');

  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'reset' | null>(() => {
    try {
      const hasQr = Boolean(new URLSearchParams(window.location.search).get('qr')?.trim());
      return hasQr ? 'login' : null;
    } catch {
      return null;
    }
  });
  const [docsOpen, setDocsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [qrAutoScanBanner, setQrAutoScanBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [qrScanCount, setQrScanCount] = useState(0);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  async function refreshNotifications() {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (user) {
      refreshNotifications();
    }
  }, [user, activeTab]);

  useEffect(() => {
    if (!user || !pendingQrCode) return;
    let cancelled = false;
    const codeToScan = pendingQrCode;
    setPendingQrCode('');
    try {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // ignore history errors
    }

    (async () => {
      try {
        const res = await apiFetch<{ message: string; gateName: string; eventType: string }>('/api/qr/scan', {
          method: 'POST',
          body: JSON.stringify({ rawInput: codeToScan }),
        });
        if (cancelled) return;
        setQrAutoScanBanner({
          type: 'success',
          text: res.message || `Recorded ${res.eventType.toUpperCase()} at ${res.gateName}.`,
        });
        setQrScanCount((c) => c + 1);
        if (user.role === 'student') {
          setActiveTab('records');
        }
        refreshNotifications();
      } catch (err: any) {
        if (cancelled) return;
        setQrAutoScanBanner({
          type: 'error',
          text: err?.message || 'Unable to record QR campus scan.',
        });
        if (user.role === 'student') {
          setActiveTab('records');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, pendingQrCode]);

  function handleAuthenticated(data: { user: User; profile: any }) {
    setUser(data.user);
    setProfile(data.profile);
    if (pendingQrCode) {
      setActiveTab(data.user.role === 'student' ? 'records' : 'overview');
    } else if (data.user.role === 'teacher') {
      setActiveTab('questions');
    } else {
      setActiveTab('overview');
    }
    setAuthModalMode(null);
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local memory regardless
    }
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setNotifications([]);
    setNotifOpen(false);
  }

  async function handleMarkAllRead() {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch {
      // ignore
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  if (!user) {
    return (
      <>
        <PortalLanding
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onOpenDocs={() => setDocsOpen(true)}
          onAuthenticated={handleAuthenticated}
        />
        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            pendingQrCode={pendingQrCode}
            onClose={() => setAuthModalMode(null)}
            onAuthenticated={handleAuthenticated}
          />
        )}
        {docsOpen && <DocsModal onClose={() => setDocsOpen(false)} />}
      </>
    );
  }

  const navItems = ROLE_NAVS[user.role];
  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Overview';
  const institutionalIdLabel =
    user.role === 'student' && profile?.student_code
      ? `Student ID: ${profile.student_code}`
      : user.role === 'teacher' && profile?.employee_code
        ? `Teacher ID: ${profile.employee_code}`
        : user.role === 'staff' && profile?.staff_code
          ? `Staff ID: ${profile.staff_code}`
          : '';

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex network-grid-bg">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#071022]/90 backdrop-blur-md shrink-0">
        <div className="p-5 border-b border-slate-800/80">
          <MegaOneLogo size={30} />
          <p className="text-[11px] text-slate-400 mt-1.5">Mega College, Nepal</p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Dashboard Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-sky-500/20 text-cyan-200 border border-sky-400/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-xs font-bold text-cyan-200 shrink-0">
              {user.avatar_initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.full_name}</p>
              {user.username && (
                <p className="text-[11px] font-mono text-slate-400 truncate">@{user.username}</p>
              )}
              <p className="text-[11px] text-slate-400 capitalize truncate">
                {user.role} {user.is_demo ? '· Demo Mode' : ''}
              </p>
              {institutionalIdLabel && (
                <p className="text-[11px] font-mono text-cyan-300 truncate">{institutionalIdLabel}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg border border-slate-700 hover:border-red-400/40 text-slate-300 hover:text-red-300 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full bg-[#071022] border-r border-slate-800 flex flex-col z-10">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <MegaOneLogo size={28} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg ${
                      isActive ? 'bg-sky-500/20 text-cyan-200 border border-sky-400/30' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-2.5">
              {institutionalIdLabel && (
                <p className="text-[11px] font-mono text-cyan-300 truncate">{institutionalIdLabel}</p>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg border border-slate-700 text-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060D1A]/85 backdrop-blur-md px-4 md:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-400 truncate">
              <span className="text-slate-500">MEGA ONE</span>
              <span className="mx-1.5">/</span>
              <span className="capitalize text-cyan-300">{user.role}</span>
              <span className="mx-1.5">/</span>
              <span className="text-white font-medium">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            {user.is_demo ? (
              <span className="hidden sm:inline text-xs font-mono text-amber-300">Demo Account</span>
            ) : null}

            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              aria-label="Toggle notifications"
              className="relative p-2 rounded-lg border border-slate-800 hover:border-cyan-400/40 text-slate-300 hover:text-white transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded bg-cyan-400 text-[10px] font-mono font-bold text-slate-950 flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDocsOpen(true)}
              className="hidden sm:inline-block px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white whitespace-nowrap"
            >
              Docs
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] glass-panel rounded-xl p-4 shadow-2xl z-40 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-bold text-white">Notifications</span>
                  <button type="button" onClick={handleMarkAllRead} className="text-[11px] text-cyan-300 hover:underline">
                    Mark all read
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/70">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-xs text-slate-400 text-center">No notifications yet.</p>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="py-2.5 space-y-0.5">
                        <p className={`text-xs font-semibold ${n.is_read ? 'text-slate-400' : 'text-white'}`}>{n.title}</p>
                        <p className="text-[11px] text-slate-400">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 md:p-8 lg:pb-8 max-w-[1320px] w-full mx-auto space-y-6">
          {qrAutoScanBanner && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
                qrAutoScanBanner.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                  : 'border-red-500/40 bg-red-950/40 text-red-200'
              }`}
            >
              <span>{qrAutoScanBanner.text}</span>
              <button
                type="button"
                onClick={() => setQrAutoScanBanner(null)}
                aria-label="Dismiss QR status message"
                className="p-1 text-slate-300 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {user.role === 'student' && (
            <StudentDashboard
              user={user}
              profile={profile}
              activeTab={activeTab as StudentTab}
              qrRefreshKey={qrScanCount}
              onTabChange={(t) => setActiveTab(t)}
              onProfileUpdated={(u, p) => {
                setUser(u);
                setProfile(p);
              }}
            />
          )}
          {user.role === 'teacher' && (
            <TeacherDashboard
              user={user}
              profile={profile}
              activeTab={activeTab as TeacherTab}
              onTabChange={(t) => setActiveTab(t)}
              onProfileUpdated={(u, p) => {
                setUser(u);
                setProfile(p);
              }}
            />
          )}
          {user.role === 'staff' && (
            <StaffDashboard
              user={user}
              profile={profile}
              activeTab={activeTab as StaffTab}
              onTabChange={(t) => setActiveTab(t)}
              onProfileUpdated={(u, p) => {
                setUser(u);
                setProfile(p);
              }}
            />
          )}
          {user.role === 'admin' && (
            <AdminDashboard
              user={user}
              profile={profile}
              activeTab={activeTab as AdminTab}
              onTabChange={(t) => setActiveTab(t)}
              onProfileUpdated={(u, p) => {
                setUser(u);
                setProfile(p);
              }}
              onOpenDocs={() => setDocsOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Navigation */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#071022]/95 backdrop-blur-md px-2 py-1.5 grid grid-cols-5 gap-1"
      >
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[10px] font-medium ${
                isActive ? 'text-cyan-300 bg-sky-500/15' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[10px] font-medium text-slate-400 hover:text-white"
        >
          <Menu className="w-4 h-4 shrink-0" />
          <span>More</span>
        </button>
      </nav>

      {docsOpen && <DocsModal onClose={() => setDocsOpen(false)} />}
    </div>
  );
}
