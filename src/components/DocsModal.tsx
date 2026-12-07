import { X } from 'lucide-react';

interface DocsModalProps {
  onClose: () => void;
}

export function DocsModal({ onClose }: DocsModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docs-modal-title"
    >
      <div className="glass-panel w-full max-w-4xl rounded-xl p-6 md:p-8 shadow-2xl my-auto max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h2 id="docs-modal-title" className="text-xl font-bold text-white">
              MEGA ONE Architecture, Setup & Deployment Guide
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Mega College, Nepal · Created by Sujan Mehta &amp; Devkaran Sah
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close documentation"
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6 text-sm text-slate-300 leading-relaxed">
          <section>
            <h3 className="text-base font-semibold text-cyan-300 mb-2">01. System Stack &amp; Directory Structure</h3>
            <p>
              MEGA ONE runs a full-stack TypeScript architecture combining a React 19 + Tailwind CSS v4 frontend with an
              Express REST backend (<code className="text-cyan-200">server.ts</code>) and a persistent relational SQLite
              database (<code className="text-cyan-200">data/mega_one.db</code> via <code className="text-cyan-200">better-sqlite3</code>).
            </p>
            <pre className="mt-3 p-4 rounded-lg bg-slate-950/80 border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto">
{`server.ts               # Express API, rate limiting, Vite dev/prod server (port 3000)
server/db.ts            # SQLite schema, versioned migrations, scrypt hashing & demo seed
server/auth.ts          # HMAC-SHA256 session tokens, RBAC middleware & audit logger
server/ai.ts            # Server-side @google/genai (gemini-4-hydrogen) + local fallback
src/components/         # Role dashboards (Student, Teacher, Staff, Admin) & shared modules`}
            </pre>
          </section>

          <section>
            <h3 className="text-base font-semibold text-cyan-300 mb-2">02. Relational Database Tables (20 Core Tables + Cloud Sync)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-slate-300">
              {[
                'users (id, email, password_hash, role, is_active)',
                'student_profiles (user_id, student_code, faculty, semester)',
                'teacher_profiles (user_id, employee_code, department, subjects)',
                'staff_profiles (user_id, staff_code, department, gate_assignment)',
                'questions (id, student_id, subject, images_json, status, ai_draft)',
                'answers (id, question_id, teacher_id, body, is_ai_verified)',
                'notices / campus_notices (title, category, priority, target_role)',
                'learning_resources (id, title, subject, category, views_count)',
                'qr_tokens (id, code, gate_name, event_type, expires_at)',
                'qr_records / attendance_records (user, subject_or_gate, status)',
                'class_attendance (student_id, subject, attendance_date, status)',
                'complaints (user_id, category, priority, is_anonymous, status)',
                'homework_assignments / assignments (subject, title, due_date)',
                'homework_submissions / assignment_submissions (status, grade)',
                'programming_lessons (track, title, difficulty, expected_output)',
                'programming_progress (user_id, lesson_id, status, last_code)',
                'notifications (id, user_id, title, message, is_read)',
                'audit_logs (id, actor_email, actor_role, action, target_type)',
                'system_settings (key, value, updated_by)',
                'password_reset_tokens (id, user_id, reset_code, expires_at)',
              ].map((t) => (
                <div key={t} className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  {t}
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-base font-semibold text-cyan-300 mb-2">03. Security &amp; Privacy Controls</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
              <li>Passwords hashed with per-user 16-byte salt via <code className="text-cyan-200">crypto.scryptSync</code> and verified with <code className="text-cyan-200">crypto.timingSafeEqual</code>.</li>
              <li>Session tokens signed with HMAC-SHA256, stored strictly in JS memory (never <code className="text-cyan-200">localStorage</code>), and revocable on logout.</li>
              <li>Every SQL query uses parameterized prepared statements; uploaded images are validated by MIME header + binary magic bytes and served via path-confined routes.</li>
              <li>Sliding-window rate limiting protects authentication, AI routes, and mutations; all critical actions write immutable rows to <code className="text-cyan-200">audit_logs</code>.</li>
            </ul>
          </section>

          <section>
            <h3 className="text-base font-semibold text-cyan-300 mb-2">04. Local Setup &amp; Production Deployment</h3>
            <pre className="p-4 rounded-lg bg-slate-950/80 border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto">
{`# 1. Install dependencies
npm install

# 2. Optional environment variables (configure via AI Studio Secrets or .env)
GEMINI_API_KEY=<your-gemini-api-key>   # Optional; non-AI local search works without it
SESSION_SECRET=<random-64-char-hex>    # Optional; secure runtime key auto-generated if unset

# 3. Development server (Express + Vite on port 3000)
npm run dev

# 4. Production build & start
npm run build
npm run start`}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
