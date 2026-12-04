// Built-in Smart Study Engine (used automatically when external Cloud AI is unavailable)
// Never fabricates syllabus chapters or fakes progress; analyzes strictly from the student's actual data & uploaded notes.

export function localCustomPromptAnalysis(state, { prompt, attachments = [], analytics }) {
  const lower = String(prompt || '').toLowerCase();
  const matchedSubj = state.subjects.find((s) => lower.includes(s.name.toLowerCase()));
  const subjStat = matchedSubj
    ? analytics.subjectStats.find((s) => s.subject.id === matchedSubj.id)
    : null;

  const completedList = state.chapters
    .filter((c) => c.status === 'Completed' && (!matchedSubj || c.subjectId === matchedSubj.id))
    .map((c) => {
      const sn = state.subjects.find((s) => s.id === c.subjectId)?.name || '';
      return `${sn} — Ch ${c.chapterNumber}: ${c.chapterName} (${c.bookName})`;
    });

  const pendingList = state.chapters
    .filter((c) => c.status !== 'Completed' && (!matchedSubj || c.subjectId === matchedSubj.id))
    .map((c) => {
      const sn = state.subjects.find((s) => s.id === c.subjectId)?.name || '';
      return `${sn} — Ch ${c.chapterNumber}: ${c.chapterName} [${c.status}]`;
    });

  const weakAreas = analytics.chaptersNeedingRevision
    .filter((r) => !matchedSubj || r.chapter.subjectId === matchedSubj.id)
    .map((r) => {
      const sn = state.subjects.find((s) => s.id === r.chapter.subjectId)?.name || '';
      return `${sn} Ch ${r.chapter.chapterNumber}: ${r.chapter.chapterName} (${r.reasons.join(', ')})`;
    });

  const attachmentNotes = attachments
    .filter((a) => a.extractedText)
    .map((a) => {
      const lines = a.extractedText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 15).slice(0, 4);
      return `**${a.name}**: ${lines.join(' · ')}`;
    });

  const weekDiff = +(analytics.weeklyHours - analytics.prevWeekHours).toFixed(1);
  const weekTrend = weekDiff >= 0 ? `+${weekDiff}h more than previous week` : `${weekDiff}h compared to previous week`;

  const lines = [];
  if (subjStat) {
    lines.push(`**${subjStat.subject.name} Progress**: **${subjStat.pct}%** complete (${subjStat.completed} of ${subjStat.total} chapters completed, ${subjStat.pending} pending).`);
  } else {
    lines.push(`**Overall Syllabus Progress**: **${analytics.overallCompletionPct}%** complete (${analytics.completedChapters} of ${analytics.totalChapters} chapters completed, ${analytics.topicCompletionPct}% topics).`);
  }
  lines.push(`**Study Hours Comparison**: Today ${analytics.todayActualHours}h / ${analytics.todayPlannedHours}h · This Week **${analytics.weeklyHours}h** vs Previous Week **${analytics.prevWeekHours}h** (${weekTrend}).`);
  lines.push(`**Revision Status**: ${analytics.revisionCompletionPct}% across R1–R4 (${analytics.chaptersNeedingRevision.length} chapter(s) currently flagged for revision).`);
  if (attachmentNotes.length) {
    lines.push(`**Uploaded Study Material Highlights**:\n- ${attachmentNotes.join('\n- ')}`);
  }

  const findings = [
    subjStat
      ? `${subjStat.subject.name}: ${subjStat.completed}/${subjStat.total} chapters completed (${subjStat.pct}%)`
      : `Combined Syllabus: ${analytics.completedChapters}/${analytics.totalChapters} chapters completed (${analytics.overallCompletionPct}%)`,
    `Weekly study time: ${analytics.weeklyHours}h (Previous week: ${analytics.prevWeekHours}h)`,
    `Daily targets today: ${analytics.combinedDailyDone}/${analytics.combinedDailyTotal} completed (${analytics.dailyTargetCompletionPct}%)`,
  ];

  const suggestedNextTargets = [];
  for (const r of analytics.chaptersNeedingRevision.slice(0, 3)) {
    const sn = state.subjects.find((s) => s.id === r.chapter.subjectId)?.name || 'Subject';
    suggestedNextTargets.push({ subjectName: sn, title: `Revise Ch ${r.chapter.chapterNumber}: ${r.chapter.chapterName}` });
  }
  if (suggestedNextTargets.length < 3) {
    for (const ch of state.chapters.filter((c) => c.status !== 'Completed').slice(0, 3 - suggestedNextTargets.length)) {
      const sn = state.subjects.find((s) => s.id === ch.subjectId)?.name || 'Subject';
      suggestedNextTargets.push({ subjectName: sn, title: `Study Ch ${ch.chapterNumber}: ${ch.chapterName}` });
    }
  }

  const recommendedActions = [
    weakAreas.length
      ? `Prioritize your ${weakAreas.length} weak/revision-due chapter(s) first.`
      : 'Keep logging chapters in Syllabus Manager to track completion.',
    analytics.todayPlanTargets.length === 0
      ? 'Use 7 / 15 / 30-Day Plan -> Generate from Syllabus to schedule pending chapters.'
      : `Finish today's remaining ${analytics.todayPlanTargets.filter((t) => !t.completed).length} study plan target(s).`,
    `Aim for ${state.settings?.defaultDailyHours || 6}h/day to stay on track for ${state.profile?.targetPercentage || 85}%+ marks.`,
  ];

  return {
    analysis: lines.join('\n\n'),
    importantFindings: findings,
    recommendedActions,
    completedTopics: completedList,
    pendingTopics: pendingList,
    weakAreas,
    suggestedNextTargets,
  };
}

export function localNotebookLMResearch({ subjectName, sources, actionType, userQuestion = '' }) {
  const usable = sources.filter((s) => (s.content || '').trim().length > 0);
  if (!usable.length) {
    return {
      title: `${subjectName} — Source Summary`,
      content: 'The selected sources do not contain readable text yet (for example, image-only uploads). Paste text notes or import syllabus chapters to analyze them locally.',
      flashcards: [],
      audioScript: '',
    };
  }

  const sentencesBySource = usable.map((s) => {
    const chunks = s.content
      .split(/(?<=[.!?])\s+|\r?\n+/)
      .map((x) => x.trim())
      .filter((x) => x.length >= 18);
    return { title: s.title, chunks };
  });

  if (actionType === 'flashcards') {
    const cards = [];
    for (const src of sentencesBySource) {
      for (const line of src.chunks) {
        if (cards.length >= 8) break;
        const colonIdx = line.indexOf(':');
        if (colonIdx > 4 && colonIdx < 60) {
          cards.push({
            front: `${line.slice(0, colonIdx).trim()} [${src.title}]`,
            back: line.slice(colonIdx + 1).trim(),
          });
        } else {
          cards.push({
            front: `Key Point from ${src.title} (#${cards.length + 1})`,
            back: line,
          });
        }
      }
    }
    return {
      title: `${subjectName} — Flashcards (${cards.length})`,
      content: `Generated ${cards.length} study flashcards directly from your ${usable.length} selected source(s). Tap any card to reveal the answer.`,
      flashcards: cards,
      audioScript: '',
    };
  }

  if (actionType === 'audio') {
    const scriptParts = [
      `Welcome to your Topper Audio Overview for ${subjectName}. Here are the key points from your selected study sources.`,
    ];
    for (const src of sentencesBySource) {
      scriptParts.push(`From ${src.title}: ${src.chunks.slice(0, 4).join('. ')}.`);
    }
    scriptParts.push('Review these key points once more and mark your chapter revision complete.');
    const script = scriptParts.join(' ');
    return {
      title: `${subjectName} — Audio Overview`,
      content: `**Audio Overview Script (from your selected sources):**\n\n${script}`,
      flashcards: [],
      audioScript: script,
    };
  }

  if (actionType === 'qa') {
    const qWords = userQuestion
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    const scored = [];
    for (const src of sentencesBySource) {
      for (const chunk of src.chunks) {
        const cl = chunk.toLowerCase();
        const hits = qWords.reduce((acc, w) => acc + (cl.includes(w) ? 1 : 0), 0);
        scored.push({ hits, chunk, title: src.title });
      }
    }
    scored.sort((a, b) => b.hits - a.hits);
    const top = scored.slice(0, 6);
    return {
      title: `Answer: ${userQuestion}`,
      content: top.map((t) => `- ${t.chunk} **[${t.title}]**`).join('\n'),
      flashcards: [],
      audioScript: '',
    };
  }

  // briefing or faq
  const sections = sentencesBySource.map((src) => {
    const bullets = src.chunks.slice(0, 6).map((c) => `- ${c} **[${src.title}]**`).join('\n');
    return `### ${src.title}\n${bullets || '- (No extractable lines)'}`;
  });

  return {
    title: actionType === 'faq' ? `${subjectName} — Source FAQ Highlights` : `${subjectName} — Study Guide & Briefing`,
    content: sections.join('\n\n'),
    flashcards: [],
    audioScript: '',
  };
}

export function localMasterLesson(state, { subjectName, chapter, topicPrompt, analytics }) {
  const relatedSources = (state.notebooks?.sources || []).filter(
    (s) => s.subjectId === chapter?.subjectId || (s.title || '').toLowerCase().includes(topicPrompt.toLowerCase().slice(0, 12))
  );
  const sourceSnippets = relatedSources
    .flatMap((s) => (s.content || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 15))
    .slice(0, 8);

  const impQs = chapter?.importantQuestions
    ? chapter.importantQuestions.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    : [];

  const title = chapter
    ? `${subjectName} — Ch ${chapter.chapterNumber}: ${chapter.chapterName}`
    : `${subjectName}: ${topicPrompt}`;

  const weakNames = analytics.chaptersNeedingRevision
    .slice(0, 5)
    .map((r) => `Ch ${r.chapter.chapterNumber}: ${r.chapter.chapterName} (${r.reasons.join(', ')})`);

  return {
    title,
    chapterAnalysis: [
      `### Topic Scope: ${title}`,
      chapter
        ? `**Book**: ${chapter.bookName} | **Current Status**: ${chapter.status} | **Topics**: ${chapter.completedTopics || 0}/${chapter.totalTopics || 0}.`
        : `Prepared from your ${subjectName} syllabus context and saved study notes.`,
      sourceSnippets.length
        ? `**Extracted Key Points from Your Notes**:\n- ${sourceSnippets.join('\n- ')}`
        : 'Tip: Add your chapter notes or textbook PDF in **NotebookLM Studio** or Syllabus **Important Questions** to enrich this lesson with your exact textbook extracts.',
    ].join('\n\n'),
    rbseImportantTopics: impQs.length
      ? impQs
      : [
          `Core definitions & terminology in ${topicPrompt}`,
          `NCERT textbook examples & case studies for ${subjectName}`,
          `RBSE board blueprint concepts (short & long answer weightage)`,
        ],
    shortNotes: sourceSnippets.length
      ? sourceSnippets.slice(0, 6)
      : [
          `Define the central concept of "${topicPrompt}" clearly in 2–3 lines.`,
          `Memorize 4–5 NCERT keywords to underline in RBSE answers.`,
          `Review ${chapter ? `all ${chapter.totalTopics} topics` : 'all sub-topics'} and complete R1–R4 revisions.`,
        ],
    longNotes: [
      `## Detailed Revision Structure for ${title}`,
      `1. **Introduction**: Start with the exact NCERT definition and context for ${topicPrompt}.`,
      `2. **Core Concepts & Headings**: Break the answer into 4–5 clear numbered headings with underlined keywords.`,
      `3. **Examples / Map / Diagram**: Support with textbook examples (or neat labeled sketch/map for Geography & Drawing).`,
      sourceSnippets.length ? `\n**From Your Saved Sources:**\n${sourceSnippets.map((s) => `- ${s}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n'),
    questions2Mark: (impQs.length ? impQs.slice(0, 3) : [`Define the key concept of ${topicPrompt}.`, `Write two main features/functions related to ${topicPrompt}.`]).map((q) => ({
      question: q,
      answer: 'Write a crisp 2-point / 30-word NCERT definition with 1 example as per RBSE 2-mark scheme.',
    })),
    questions3Mark: [
      {
        question: `Explain the major characteristics and significance of ${topicPrompt}.`,
        answer: 'Write a 1-line intro followed by 3 clearly numbered points (approx. 50–60 words) with key terms underlined.',
      },
    ],
    questions6Mark: [
      {
        question: `Analyze ${topicPrompt} in detail with suitable NCERT examples and RBSE board presentation.`,
        answer: 'Structure: (1) Clear Introduction, (2) 5–6 Detailed Sub-headings with examples, (3) Neat diagram/map/flowchart where relevant, (4) Crisp Conclusion.',
      },
    ],
    mcqs: [],
    pyqAnalysis: `Focus on NCERT end-of-chapter exercises and RBSE previous 5-year board question framing for ${subjectName}. Practice writing timed 2-mark, 3-mark, and 6-mark answers.`,
    weakTopicsAndTraps: weakNames.length
      ? weakNames
      : ['Skipping NCERT definitions and examples', 'Writing long paragraphs instead of numbered headings in RBSE 3-mark and 6-mark answers'],
    examStudyMaterial: [
      `- **Keywords**: Underline technical NCERT terms in blue/black pen.`,
      `- **Revision Cycle**: Complete First Revision within 48 hours, then R2, R3, and R4 in Revisions & Tests.`,
      `- **Official Reference**: Verify latest blueprint on rajeduboard.rajasthan.gov.in and ncert.nic.in.`,
    ].join('\n'),
  };
}

export function localStudyAssistantReply(state, { userMessage, mode, subjectName, chapter, contextSummary }) {
  const lines = [
    `Here is your **${subjectName || 'Study'}** helper (${mode} mode) based on your actual syllabus & progress:`,
    '',
  ];
  if (chapter) {
    lines.push(`**Chapter**: ${chapter.bookName} — Ch ${chapter.chapterNumber}: ${chapter.chapterName} (*${chapter.status}*)`);
    lines.push(`**Topics Completed**: ${chapter.completedTopics || 0} / ${chapter.totalTopics || 0}`);
    if (chapter.importantQuestions) {
      lines.push(`**Saved Important Questions**:\n${chapter.importantQuestions}`);
    }
  }
  lines.push(`**Your Current Progress Snapshot**:\n${contextSummary}`);
  lines.push(`\n**Action Tip for "${userMessage.slice(0, 80)}"**:\n- Break the topic into 3–4 NCERT headings.\n- Use **NotebookLM Studio** if you have PDFs/notes to generate flashcards & Audio Overview.\n- Track completion in **Syllabus Manager** and schedule R1–R4 in **Revisions & Tests**.`);
  return lines.join('\n');
}

export function localSmartStudyReply(state, { userMessage, mode = 'smart_search', subjectId = '', chapterId = '' }) {
  const p = state.profile || {};
  const registered = state.subjects || [];
  const lowerQ = String(userMessage || '').toLowerCase();

  // Strictly match against registered subjects only
  const explicitSubj = registered.find((s) => s.id === subjectId)
    || registered.find((s) => lowerQ.includes(s.name.toLowerCase()))
    || null;

  const targetChapters = (state.chapters || []).filter((c) => {
    if (chapterId) return c.id === chapterId;
    if (explicitSubj) return c.subjectId === explicitSubj.id;
    return true;
  });

  const targetChObj = chapterId ? (state.chapters || []).find((c) => c.id === chapterId) : null;
  const savedQuestions = targetChapters
    .filter((c) => (c.importantQuestions || '').trim())
    .slice(0, 6)
    .map((c) => `- **Ch ${c.chapterNumber} (${c.chapterName})**: ${c.importantQuestions.trim()}`);

  const relatedSources = (state.notebooks?.sources || [])
    .filter((s) => (!explicitSubj || s.subjectId === explicitSubj.id) && (s.content || '').trim())
    .slice(0, 4);

  const chapterListText = targetChapters
    .slice(0, 12)
    .map((c) => {
      const sn = registered.find((s) => s.id === c.subjectId)?.name || '';
      return `- **${sn} · Ch ${c.chapterNumber}: ${c.chapterName}** [${c.status}]`;
    })
    .join('\n');

  const lines = [
    `### Offline Syllabus Assistant (${explicitSubj ? explicitSubj.name : 'All Registered Subjects'})`,
    `**Profile Context:** Class ${p.className || '12th'} · ${p.board || 'RBSE'} · ${p.stream || 'Arts'} · ${p.medium || 'English'} Medium (${p.session || '2026–2027'})`,
    `**Registered Subjects Only:** ${registered.map((s) => `**${s.name}**`).join(', ') || 'None added yet'}`,
    '',
  ];

  if (mode === 'exam_prep') {
    lines.push(`### Exam Preparation Structure for Your Syllabus`);
    lines.push(chapterListText || '- No chapters saved in Syllabus Manager yet. Use **Syllabus Manager** or **Onboarding** to load your chapters.');
    if (savedQuestions.length) {
      lines.push(`\n### Saved Important Questions from Your Syllabus\n${savedQuestions.join('\n')}`);
    }
    lines.push(`\n### Last-Minute Board Exam Checklist (${p.medium || 'English'} Medium)`);
    lines.push(`- Prioritize chapters marked **Difficult Chapter** or **Needs Revision** first.`);
    lines.push(`- Underline key **NCERT / Textbook Keywords** in 2, 3, 4, and 6-mark answers.`);
    lines.push(`- Practice timed revision: 15 min **Keywords & Definitions**, 25 min **Long Answer Headings**, 15 min **MCQ & PYQ Review**.`);
  } else {
    if (targetChObj) {
      lines.push(`**Selected Chapter:** ${targetChObj.bookName || 'Textbook'} — Ch ${targetChObj.chapterNumber}: **${targetChObj.chapterName}** (*${targetChObj.status}*)`);
    }
    if (chapterListText) {
      lines.push(`### Relevant Chapters in Your Registered Syllabus\n${chapterListText}`);
    }
    if (savedQuestions.length) {
      lines.push(`\n### Saved Syllabus Notes / Questions\n${savedQuestions.join('\n')}`);
    }
    if (relatedSources.length) {
      const extracts = relatedSources.map((src) => `- **${src.title}**: ${src.content.slice(0, 180).replace(/\s+/g, ' ')}...`);
      lines.push(`\n### From Your Saved Notebook Sources\n${extracts.join('\n')}`);
    }
  }

  lines.push(`\n> **Offline Syllabus Mode:** Live **Gemini Cloud AI** key (` + '`GEMINI_API_KEY`' + `) abhi server par configured nahi hai. Full AI-generated chapter explanations, 2/3/4/6-mark model answers, aur MCQs ke liye Vercel me ` + '`GEMINI_API_KEY`' + ` set karein.`);
  return lines.join('\n');
}
