# MEGA ONE — The Living Intelligence Network

**Theme:** SMART MEGA, CONNECTED MEGA  
**Tagline:** One College. One Network. Infinite Possibilities.  
**Institution:** Mega College, Nepal  
**Project Creators:** Sujan Mehta & Devkaran Sah

---

## Architecture Overview

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Express (`server.ts`) with Vite middleware in development and static serving in production on port `3000`
- **Database:** SQLite via `better-sqlite3` (`data/mega_one.db`) with versioned migrations (`001_initial_schema`) across 14 relational tables (`users`, `student_profiles`, `teacher_profiles`, `staff_profiles`, `questions`, `answers`, `notices`, `learning_resources`, `qr_tokens`, `qr_records`, `notifications`, `audit_logs`, `system_settings`, `password_reset_tokens`)
- **AI Intelligence Layer:** Server-side `@google/genai` (`gemini-4-hydrogen`) in `server/ai.ts` with explicit non-AI local index fallback when `GEMINI_API_KEY` is unconfigured

## Security Safeguards

- Per-user salted `crypto.scryptSync` password hashing and `crypto.timingSafeEqual` verification
- HMAC-SHA256 signed session tokens held strictly in JS memory (`Authorization: Bearer`), revocable on logout
- Role-based authorization middleware (`student`, `teacher`, `staff`, `admin`)
- Parameterized SQLite queries, sliding-window rate limiting, MIME + binary magic-byte image upload validation, and immutable audit logging

## Setup & Deployment

```bash
# 1. Install dependencies
npm install

# 2. Configure optional secrets in environment / AI Studio Secrets panel
# GEMINI_API_KEY=<optional Gemini API key>
# SESSION_SECRET=<optional 64-char hex signing secret>

# 3. Start development server (port 3000)
npm run dev

# 4. Build and run production server
npm run build
npm run start
```
