// Server-backed Google Gemini AI client with automatic Built-in Smart Study Engine fallback.
// Students never enter API keys manually and never see "API key missing" errors.

import {
  localCustomPromptAnalysis,
  localNotebookLMResearch,
  localMasterLesson,
  localStudyAssistantReply,
} from './local-ai.js';
import { parseStudyPlanLocally } from './parsers.js';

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

export async function fetchOfficialSubjectSyllabusAI(state, { subjectName, className, medium, stream, session }) {
  const res = await fetch('/api/syllabus', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subjectName, className, medium, stream, session }),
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

export async function askStudyAssistantAI(state, {
  userMessage,
  mode = 'whatsapp',
  subjectName = '',
  chapter = null,
  contextSummary = '',
  chatHistory = [],
}) {
  const p = state.profile;
  const modeInstructions = {
    whatsapp: 'Explain in clear, friendly WhatsApp-style English: short paragraphs, easy examples, clear bullet points, and a 3-line recap.',
    concepts: 'Explain the concept thoroughly with NCERT textbook examples and key terms.',
    notes: 'Create crisp, high-yield short revision notes with keywords to underline.',
    questions: 'Provide high-probability RBSE Board Exam questions (1, 2, 3, 6 marks) with key points.',
    mcq: 'Generate 5 high-quality RBSE exam-level MCQs with answers and explanations.',
    marking: 'Write the model answer strictly according to RBSE Board Marking Scheme.',
    recommend: 'Identify weak areas from the student progress snapshot and recommend what to study next.',
  };

  const systemPrompt = `You are Topper AI Tutor for RBSE Class ${p.className} (${p.medium} Medium, ${p.stream}) helping ${p.studentName || 'the student'}.
Subjects: ${state.subjects.map((s) => s.name).join(', ')}.
Selected Subject: ${subjectName || 'All'}.
${chapter ? `Selected Chapter: Book "${chapter.bookName}", Ch ${chapter.chapterNumber}: "${chapter.chapterName}" (${chapter.status}).` : ''}
Snapshot:\n${contextSummary}
Style: ${modeInstructions[mode] || modeInstructions.whatsapp}`;

  const contents = [];
  for (const msg of chatHistory.slice(-6)) {
    contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts: [{ text: msg.content }] });
  }
  contents.push({ role: 'user', parts: [{ text: userMessage }] });

  try {
    const data = await callServerAI({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.4 },
    });
    return extractText(data);
  } catch (err) {
    if (err.unavailable) {
      return localStudyAssistantReply(state, { userMessage, mode, subjectName, chapter, contextSummary });
    }
    throw err;
  }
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
