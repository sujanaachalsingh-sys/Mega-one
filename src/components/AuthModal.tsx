import { useState, type FormEvent } from 'react';
import { AtSign, Check, Eye, EyeOff, KeyRound, Lock, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api.ts';
import type { User, UserRole } from '../types.ts';
import { evaluatePasswordStrength } from '../utils/passwordStrength.ts';
import { MegaOneLogo } from './MegaOneLogo.tsx';

interface AuthModalProps {
  initialMode?: 'login' | 'register' | 'reset';
  pendingQrCode?: string;
  onClose: () => void;
  onAuthenticated: (data: { user: User; profile: any }) => void;
}

export function AuthModal({
  initialMode = 'login',
  pendingQrCode = '',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [email, setEmail] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('student');
  const [faculty, setFaculty] = useState('BSc.CSIT');
  const [semester, setSemester] = useState('5th Semester');
  const [studentCode, setStudentCode] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [department, setDepartment] = useState('Computer Science');

  // Reset fields
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [demoCodeHint, setDemoCodeHint] = useState('');

  // 2FA challenge state
  const [twoFaChallengeToken, setTwoFaChallengeToken] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  function switchMode(nextMode: 'login' | 'register' | 'reset') {
    setMode(nextMode);
    setTwoFaChallengeToken('');
    setError('');
    setSuccessMsg('');
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanUser = username.trim();
      const data = await apiFetch<{
        token?: string;
        user?: User;
        profile?: any;
        requires2fa?: boolean;
        challengeToken?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: cleanUser, identifier: cleanUser, password }),
      });
      if (data.requires2fa && data.challengeToken) {
        setTwoFaChallengeToken(data.challengeToken);
        setTwoFaCode('');
        setSuccessMsg('Enter the 6-digit code from your authenticator app or a recovery code.');
        return;
      }
      if (data.token && data.user) {
        setAuthToken(data.token);
        onAuthenticated({ user: data.user, profile: data.profile });
      }
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify2fa(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User; profile: any }>('/api/auth/verify-2fa', {
        method: 'POST',
        body: JSON.stringify({ challengeToken: twoFaChallengeToken, code: twoFaCode.trim() }),
      });
      setAuthToken(data.token);
      onAuthenticated({ user: data.user, profile: data.profile });
    } catch (err: any) {
      setError(err.message || 'Two-factor verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User; profile: any }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          username: regUsername.trim(),
          email,
          password,
          role: regRole,
          faculty,
          semester,
          studentCode,
          teacherCode,
          staffCode,
          department,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated({ user: data.user, profile: data.profile });
    } catch (err: any) {
      setError(err.message || 'Account creation failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; demoPreviewCode?: string }>('/api/auth/request-reset', {
        method: 'POST',
        body: JSON.stringify({ identifier: resetIdentifier.trim() }),
      });
      setSuccessMsg(res.message);
      if (res.demoPreviewCode) {
        setDemoCodeHint(res.demoPreviewCode);
        setResetCode(res.demoPreviewCode);
      }
      setResetStep('confirm');
    } catch (err: any) {
      setError(err.message || 'Unable to request reset.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/confirm-reset', {
        method: 'POST',
        body: JSON.stringify({ identifier: resetIdentifier.trim(), resetCode, newPassword }),
      });
      setSuccessMsg(res.message);
      setMode('login');
      setResetStep('request');
      setPassword('');
    } catch (err: any) {
      setError(err.message || 'Reset confirmation failed.');
    } finally {
      setLoading(false);
    }
  }

  const regPasswordStrength = evaluatePasswordStrength(password);
  const resetPasswordStrength = evaluatePasswordStrength(newPassword);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="glass-panel w-full max-w-xl rounded-xl p-6 md:p-8 shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <MegaOneLogo size={30} showWordmark={false} />
            <div>
              <h2 id="auth-modal-title" className="text-lg font-bold text-white">
                {mode === 'login'
                  ? 'Sign In to MEGA ONE'
                  : mode === 'register'
                    ? 'Create Campus Account'
                    : 'Reset Account Password'}
              </h2>
              <p className="text-xs text-slate-400">
                Mega College, Nepal · Username &amp; Password Access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/70 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 flex items-center gap-1 p-1 bg-slate-900/80 border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'register' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => switchMode('reset')}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'reset' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Reset Password
          </button>
        </div>

        {pendingQrCode && (
          <div className="mt-4 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-4 py-3 text-xs text-cyan-200">
            <span className="font-semibold">Campus Gate QR Detected:</span>{' '}
            <span className="font-mono">{pendingQrCode}</span> — Sign in with your username and password to record your campus entry or exit.
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200" role="alert">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            {successMsg}
          </div>
        )}

        {mode === 'login' && (
          <div className="mt-5">
            {twoFaChallengeToken ? (
              <form onSubmit={handleVerify2fa} className="space-y-4">
                <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/25 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <ShieldCheck className="w-4 h-4 text-cyan-400" />
                    Two-Factor Authentication Required
                  </div>
                  <p className="text-xs text-slate-300">
                    Enter the 6-digit code from your Authenticator app, or one of your saved recovery codes (e.g. ABCD-1234).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    6-Digit Authenticator or Recovery Code
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value)}
                    placeholder="123456 or ABCD-1234"
                    className="w-full px-3.5 py-2.5 text-base font-mono tracking-widest bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFaChallengeToken('');
                      setTwoFaCode('');
                      setError('');
                      setSuccessMsg('');
                    }}
                    className="px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-700 text-slate-300 hover:text-white"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {loading ? 'Verifying Code...' : 'Verify & Sign In'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-username" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Username
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter your username (e.g. aarav.shrestha)"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11px] text-cyan-300 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>

                <p className="text-center text-xs text-slate-400 pt-1">
                  New to MEGA ONE?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="text-cyan-300 font-semibold hover:underline"
                  >
                    Create an account with username &amp; password
                  </button>
                </p>
              </form>
            )}
          </div>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Nabin Karki"
                  className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Account Role</label>
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="staff">Staff</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">Username</label>
                  <span className="text-[11px] text-slate-400">3–32 chars (a-z, 0-9, . _ -)</span>
                </div>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    pattern="[a-zA-Z0-9._-]{3,32}"
                    autoComplete="username"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="e.g. nabin.karki"
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:font-sans focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nabin@megacollege.edu.np"
                  className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-300">Strong Password</label>
                {password && (
                  <span
                    className={`text-[11px] font-semibold ${
                      regPasswordStrength.valid ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {regPasswordStrength.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol"
                  className="w-full pl-9 pr-10 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {password && (
              <div className="grid grid-cols-5 gap-1.5 text-[11px]">
                {[
                  { label: '8+ chars', ok: regPasswordStrength.checks.length },
                  { label: 'A-Z', ok: regPasswordStrength.checks.upper },
                  { label: 'a-z', ok: regPasswordStrength.checks.lower },
                  { label: '0-9', ok: regPasswordStrength.checks.number },
                  { label: 'Symbol', ok: regPasswordStrength.checks.special },
                ].map((rule) => (
                  <div
                    key={rule.label}
                    className={`flex items-center justify-center gap-1 py-1 rounded border ${
                      rule.ok
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                        : 'border-slate-800 bg-slate-900/50 text-slate-500'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    {rule.label}
                  </div>
                ))}
              </div>
            )}

            {regRole === 'student' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Faculty</label>
                  <select
                    value={faculty}
                    onChange={(e) => setFaculty(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="BSc.CSIT">BSc.CSIT</option>
                    <option value="BCA">BCA</option>
                    <option value="BBA">BBA</option>
                    <option value="BBM">BBM</option>
                    <option value="BBS">BBS</option>
                    <option value="+2 Science">+2 Science</option>
                    <option value="+2 Management">+2 Management</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Semester</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  >
                    {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'].map((s) => (
                      <option key={s} value={`${s} Semester`}>
                        {s} Semester
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Student ID (optional)</label>
                  <input
                    type="text"
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder="Auto-assigned"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:font-sans focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            ) : regRole === 'teacher' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Teacher ID (optional)</label>
                  <input
                    type="text"
                    value={teacherCode}
                    onChange={(e) => setTeacherCode(e.target.value)}
                    placeholder="Auto-assigned"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:font-sans focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Campus Operations"
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Staff ID (optional)</label>
                  <input
                    type="text"
                    value={staffCode}
                    onChange={(e) => setStaffCode(e.target.value)}
                    placeholder="Auto-assigned"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:font-sans focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            )}

            <p className="text-xs text-slate-400">
              Your account includes full access to your role&apos;s campus features. Administrator accounts are provisioned strictly by existing administrators.
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <div className="mt-5 space-y-4">
            {resetStep === 'request' ? (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <p className="text-sm text-slate-300">
                  Enter your username or registered email address to generate a 15-minute 6-digit password reset verification code.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Username or Email</label>
                  <input
                    type="text"
                    required
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="e.g. aarav.shrestha or email"
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  {loading ? 'Generating Code...' : 'Send Reset Code'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                {demoCodeHint && (
                  <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200">
                    Demo Account Verification Code: <span className="font-mono font-semibold">{demoCodeHint}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">6-Digit Reset Code</label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="6-digit code"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-300">New Strong Password</label>
                    {newPassword && (
                      <span
                        className={`text-[11px] font-semibold ${
                          resetPasswordStrength.valid ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {resetPasswordStrength.label}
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
                    className="w-full px-3 py-2.5 text-sm bg-slate-900/80 border border-slate-700/80 rounded-lg text-white focus:outline-none focus:border-cyan-400"
                  />
                  {newPassword && (
                    <div className="grid grid-cols-5 gap-1.5 text-[11px] mt-2">
                      {[
                        { label: '8+ chars', ok: resetPasswordStrength.checks.length },
                        { label: 'A-Z', ok: resetPasswordStrength.checks.upper },
                        { label: 'a-z', ok: resetPasswordStrength.checks.lower },
                        { label: '0-9', ok: resetPasswordStrength.checks.number },
                        { label: 'Symbol', ok: resetPasswordStrength.checks.special },
                      ].map((rule) => (
                        <div
                          key={rule.label}
                          className={`flex items-center justify-center gap-1 py-1 rounded border ${
                            rule.ok
                              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                              : 'border-slate-800 bg-slate-900/50 text-slate-500'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {rule.label}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setResetStep('request')}
                    className="px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-700 text-slate-300 hover:text-white"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 text-sm font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Updating Password...' : 'Confirm Password Reset'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
