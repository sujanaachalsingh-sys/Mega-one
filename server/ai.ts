import { GoogleGenAI, Type } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { db, UPLOADS_DIR } from './db.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 10 && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface DoubtAssistResult {
  aiAvailable: boolean;
  mode: 'gemini' | 'local-index';
  model: string | null;
  answer: string;
  suggestedCategory: string;
  relatedResourceTitles: string[];
  disclaimer: string;
}

export async function generateDoubtAssist(params: {
  subject: string;
  title: string;
  body: string;
  imageFilenames?: string[];
}): Promise<DoubtAssistResult> {
  const relatedResources = db
    .prepare(
      `SELECT title, subject, category, content_url_or_summary
       FROM learning_resources
       WHERE subject LIKE ? OR title LIKE ? OR description LIKE ?
       LIMIT 3`
    )
    .all(`%${params.subject}%`, `%${params.title.split(' ')[0] || params.subject}%`, `%${params.subject}%`) as Array<{
    title: string;
    subject: string;
    category: string;
    content_url_or_summary: string;
  }>;

  const relatedResourceTitles = relatedResources.map((r) => r.title);

  if (!isGeminiConfigured()) {
    const matchedAnswered = db
      .prepare(
        `SELECT q.title, a.body as answer_body
         FROM questions q
         JOIN answers a ON a.question_id = q.id
         WHERE q.subject LIKE ? OR q.title LIKE ?
         LIMIT 2`
      )
      .all(`%${params.subject}%`, `%${params.title.split(' ')[0] || ''}%`) as Array<{
      title: string;
      answer_body: string;
    }>;

    const lines: string[] = [
      'AI model is not configured on this server (GEMINI_API_KEY not set). Showing local campus Knowledge Library matches instead:',
    ];

    if (relatedResources.length > 0) {
      lines.push('\nRelevant Study Resources:');
      for (const r of relatedResources) {
        lines.push(`- ${r.title} (${r.category}): ${r.content_url_or_summary.slice(0, 220)}...`);
      }
    }
    if (matchedAnswered.length > 0) {
      lines.push('\nPreviously Verified Faculty Answers in Similar Topics:');
      for (const m of matchedAnswered) {
        lines.push(`- "${m.title}": ${m.answer_body.slice(0, 220)}...`);
      }
    }
    if (relatedResources.length === 0 && matchedAnswered.length === 0) {
      lines.push('\nNo matching local notes found for this topic yet. Submit your doubt so your subject teacher can review and answer it directly.');
    }

    return {
      aiAvailable: false,
      mode: 'local-index',
      model: null,
      answer: lines.join('\n'),
      suggestedCategory: `${params.subject} · General Concept`,
      relatedResourceTitles,
      disclaimer: 'Non-AI Fallback: Local Campus Knowledge Index (no AI model connected).',
    };
  }

  const ai = getGeminiClient();
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (params.imageFilenames && params.imageFilenames.length > 0) {
    for (const fname of params.imageFilenames.slice(0, 3)) {
      const safeName = path.basename(fname);
      const resolved = path.resolve(UPLOADS_DIR, safeName);
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        const ext = path.extname(safeName).toLowerCase();
        const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const data = fs.readFileSync(resolved).toString('base64');
        parts.push({ inlineData: { mimeType, data } });
      }
    }
  }

  const contextHint =
    relatedResources.length > 0
      ? `Campus resources available for this subject: ${relatedResources.map((r) => r.title).join(', ')}.`
      : '';

  parts.push({
    text: `Subject: ${params.subject}\nQuestion Title: ${params.title}\nStudent Question: ${params.body}\n${contextHint}\n\nProvide a clear, accurate academic explanation suitable for an undergraduate student at Mega College, Nepal, and categorize the sub-topic.`,
  });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: { parts },
    config: {
      systemInstruction:
        'You are the Academic Doubt Assistant for Mega College, Nepal. Explain concepts clearly with step-by-step reasoning, concise examples, and zero invented citations. Your output is a preliminary study draft pending teacher verification.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Step-by-step clear academic explanation for the student.',
          },
          suggestedCategory: {
            type: Type.STRING,
            description: 'Concise topic classification (3-5 words).',
          },
        },
        required: ['answer', 'suggestedCategory'],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as {
    answer?: string;
    suggestedCategory?: string;
  };

  return {
    aiAvailable: true,
    mode: 'gemini',
    model: GEMINI_MODEL,
    answer: parsed.answer || 'Unable to parse structured explanation.',
    suggestedCategory: parsed.suggestedCategory || `${params.subject} Concept`,
    relatedResourceTitles,
    disclaimer: 'AI-Generated Study Draft — Pending Teacher Verification.',
  };
}

export async function runSmartCampusSearch(query: string): Promise<{
  aiAvailable: boolean;
  mode: 'gemini' | 'local-index';
  model: string | null;
  summary: string;
  matchedNotices: Array<{ id: number; title: string; category: string; event_date: string }>;
  matchedResources: Array<{ id: number; title: string; subject: string; category: string }>;
}> {
  const term = `%${query.trim()}%`;
  const notices = db
    .prepare(
      `SELECT id, title, category, event_date, content
       FROM notices
       WHERE title LIKE ? OR content LIKE ? OR category LIKE ?
       ORDER BY is_pinned DESC, created_at DESC LIMIT 6`
    )
    .all(term, term, term) as Array<{ id: number; title: string; category: string; event_date: string; content: string }>;

  const resources = db
    .prepare(
      `SELECT id, title, subject, category, description
       FROM learning_resources
       WHERE title LIKE ? OR subject LIKE ? OR description LIKE ?
       ORDER BY views_count DESC LIMIT 6`
    )
    .all(term, term, term) as Array<{ id: number; title: string; subject: string; category: string; description: string }>;

  if (!isGeminiConfigured()) {
    return {
      aiAvailable: false,
      mode: 'local-index',
      model: null,
      summary: `Keyword search matched ${notices.length} notice(s) and ${resources.length} learning resource(s) for "${query}". (AI model not configured — using direct SQLite text matching.)`,
      matchedNotices: notices.map(({ id, title, category, event_date }) => ({ id, title, category, event_date })),
      matchedResources: resources.map(({ id, title, subject, category }) => ({ id, title, subject, category })),
    };
  }

  const allNotices = db
    .prepare('SELECT id, title, category, event_date, content FROM notices ORDER BY created_at DESC LIMIT 15')
    .all() as Array<{ id: number; title: string; category: string; event_date: string; content: string }>;

  const allResources = db
    .prepare('SELECT id, title, subject, category, description FROM learning_resources ORDER BY views_count DESC LIMIT 15')
    .all() as Array<{ id: number; title: string; subject: string; category: string; description: string }>;

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `User Search Query: "${query}"\n\nNotices:\n${JSON.stringify(allNotices)}\n\nResources:\n${JSON.stringify(allResources)}\n\nSelect the most relevant notice IDs and resource IDs and write a concise 2-sentence summary answering the user's campus query.`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          noticeIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
          resourceIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
        },
        required: ['summary', 'noticeIds', 'resourceIds'],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as {
    summary?: string;
    noticeIds?: number[];
    resourceIds?: number[];
  };

  const nSet = new Set(parsed.noticeIds || []);
  const rSet = new Set(parsed.resourceIds || []);

  const matchedNotices = allNotices
    .filter((n) => nSet.has(n.id))
    .map(({ id, title, category, event_date }) => ({ id, title, category, event_date }));
  const matchedResources = allResources
    .filter((r) => rSet.has(r.id))
    .map(({ id, title, subject, category }) => ({ id, title, subject, category }));

  return {
    aiAvailable: true,
    mode: 'gemini',
    model: GEMINI_MODEL,
    summary: parsed.summary || 'Search completed.',
    matchedNotices: matchedNotices.length > 0 ? matchedNotices : notices.map(({ id, title, category, event_date }) => ({ id, title, category, event_date })),
    matchedResources: matchedResources.length > 0 ? matchedResources : resources.map(({ id, title, subject, category }) => ({ id, title, subject, category })),
  };
}

export async function generateStudyRecommendations(params: {
  faculty: string;
  semester: string;
  recentSubjects: string[];
}): Promise<{
  aiAvailable: boolean;
  mode: 'gemini' | 'local-index';
  model: string | null;
  recommendations: Array<{ title: string; reason: string; subject: string }>;
}> {
  const resources = db
    .prepare(
      `SELECT title, subject, category, description
       FROM learning_resources
       ORDER BY views_count DESC LIMIT 8`
    )
    .all() as Array<{ title: string; subject: string; category: string; description: string }>;

  if (!isGeminiConfigured()) {
    const filtered = resources.slice(0, 3).map((r) => ({
      title: r.title,
      subject: r.subject,
      reason: `Popular ${r.category} resource in campus library matching ${params.faculty} curriculum.`,
    }));
    return {
      aiAvailable: false,
      mode: 'local-index',
      model: null,
      recommendations: filtered,
    };
  }

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Student Profile: Faculty=${params.faculty}, Semester=${params.semester}, Recent Doubt Subjects=${params.recentSubjects.join(', ') || 'General'}.\nAvailable Resources:\n${JSON.stringify(resources)}\n\nRecommend 3 targeted study steps/resources for this student.`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subject: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ['title', 'subject', 'reason'],
        },
      },
    },
  });

  const list = JSON.parse((response.text || '[]').trim()) as Array<{ title: string; subject: string; reason: string }>;
  return {
    aiAvailable: true,
    mode: 'gemini',
    model: GEMINI_MODEL,
    recommendations: list.slice(0, 4),
  };
}

export async function generateCodeMentorHint(params: {
  track: string;
  lessonTitle: string;
  code: string;
  solutionHint: string;
}): Promise<{
  aiAvailable: boolean;
  mode: 'gemini' | 'local-index';
  model: string | null;
  guidance: string;
}> {
  if (!isGeminiConfigured()) {
    return {
      aiAvailable: false,
      mode: 'local-index',
      model: null,
      guidance: `Local Study Hint (AI Model Not Configured):\n${params.solutionHint}`,
    };
  }

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: `Track: ${params.track}\nLesson: ${params.lessonTitle}\nStudent Code:\n\`\`\`\n${params.code.slice(0, 2500)}\n\`\`\`\n\nGive concise, encouraging debugging guidance and explain the key concept in 3-5 bullet points without simply dumping a giant essay.`,
    config: {
      systemInstruction:
        'You are the MEGA ONE Programming Lab Mentor for college students in Nepal. Provide practical, accurate code feedback and explain time/space complexity clearly.',
    },
  });

  return {
    aiAvailable: true,
    mode: 'gemini',
    model: GEMINI_MODEL,
    guidance: response.text || params.solutionHint,
  };
}

