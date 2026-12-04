// Server-backed Google Gemini AI client with automatic Built-in Smart Study Engine fallback.
// Students never enter API keys manually and never see "API key missing" errors.

import {
  localCustomPromptAnalysis,
  localNotebookLMResearch,
  localMasterLesson,
  localSmartStudyReply,
  localStudyAssistantReply,
} from './local-ai.js';
import { parseStudyPlanLocally } from './parsers.js';

export const AI_STUDY_MODES = [
  { id: 'smart_search', label: 'Smart Search', short: 'Search syllabus & concepts' },
  { id: 'exam_prep', label: 'Exam Preparation', short: 'Full exam blueprint, Qs & last-minute plan' },
  { id: 'important_questions', label: 'Important Questions', short: 'Board high-yield Q&A' },
  { id: 'important_keywords', label: 'Important Keywords', short: 'Terms & definitions to highlight' },
  { id: 'short_notes', label: 'Short Notes', short: 'Crisp bullet-point notes' },
  { id: 'long_answers', label: 'Long Answers', short: 'Structured board-pattern essays' },
  { id: 'mcq_practice', label: 'MCQ Practice', short: 'MCQs with answer key & reason' },
  { id: 'quick_revision', label: 'Quick Revision', short: 'Fast recap cheat-sheet' },
  { id: 'chapter_explanation', label: 'Chapter Explanation', short: 'Step-by-step easy teaching' },
  { id: 'doubt_solving', label: 'Doubt Solving', short: 'Clear doubts & tricky steps' },
  { id: 'pyq', label: 'Previous Year Questions', short: 'Board PYQ patterns & analysis' },
];

const MODE_SYSTEM_DIRECTIVES = {
  smart_search: 'Answer the search query directly, clearly, and thoroughly in structured headings & bullet points tailored to the student syllabus.',
  exam_prep: `Generate a complete EXAM PREPARATION package strictly aligned with the student's registered syllabus:
1. **Syllabus & High-Weightage Topics Analysis** (identify priority topics from their syllabus)
2. **Important Keywords & Definitions** (bold each term)
3. **Bullet-Point Short Notes**
4. **Expected Board Questions** organized by marks applicable to their board (e.g., **2-Mark**, **3-Mark**, **4-Mark**, and **6-Mark** answers with key points)
5. **Important Practice MCQs** (4-5 MCQs with Answer Key & brief explanation)
6. **Quick Revision Sheet & Last-Minute Revision Plan** (time-blocked exam eve strategy).`,
  important_questions: 'Generate board-oriented **Important Questions** categorized by marks (1/2/3/4/6 marks as applicable to the board pattern) with crisp model answer points from NCERT / Board textbook.',
  important_keywords: 'List **Important Exam Keywords**, technical terminology, dates/articles/formulas (if applicable), and crisp **one-line textbook definitions** that students must underline in board exams.',
  short_notes: 'Create high-yield **Bullet-Point Short Notes** structured cleanly for rapid revision and recall.',
  long_answers: 'Write exam-ready **Long Answers** using proper board headings: Introduction, 4-6 Numbered Sub-headings with bold keywords, textbook examples / diagram-or-map tip, and Conclusion.',
  mcq_practice: 'Create 8 exam-level **MCQs** strictly from the student syllabus. Provide options A/B/C/D, then a clean **Answer Key & Explanations** section at the bottom.',
  quick_revision: 'Create an ultra-fast **Quick Revision Sheet**: key takeaways, comparison tables/lists, memory hooks, and common board exam traps to avoid.',
  chapter_explanation: 'Teach the chapter/topic step by step from basics in clear easy language aligned with the NCERT / Board textbook, including concrete examples and a quick recap.',
  doubt_solving: 'Diagnose the student doubt cleanly, explain the exact underlying textbook concept step-by-step, clear common misconceptions, and finish with a 2-line takeaway.',
  pyq: 'Analyze board exam question trends and provide high-probability **Previous Year Style Questions** with model answer outlines. Clearly distinguish confirmed syllabus exercises vs practice pattern predictions — never fabricate fake official exam statistics or guaranteed leaks.',
};

async function callServerAI(body, model = 'gemini-2.5-flash') {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, body }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `AI service returned HTTP ${res.status}`);
    err.status = res.status;
    err.unavailable = res.status === 503 || data?.configured === false;
    throw err;
  }
  return data;
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('\n').trim();
}

function extractJsonBlock(text) {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i) || text.match(/```\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const arrStart = raw.indexOf('[');
  let slice = raw;
  if (start !== -1 && (arrStart === -1 || start < arrStart)) {
    slice = raw.slice(start, raw.lastIndexOf('}') + 1);
  } else if (arrStart !== -1) {
    slice = raw.slice(arrStart, raw.lastIndexOf(']') + 1);
  }
  return JSON.parse(slice);
}

export async function parseStudyPlanWithAI(state, { fileBase64, mimeType, extractedText, subjects }) {
  const subjectNames = subjects.map((s) => s.name).join(', ');
  const prompt = `You are parsing a student's RBSE study plan.
Student's subjects: ${subjectNames}.

Read the provided ${fileBase64 ? 'document/image (handwritten or printed)' : 'study plan text'} carefully.
Extract EVERY day and EVERY study target into strict JSON:
{
  "planTitle": "string",
  "targets": [
    {
      "dayNumber": number (1 to 30),
      "subjectName": "string (match closest from: ${subjectNames})",
      "chapterRef": "string",
      "title": "string",
      "notes": "string"
    }
  ]
}
Return ONLY valid JSON.`;

  const parts = [{ text: prompt }];
  if (fileBase64 && mimeType) parts.push({ inline_data: { mime_type: mimeType, data: fileBase64 } });
  if (extractedText) parts.push({ text: `\nExtracted content:\n${extractedText.slice(0, 30000)}` });

  try {
    const data = await callServerAI({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    });
    const parsed = extractJsonBlock(extractText(data));
    if (!Array.isArray(parsed?.targets)) throw new Error('Invalid AI response');
    return parsed;
  } catch (err) {
    if (err.unavailable && extractedText) {
      return parseStudyPlanLocally(extractedText, subjects);
    }
    throw err;
  }
}

export async function runCustomAIPrompt(state, { prompt, attachments = [], analytics }) {
  const p = state.profile;
  const completedChapters = state.chapters
    .filter((c) => c.status === 'Completed')
    .map((c) => {
      const sn = state.subjects.find((s) => s.id === c.subjectId)?.name || '';
      return `${sn} - ${c.bookName} Ch ${c.chapterNumber}: ${c.chapterName}`;
    });
  const pendingChapters = state.chapters
    .filter((c) => c.status !== 'Completed')
    .map((c) => {
      const sn = state.subjects.find((s) => s.id === c.subjectId)?.name || '';
      return `${sn} - ${c.bookName} Ch ${c.chapterNumber}: ${c.chapterName} [${c.status}]`;
    });
  const weakList = analytics.chaptersNeedingRevision.map((r) => {
    const sn = state.subjects.find((s) => s.id === r.chapter.subjectId)?.name || '';
    return `${sn} Ch ${r.chapter.chapterNumber}: ${r.chapter.chapterName} (${r.reasons.join(', ')})`;
  });

  const dataContext = `
ACTIVE STUDENT: ${p.studentName || 'Student'} | Class ${p.className} | ${p.board} | ${p.medium} Medium | ${p.stream} | ${p.session}
Subjects: ${state.subjects.map((s) => s.name).join(', ')}
Actual Syllabus Completion: ${analytics.overallCompletionPct}% (${analytics.completedChapters}/${analytics.totalChapters} chapters)
Subject Breakdown: ${analytics.subjectStats.map((s) => `${s.subject.name}: ${s.pct}% (${s.completed}/${s.total})`).join(' | ')}
Study Hours: Today ${analytics.todayActualHours}h/${analytics.todayPlannedHours}h | This Week ${analytics.weeklyHours}h | Prev Week ${analytics.prevWeekHours}h
COMPLETED CHAPTERS:\n${completedChapters.slice(0, 60).join('\n') || 'None'}
PENDING CHAPTERS:\n${pendingChapters.slice(0, 80).join('\n') || 'None'}
WEAK / REVISION-DUE:\n${weakList.slice(0, 30).join('\n') || 'None'}
`;

  const instruction = `Answer the student's prompt using ONLY their actual data above and any attached files.
Return strictly valid JSON:
{
  "analysis": "string",
  "importantFindings": ["string"],
  "recommendedActions": ["string"],
  "completedTopics": ["string"],
  "pendingTopics": ["string"],
  "weakAreas": ["string"],
  "suggestedNextTargets": [{ "subjectName": "string", "title": "string" }]
}

PROMPT:\n${prompt}`;

  const parts = [{ text: `${dataContext}\n\n${instruction}` }];
  for (const att of attachments) {
    if (att.base64 && att.mimeType) parts.push({ inline_data: { mime_type: att.mimeType, data: att.base64 } });
    if (att.extractedText) parts.push({ text: `\nAttached File (${att.name}):\n${att.extractedText.slice(0, 20000)}` });
  }

  try {
    const data = await callServerAI({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.25, responseMimeType: 'application/json' },
    });

    const parsed = extractJsonBlock(extractText(data));
    return {
      analysis: parsed.analysis || '',
      importantFindings: Array.isArray(parsed.importantFindings) ? parsed.importantFindings : [],
      recommendedActions: Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions : [],
      completedTopics: Array.isArray(parsed.completedTopics) ? parsed.completedTopics : [],
      pendingTopics: Array.isArray(parsed.pendingTopics) ? parsed.pendingTopics : [],
      weakAreas: Array.isArray(parsed.weakAreas) ? parsed.weakAreas : [],
      suggestedNextTargets: Array.isArray(parsed.suggestedNextTargets) ? parsed.suggestedNextTargets : [],
    };
  } catch (err) {
    if (err.unavailable) {
      return localCustomPromptAnalysis(state, { prompt, attachments, analytics });
    }
    throw err;
  }
}

export async function generateMasterLessonAI(state, { subjectName, chapter, topicPrompt, analytics }) {
  const p = state.profile;
  const weakContext = analytics.chaptersNeedingRevision
    .slice(0, 10)
    .map((r) => r.chapter.chapterName)
    .join(', ');

  const prompt = `You are an expert RBSE (Rajasthan Board) Class ${p.className} (${p.medium} Medium, ${p.stream}) Master Teacher.
Generate a complete, exam-oriented **AI Master Lesson** for:
- Subject: ${subjectName}
${chapter ? `- Selected Syllabus Chapter: Book "${chapter.bookName}", Ch ${chapter.chapterNumber}: "${chapter.chapterName}" (Status: ${chapter.status})` : ''}
- Student's Topic/Prompt: "${topicPrompt}"
- Student's Current Weak/Revision Chapters: ${weakContext || 'None flagged yet'}

Prioritize official RBSE syllabus, RBSE blueprint/marking scheme, and NCERT textbook accuracy.
Return strictly valid JSON:
{
  "title": "string",
  "chapterAnalysis": "string",
  "rbseImportantTopics": ["string"],
  "shortNotes": ["string"],
  "longNotes": "string",
  "questions2Mark": [{ "question": "string", "answer": "string" }],
  "questions3Mark": [{ "question": "string", "answer": "string" }],
  "questions6Mark": [{ "question": "string", "answer": "string" }],
  "mcqs": [{ "question": "string", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "string" }],
  "pyqAnalysis": "string",
  "weakTopicsAndTraps": ["string"],
  "examStudyMaterial": "string"
}`;

  try {
    const data = await callServerAI(
      {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      },
      'gemini-2.5-flash'
    );

    const parsed = extractJsonBlock(extractText(data));
    return {
      title: parsed.title || topicPrompt,
      chapterAnalysis: parsed.chapterAnalysis || '',
      rbseImportantTopics: Array.isArray(parsed.rbseImportantTopics) ? parsed.rbseImportantTopics : [],
      shortNotes: Array.isArray(parsed.shortNotes) ? parsed.shortNotes : [],
      longNotes: parsed.longNotes || '',
      questions2Mark: Array.isArray(parsed.questions2Mark) ? parsed.questions2Mark : [],
      questions3Mark: Array.isArray(parsed.questions3Mark) ? parsed.questions3Mark : [],
      questions6Mark: Array.isArray(parsed.questions6Mark) ? parsed.questions6Mark : [],
      mcqs: Array.isArray(parsed.mcqs) ? parsed.mcqs : [],
      pyqAnalysis: parsed.pyqAnalysis || '',
      weakTopicsAndTraps: Array.isArray(parsed.weakTopicsAndTraps) ? parsed.weakTopicsAndTraps : [],
      examStudyMaterial: parsed.examStudyMaterial || '',
    };
  } catch (err) {
    if (err.unavailable) {
      return localMasterLesson(state, { subjectName, chapter, topicPrompt, analytics });
    }
    throw err;
  }
}

export async function runNotebookLMResearchAI(state, { subjectName, sources, actionType, userQuestion = '' }) {
  const p = state.profile;
  const actionPrompts = {
    briefing: 'Create a comprehensive Study Guide & Briefing Document synthesizing all selected sources with [Source] citations.',
    faq: 'Generate an Exam FAQ covering the 8 most important questions answered strictly from the selected sources with [Source] citations.',
    flashcards: 'Create 8 high-yield Flashcards (front, back) strictly from the selected sources.',
    audio: 'Write an engaging 2-minute spoken Audio Overview script summarizing the key takeaways from the selected sources.',
    qa: `Answer the student's question strictly using the selected sources with [Source Title] citations:\nQuestion: ${userQuestion}`,
  };

  const parts = [
    {
      text: `You are Topper NotebookLM Research Assistant for RBSE Class ${p.className} (${p.medium} Medium, ${p.stream}) — Subject: ${subjectName || 'General'}.
Analyze ONLY the student's selected sources below.

TASK (${actionType}):
${actionPrompts[actionType] || actionPrompts.qa}

Return strictly valid JSON:
{
  "title": "string",
  "content": "string",
  "flashcards": [{ "front": "string", "back": "string" }],
  "audioScript": "string"
}`,
    },
  ];

  sources.forEach((src, i) => {
    parts.push({ text: `\n=== SOURCE ${i + 1}: [${src.title}] ===\n` });
    if (src.fileBase64 && src.mimeType) {
      parts.push({ inline_data: { mime_type: src.mimeType, data: src.fileBase64 } });
    }
    if (src.content) {
      parts.push({ text: src.content.slice(0, 18000) });
    }
  });

  try {
    const data = await callServerAI({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.25, responseMimeType: 'application/json' },
    });

    const parsed = extractJsonBlock(extractText(data));
    return {
      title: parsed.title || 'NotebookLM Research Output',
      content: parsed.content || '',
      flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
      audioScript: parsed.audioScript || '',
    };
  } catch (err) {
    if (err.unavailable) {
      return localNotebookLMResearch({ subjectName, sources, actionType, userQuestion });
    }
    throw err;
  }
}

export async function fetchOfficialSubjectSyllabusAI(state, { subjectName, className, board, medium, stream, session }) {
  const res = await fetch('/api/syllabus', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subjectName, className, board: board || state?.profile?.board || 'RBSE (Rajasthan Board)', medium, stream, session }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Syllabus check failed (HTTP ${res.status})`);
  return data;
}

export async function parseOfficialSyllabusPdfAI(state, { fileBase64, mimeType, extractedText, subjectName }) {
  const prompt = `Extract the official RBSE syllabus structure for "${subjectName}" from the attached official document.
Return strictly valid JSON:
{
  "examPattern": "string",
  "practicalSyllabus": "string",
  "deletedChapters": ["string"],
  "books": [
    {
      "bookName": "string",
      "chapters": [
        { "chapterNumber": "string", "chapterName": "string", "totalTopics": number, "importantTopics": "string" }
      ]
    }
  ]
}`;
  const parts = [{ text: prompt }];
  if (fileBase64 && mimeType) parts.push({ inline_data: { mime_type: mimeType, data: fileBase64 } });
  if (extractedText) parts.push({ text: `\nDocument text:\n${extractedText.slice(0, 30000)}` });

  const data = await callServerAI({
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
  });
  return extractJsonBlock(extractText(data));
}

export async function fetchVerifiedAcademicUpdatesAI(state) {
  const subjectList = state.subjects.map((s) => s.name).join(', ');
  const p = state.profile;
  const prompt = `Search official Rajasthan Board (rajeduboard.rajasthan.gov.in) and NCERT (ncert.nic.in) sources for verified, real academic updates relevant to Class ${p.className} RBSE (${p.medium} Medium, ${p.stream}) students for session ${p.session}.
Subjects: ${subjectList}.
Return strictly valid JSON:
{
  "updates": [
    {
      "title": "string",
      "publicationDate": "string",
      "sourceName": "string",
      "sourceUrl": "string",
      "category": "Syllabus" | "NCERT" | "Model Paper" | "Exam Pattern" | "Practical" | "Notification",
      "summary": "string",
      "affectsSyllabus": true | false,
      "affectedSubjects": ["string"]
    }
  ]
}`;

  try {
    const data = await callServerAI({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.1 },
    });

    const text = extractText(data);
    const groundingChunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const groundingUrls = groundingChunks
      .map((c) => ({ title: c.web?.title || '', uri: c.web?.uri || '' }))
      .filter((u) => u.uri);

    let parsed = { updates: [] };
    try {
      parsed = extractJsonBlock(text);
    } catch {
      parsed = {
        updates: groundingUrls.slice(0, 6).map((g) => ({
          title: g.title || 'Official Academic Resource',
          publicationDate: 'Verify on page',
          sourceName: g.uri.includes('ncert.nic.in') ? 'NCERT' : g.uri.includes('rajeduboard') ? 'RBSE' : 'Web Search',
          sourceUrl: g.uri,
          category: 'Notification',
          summary: text.slice(0, 260),
          affectsSyllabus: false,
          affectedSubjects: [],
        })),
      };
    }

    return { updates: Array.isArray(parsed.updates) ? parsed.updates : [], groundingUrls };
  } catch (err) {
    if (err.unavailable) {
      // Fallback to direct official portal check endpoint
      const resp = await fetch('/api/official-check');
      const portal = await resp.json();
      const collected = [];
      for (const src of portal.sources || []) {
        if (!src.ok) continue;
        for (const item of src.items || []) {
          collected.push({
            title: item.title,
            publicationDate: 'Verify on official portal',
            sourceName: src.source,
            sourceUrl: item.url,
            category: 'Notification',
            summary: `Official announcement link retrieved directly from ${src.source}.`,
            affectsSyllabus: /syllabus|deleted|rational|curriculum|model paper/i.test(item.title),
            affectedSubjects: [],
          });
        }
      }
      return { updates: collected, groundingUrls: [] };
    }
    throw err;
  }
}

function buildRegisteredSyllabusContext(state, { subjectId = '', chapterId = '', analytics = null } = {}) {
  const p = state.profile || {};
  const subjects = state.subjects || [];
  const selectedSubj = subjects.find((s) => s.id === subjectId) || null;
  const scopedSubjects = selectedSubj ? [selectedSubj] : subjects;

  const syllabusBlocks = scopedSubjects.map((subj) => {
    const chs = (state.chapters || []).filter((c) => c.subjectId === subj.id);
    const meta = state.subjectMeta?.[subj.id] || {};
    const deleted = Array.isArray(meta.deletedChapters) && meta.deletedChapters.length
      ? `\n  Deleted/Excluded Topics: ${meta.deletedChapters.join(', ')}`
      : '';
    const chLines = chs.length
      ? chs.slice(0, 35).map((c) => `  - [${c.bookName || 'Book'}] Ch ${c.chapterNumber}: ${c.chapterName} (Status: ${c.status}${c.importantQuestions ? ` | Key Topics: ${c.importantQuestions.slice(0, 120)}` : ''})`).join('\n')
      : '  - (No chapters imported yet for this subject — use standard NCERT/Board chapters ONLY for this registered subject)';
    return `* ${subj.name}:${deleted}\n${chLines}`;
  }).join('\n');

  const focusedChapter = chapterId ? (state.chapters || []).find((c) => c.id === chapterId) : null;
  const focusedSubjName = focusedChapter
    ? subjects.find((s) => s.id === focusedChapter.subjectId)?.name || ''
    : '';

  const weakChapters = analytics?.chaptersNeedingRevision?.slice(0, 6)
    ?.map((r) => `${subjects.find((s) => s.id === r.chapter.subjectId)?.name || ''} Ch ${r.chapter.chapterNumber}: ${r.chapter.chapterName}`)
    .join(', ') || 'None';

  return `STUDENT ACADEMIC PROFILE (STRICT SCOPE):
- Name: ${p.studentName || 'Student'}
- Class: ${p.className || '12th'}
- Board: ${p.board || 'RBSE (Rajasthan Board)'}
- Stream: ${p.stream || 'Arts'}
- Medium of Study: ${p.medium || 'English'}
- Academic Session: ${p.session || '2026–2027'}
- REGISTERED SUBJECTS ONLY (${subjects.length}): ${subjects.map((s) => s.name).join(', ') || 'None'}
${selectedSubj ? `- CURRENT SUBJECT FILTER: ${selectedSubj.name}` : ''}
${focusedChapter ? `- FOCUSED CHAPTER: ${focusedSubjName} — ${focusedChapter.bookName || ''} Ch ${focusedChapter.chapterNumber}: ${focusedChapter.chapterName} (Status: ${focusedChapter.status})` : ''}
- Weak / Revision-Due Chapters: ${weakChapters}

REGISTERED SYLLABUS DETAILS:
${syllabusBlocks || 'No subjects registered yet.'}`;
}

export async function streamStudyAssistantAI(state, {
  userMessage,
  mode = 'smart_search',
  subjectId = '',
  chapterId = '',
  analytics = null,
  chatHistory = [],
  attachments = [],
  onToken = null,
  signal = null,
} = {}) {
  const p = state.profile || {};
  const registeredNames = (state.subjects || []).map((s) => s.name);
  const syllabusContext = buildRegisteredSyllabusContext(state, { subjectId, chapterId, analytics });
  const modeDirective = MODE_SYSTEM_DIRECTIVES[mode] || MODE_SYSTEM_DIRECTIVES.smart_search;

  const systemPrompt = `You are Topper AI Study Assistant — a personal board-exam & NCERT syllabus tutor.

STRICT SYLLABUS & QUALITY RULES:
1. SUBJECT BOUNDARY: Answer ONLY using the student's registered subjects (${registeredNames.join(', ') || 'registered subjects'}). DO NOT output study material for unselected subjects. If the student explicitly asks about a subject not in their registered list, politely inform them it is outside their registered subjects and tell them they can add it in Settings/Onboarding; if an answer touches extra background context, mark that section explicitly as **[Beyond Registered Syllabus]**.
2. LANGUAGE / MEDIUM: Respond in **${p.medium || 'English'} Medium** appropriate for **${p.board || 'RBSE'} Class ${p.className || '12th'} (${p.stream || 'Arts'})**. (If Hinglish, write clear conversational English + Hindi study explanations; if Hindi, write clean Devanagari Hindi keeping standard board terminology clear.)
3. TEXTBOOK & BOARD ALIGNMENT: Prioritize **NCERT / ${p.board || 'Board'} textbook** definitions, structures, and marking standards. **Bold** important keywords so students can highlight/underline them in exams.
4. HONEST VERIFICATION: Never fabricate unverified exam dates, official notifications, deleted syllabus claims, or guaranteed leaked questions. Clearly mark model practice questions vs textbook exercises.
5. STUDY MODE (${mode}): ${modeDirective}

${syllabusContext}`;

  const contents = [];
  for (const msg of (chatHistory || []).slice(-10)) {
    if (!msg?.content) continue;
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(msg.content).slice(0, 6000) }],
    });
  }

  const userParts = [{ text: userMessage }];
  for (const att of attachments || []) {
    if (att.base64 && att.mimeType) {
      userParts.push({ inline_data: { mime_type: att.mimeType, data: att.base64 } });
    }
    if (att.extractedText) {
      userParts.push({ text: `\nAttached Study Material (${att.name}):\n${att.extractedText.slice(0, 14000)}` });
    }
  }
  contents.push({ role: 'user', parts: userParts });

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: { temperature: 0.35, maxOutputTokens: 2800 },
  };

  let res;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gemini-2.5-flash', stream: true, body }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('Network error while connecting to AI service. Check your internet connection.');
  }

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    if (res.status === 503 || errData?.configured === false) {
      const offlineText = localSmartStudyReply(state, { userMessage, mode, subjectId, chapterId });
      if (typeof onToken === 'function') onToken(offlineText, offlineText);
      return { text: offlineText, isOfflineFallback: true, provider: 'offline-syllabus' };
    }
    throw new Error(errData?.error || `AI service returned HTTP ${res.status}`);
  }

  const ctype = res.headers.get('content-type') || '';
  if (ctype.includes('text/event-stream') && res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          const delta = obj.text || '';
          if (delta) {
            accumulated += delta;
            if (typeof onToken === 'function') onToken(accumulated, delta);
          }
        } catch {
          // Ignore partial/invalid SSE JSON chunk
        }
      }
    }

    if (!accumulated.trim()) {
      throw new Error('AI returned an empty response. Please try rephrasing your prompt.');
    }
    return { text: accumulated, isOfflineFallback: false, provider: 'gemini-cloud' };
  }

  const jsonData = await res.json().catch(() => ({}));
  const full = extractText(jsonData);
  if (!full) throw new Error('AI returned an empty response. Please try again.');
  if (typeof onToken === 'function') onToken(full, full);
  return { text: full, isOfflineFallback: false, provider: 'gemini-cloud' };
}

export async function askStudyAssistantAI(state, {
  userMessage,
  mode = 'smart_search',
  subjectName = '',
  subjectId = '',
  chapter = null,
  contextSummary = '',
  chatHistory = [],
}) {
  const resolvedSubjId = subjectId || state.subjects?.find((s) => s.name === subjectName)?.id || '';
  const res = await streamStudyAssistantAI(state, {
    userMessage,
    mode,
    subjectId: resolvedSubjId,
    chapterId: chapter?.id || '',
    chatHistory,
  });
  return res.text;
}

export async function generatePracticeTestAI(state, { subjectName, chapterName, testType, count = 5 }) {
  const p = state.profile;
  const prompt = `Create ${count} Class ${p.className} RBSE (${p.medium} Medium) practice questions for ${subjectName} (${chapterName || 'Full Subject'}) - ${testType}.
Return strictly valid JSON:
{
  "title": "string",
  "questions": [
    { "id": "q1", "kind": "mcq" | "subjective", "marks": number, "question": "string", "options": ["A","B","C","D"], "correctIndex": 0, "modelAnswer": "string", "explanation": "string" }
  ]
}`;
  const data = await callServerAI({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
  });
  const parsed = extractJsonBlock(extractText(data));
  if (!Array.isArray(parsed?.questions)) throw new Error('Could not generate test questions.');
  return parsed;
}
