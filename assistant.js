import { store, todayISO, uid } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { askStudyAssistantAI, runCustomAIPrompt } from '../ai.js';
import { fileToBase64, extractExcelText, extractPdfText } from '../parsers.js';
import { icon } from '../components/icons.js';
import { esc, renderMarkdownLite, showToast } from '../utils.js';

let activeAssistantTab = 'prompt'; // 'prompt' | 'chat'
let selectedMode = 'whatsapp';
let selectedSubjectId = '';
let selectedChapterId = '';
let pendingAttachments = [];
let latestResult = null;

const QUICK_PROMPTS = [
  'Check how much of my Geography syllabus I have completed.',
  'Create a 7-day revision plan based on my pending chapters.',
  'Find my weakest chapters and tell me why.',
  'Generate 20 important RBSE questions from Political Science.',
  'Check my preparation for the upcoming board examination.',
  'Compare my current progress with my previous week\'s progress.',
];

const MODES = [
  { id: 'whatsapp', label: 'WhatsApp Simple English' },
  { id: 'concepts', label: 'Concept + Examples' },
  { id: 'notes', label: 'Revision Notes' },
  { id: 'questions', label: 'Board Questions' },
  { id: 'mcq', label: 'MCQs & Practice' },
  { id: 'marking', label: 'RBSE Marking Scheme' },
  { id: 'recommend', label: 'Weak Topics & Next Study' },
];

export function renderAssistant(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);
  if (!selectedSubjectId && state.subjects[0]) selectedSubjectId = state.subjects[0].id;

  container.innerHTML = `
    <div class="stack-lg">
      <div class="card">
        <div class="between mb-2">
          <div>
            <h2 class="card-title" style="font-size:17px;">AI Custom Prompt & Personal Study Assistant</h2>
            <p class="card-sub">
              Private to <strong>${esc(state.profile.studentName || 'Active Student')}</strong> (${esc(state.profile.stream || 'Arts')}) ·
              Analyzes only your authorized data. Never alters completion percentages automatically.
            </p>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn ast-main-tab ${activeAssistantTab === 'prompt' ? 'active' : ''}" data-tab="prompt">Custom Prompt & Results Dashboard</button>
          <button class="tab-btn ast-main-tab ${activeAssistantTab === 'chat' ? 'active' : ''}" data-tab="chat">Study Tutor Chat</button>
        </div>

        ${activeAssistantTab === 'prompt' ? renderCustomPromptTab(state, a) : renderChatTutorTab(state)}
      </div>
    </div>
  `;

  container.querySelector('#ast-go-settings')?.addEventListener('click', () => navigate('settings'));

  container.querySelectorAll('.ast-main-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeAssistantTab = btn.dataset.tab;
      renderAssistant(container, { navigate });
    });
  });

  if (activeAssistantTab === 'prompt') {
    bindCustomPromptHandlers(container, state, a);
  } else {
    bindChatTutorHandlers(container, state);
  }
}

function renderCustomPromptTab(state, a) {
  const savedPrompts = state.savedPrompts || [];
  const savedResults = state.savedAIResults || [];
  const shownResult = latestResult || savedResults[0] || null;

  return `
    <div class="stack-lg">
      <!-- Prompt Box + File Attachment -->
      <form id="custom-ai-form" class="stack-md">
        <div class="form-group">
          <label class="form-label">Enter Your Custom Study Instruction</label>
          <textarea id="custom-prompt-input" class="textarea" style="min-height:92px;" placeholder="e.g. Check how much of my Geography syllabus I have completed, or attach a PDF/image and ask AI to analyze it..."></textarea>
        </div>

        <!-- Quick Prompts -->
        <div class="row" style="gap:6px;">
          ${QUICK_PROMPTS.map((qp) => `
            <button type="button" class="btn btn-ghost btn-sm cp-quick-btn" data-prompt="${esc(qp)}" style="font-size:11.5px;">${esc(qp)}</button>
          `).join('')}
        </div>

        <!-- Attachments & Actions -->
        <div class="between" style="padding:10px 14px;background:var(--bg-subtle);border-radius:10px;">
          <div class="row">
            <input id="cp-file-input" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.txt" class="hidden" />
            <button type="button" id="cp-attach-btn" class="btn btn-ghost btn-sm">${icon('upload', 15)} Attach PDF / Image / Doc</button>
            <span class="muted">${pendingAttachments.length ? pendingAttachments.map((f) => esc(f.name)).join(', ') : 'No files attached'}</span>
            ${pendingAttachments.length ? `<button type="button" id="cp-clear-files" class="btn-link" style="color:var(--red-600)">Clear</button>` : ''}
          </div>
          <div class="row">
            <button type="button" id="cp-save-prompt-btn" class="btn btn-secondary btn-sm">Save Prompt</button>
            <button type="submit" id="cp-run-btn" class="btn btn-primary btn-sm">${icon('sparkles', 15)} Run AI Analysis</button>
          </div>
        </div>
      </form>

      <!-- Saved Prompts Library -->
      ${savedPrompts.length ? `
        <div>
          <h4 style="margin:0 0 8px;">Saved Prompts (${savedPrompts.length})</h4>
          <div class="row" style="gap:8px;">
            ${savedPrompts.map((sp) => `
              <div class="row" style="padding:5px 10px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface);">
                <button type="button" class="btn-link cp-reuse-btn" data-id="${esc(sp.id)}">${esc(sp.prompt.slice(0, 52))}${sp.prompt.length > 52 ? '…' : ''}</button>
                <button type="button" class="btn-link cp-del-prompt-btn" data-id="${esc(sp.id)}" style="color:var(--red-600)">×</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- AI Results Dashboard -->
      ${shownResult ? renderAIResultDashboard(shownResult, a, savedResults) : `
        <div class="empty-mini">Run a custom prompt above to generate your structured AI Results Dashboard.</div>
      `}
    </div>
  `;
}

function renderAIResultDashboard(res, a, savedResults) {
  const isAlreadySaved = savedResults.some((r) => r.id === res.id);
  return `
    <div class="stack-md" style="border-top:1px solid var(--border);padding-top:16px;">
      <div class="between">
        <div>
          <span class="badge badge-blue">AI Analysis / Estimate</span>
          <span class="badge badge-green" style="margin-left:6px;">Actual Recorded Syllabus: ${a.overallCompletionPct}% (${a.completedChapters}/${a.totalChapters})</span>
          <div class="muted mt-1">Prompt: "${esc(res.prompt)}" · Actual Data Updated: ${new Date(a.lastUpdatedAt).toLocaleString('en-IN')}</div>
        </div>
        <div class="row">
          ${!isAlreadySaved ? `<button id="cp-save-result-btn" class="btn btn-primary btn-sm">Save Result to Dashboard</button>` : '<span class="badge badge-green">Saved to Dashboard</span>'}
        </div>
      </div>

      <div class="card" style="background:var(--bg-canvas);">
        <h4 style="margin:0 0 8px;">AI-Generated Analysis</h4>
        <div style="font-size:13.5px;line-height:1.6;">${renderMarkdownLite(res.analysis)}</div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h4 style="margin:0 0 8px;">Important Findings</h4>
          ${listOrEmpty(res.importantFindings, 'No specific findings listed.')}
        </div>
        <div class="card">
          <h4 style="margin:0 0 8px;">Recommended Actions</h4>
          ${listOrEmpty(res.recommendedActions, 'No actions suggested.')}
        </div>
        <div class="card">
          <h4 style="margin:0 0 8px;color:var(--green-800);">Completed Topics (Actual Student Data)</h4>
          ${listOrEmpty(res.completedTopics, 'No completed topics marked yet.')}
        </div>
        <div class="card">
          <h4 style="margin:0 0 8px;color:var(--amber-700);">Pending Topics & Weak Areas</h4>
          ${listOrEmpty([...(res.pendingTopics || []), ...(res.weakAreas || [])], 'No pending or weak areas flagged.')}
        </div>
      </div>

      ${(res.suggestedNextTargets || []).length ? `
        <div class="card">
          <h4 style="margin:0 0 8px;">Suggested Next Targets</h4>
          <div class="stack-sm">
            ${res.suggestedNextTargets.map((t, idx) => `
              <div class="between" style="padding:8px 12px;border:1px solid var(--border);border-radius:8px;">
                <span><strong>${esc(t.subjectName)}:</strong> ${esc(t.title)}</span>
                <button type="button" class="btn btn-secondary btn-sm cp-add-goal-btn" data-idx="${idx}">+ Add to Today's Routine</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${savedResults.length > 1 ? `
        <div>
          <h4 style="margin:0 0 8px;">Saved AI Insights History (${savedResults.length})</h4>
          <div class="stack-sm">
            ${savedResults.map((sr) => `
              <div class="between" style="padding:8px 12px;border:1px solid var(--border);border-radius:8px;">
                <button type="button" class="btn-link cp-load-saved-res" data-id="${esc(sr.id)}" style="text-align:left;">
                  ${esc(sr.prompt.slice(0, 70))} (${new Date(sr.createdAt).toLocaleDateString('en-IN')})
                </button>
                <button type="button" class="btn btn-danger btn-sm cp-del-saved-res" data-id="${esc(sr.id)}">${icon('trash', 13)}</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function listOrEmpty(arr, emptyText) {
  if (!arr || !arr.length) return `<div class="muted">${emptyText}</div>`;
  return `<ul style="margin:0;padding-left:18px;">${arr.map((item) => `<li style="margin-bottom:4px;">${esc(item)}</li>`).join('')}</ul>`;
}

function bindCustomPromptHandlers(container, state, a) {
  const promptInput = container.querySelector('#custom-prompt-input');
  const fileInput = container.querySelector('#cp-file-input');

  container.querySelectorAll('.cp-quick-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      promptInput.value = btn.dataset.prompt;
      promptInput.focus();
    });
  });

  container.querySelector('#cp-attach-btn').addEventListener('click', () => fileInput.click());
  container.querySelector('#cp-clear-files')?.addEventListener('click', () => {
    pendingAttachments = [];
    renderAssistant(container, { navigate: () => {} });
  });

  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []);
    for (const file of files) {
      const ext = file.name.split('.').pop().toLowerCase();
      try {
        if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          pendingAttachments.push({
            name: file.name,
            mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
            base64: await fileToBase64(file),
          });
        } else if (ext === 'pdf') {
          let txt = '';
          try { txt = await extractPdfText(file); } catch { txt = ''; }
          pendingAttachments.push({
            name: file.name,
            mimeType: 'application/pdf',
            base64: await fileToBase64(file),
            extractedText: txt,
          });
        } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
          pendingAttachments.push({
            name: file.name,
            extractedText: await extractExcelText(file),
          });
        } else {
          pendingAttachments.push({
            name: file.name,
            extractedText: await file.text(),
          });
        }
      } catch (err) {
        showToast(`Failed to read ${file.name}: ${err.message}`, 'error');
      }
    }
    fileInput.value = '';
    renderAssistant(container, { navigate: () => {} });
  });

  container.querySelector('#cp-save-prompt-btn').addEventListener('click', () => {
    const text = promptInput.value.trim();
    if (!text) return showToast('Enter a prompt first', 'error');
    store.update((draft) => {
      draft.savedPrompts.unshift({ id: uid('prm'), prompt: text, createdAt: new Date().toISOString() });
    });
    showToast('Prompt saved for reuse');
  });

  container.querySelectorAll('.cp-reuse-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sp = state.savedPrompts.find((p) => p.id === btn.dataset.id);
      if (sp) promptInput.value = sp.prompt;
    });
  });

  container.querySelectorAll('.cp-del-prompt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.savedPrompts = draft.savedPrompts.filter((p) => p.id !== btn.dataset.id);
      });
    });
  });

  container.querySelector('#custom-ai-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = promptInput.value.trim();
    if (!text) return showToast('Please enter a prompt', 'error');
    const runBtn = container.querySelector('#cp-run-btn');
    runBtn.disabled = true;
    runBtn.textContent = 'Analyzing...';

    try {
      const res = await runCustomAIPrompt(state, {
        prompt: text,
        attachments: pendingAttachments,
        analytics: a,
      });
      latestResult = {
        id: uid('air'),
        prompt: text,
        ...res,
        createdAt: new Date().toISOString(),
      };
      pendingAttachments = [];
      renderAssistant(container, { navigate: () => {} });
    } catch (err) {
      showToast(err.message, 'error');
      runBtn.disabled = false;
      runBtn.textContent = 'Run AI Analysis';
    }
  });

  container.querySelector('#cp-save-result-btn')?.addEventListener('click', () => {
    if (!latestResult) return;
    store.update((draft) => {
      draft.savedAIResults.unshift(latestResult);
    });
    showToast('AI analysis saved to your personal dashboard');
  });

  container.querySelectorAll('.cp-load-saved-res').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = state.savedAIResults.find((r) => r.id === btn.dataset.id);
      if (found) {
        latestResult = found;
        renderAssistant(container, { navigate: () => {} });
      }
    });
  });

  container.querySelectorAll('.cp-del-saved-res').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.savedAIResults = draft.savedAIResults.filter((r) => r.id !== btn.dataset.id);
      });
      if (latestResult?.id === btn.dataset.id) latestResult = null;
    });
  });

  container.querySelectorAll('.cp-add-goal-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const shown = latestResult || state.savedAIResults[0];
      const target = shown?.suggestedNextTargets?.[Number(btn.dataset.idx)];
      if (!target) return;
      const subj = state.subjects.find((s) => s.name.toLowerCase() === String(target.subjectName || '').toLowerCase()) || state.subjects[0];
      const today = todayISO();
      store.update((draft) => {
        if (!draft.dailyLogs[today]) draft.dailyLogs[today] = store.getDailyLog(today);
        draft.dailyLogs[today].goals.push({
          id: uid('goal'),
          subjectId: subj?.id || '',
          chapterId: '',
          text: `${target.subjectName}: ${target.title}`,
          plannedMinutes: 60,
          actualMinutes: 0,
          completed: false,
        });
      });
      showToast('Added target to today\'s Daily Routine');
    });
  });
}

function renderChatTutorTab(state) {
  const subjectChapters = state.chapters.filter((c) => !selectedSubjectId || c.subjectId === selectedSubjectId);
  return `
    <div class="stack-md">
      <div class="between">
        <span class="muted">WhatsApp-style simple English explanations, NCERT examples, and RBSE marking scheme answers</span>
        <button id="ast-clear-chat" class="btn btn-ghost btn-sm">Clear Chat</button>
      </div>

      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Subject Focus</label>
          <select id="ast-subj-select" class="select">
            <option value="">All Subjects</option>
            ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${selectedSubjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Chapter Context (from your syllabus)</label>
          <select id="ast-ch-select" class="select">
            <option value="">General / No specific chapter</option>
            ${subjectChapters.map((c) => `<option value="${esc(c.id)}" ${selectedChapterId === c.id ? 'selected' : ''}>Ch ${esc(c.chapterNumber)}: ${esc(c.chapterName)} (${esc(c.status)})</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="row" style="gap:6px;">
        ${MODES.map((m) => `
          <button class="tab-btn ast-mode-btn ${selectedMode === m.id ? 'active' : ''}" data-mode="${m.id}" style="font-size:12px;padding:6px 11px;border:1px solid var(--border);">${esc(m.label)}</button>
        `).join('')}
      </div>

      <div id="ast-chat-box" class="chat-box">
        ${state.assistantHistory.length === 0 ? `
          <div class="empty-mini" style="margin:auto;">
            <strong>Ask anything from ${esc(state.subjects.map((s) => s.name).join(', '))}!</strong>
            <p class="muted mt-1">Select a chapter & mode above, or try a quick prompt.</p>
            <div class="row mt-2" style="justify-content:center;">
              <button class="btn btn-secondary btn-sm quick-prompt-btn" data-mode="whatsapp" data-prompt="Explain my selected chapter in simple WhatsApp-style English with easy examples.">Simple Chapter Summary</button>
              <button class="btn btn-secondary btn-sm quick-prompt-btn" data-mode="recommend" data-prompt="Analyze my syllabus, difficult chapters, revision gaps, and test scores. Tell me my weak topics and what I should study next.">What Should I Study Next?</button>
              <button class="btn btn-secondary btn-sm quick-prompt-btn" data-mode="marking" data-prompt="Write a 4-mark board exam answer with RBSE marking scheme headings for an important question from this subject/chapter.">RBSE Marking Scheme Answer</button>
            </div>
          </div>
        ` : state.assistantHistory.map((msg) => `
          <div class="chat-msg ${msg.role}">
            ${msg.role === 'assistant' ? renderMarkdownLite(msg.content) : esc(msg.content)}
          </div>
        `).join('')}
      </div>

      <form id="ast-form" class="row" style="align-items:stretch;">
        <input id="ast-input" class="input" style="flex:1;" placeholder="Ask a doubt, request revision notes, or type a topic..." required />
        <button id="ast-send-btn" type="submit" class="btn btn-primary">${icon('sparkles', 16)} Ask AI</button>
      </form>
    </div>
  `;
}

function bindChatTutorHandlers(container, state) {
  const chatBox = container.querySelector('#ast-chat-box');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

  container.querySelector('#ast-subj-select').addEventListener('change', (e) => {
    selectedSubjectId = e.target.value;
    selectedChapterId = '';
    renderAssistant(container, { navigate: () => {} });
  });

  container.querySelector('#ast-ch-select').addEventListener('change', (e) => {
    selectedChapterId = e.target.value;
  });

  container.querySelectorAll('.ast-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.mode;
      renderAssistant(container, { navigate: () => {} });
    });
  });

  container.querySelector('#ast-clear-chat').addEventListener('click', () => {
    store.update((draft) => {
      draft.assistantHistory = [];
    });
    showToast('Chat cleared');
  });

  container.querySelectorAll('.quick-prompt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.mode;
      sendChatMessage(btn.dataset.prompt);
    });
  });

  container.querySelector('#ast-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#ast-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendChatMessage(text);
  });

  async function sendChatMessage(text) {
    const currentState = store.getState();
    const subj = currentState.subjects.find((s) => s.id === selectedSubjectId);
    const ch = currentState.chapters.find((c) => c.id === selectedChapterId) || null;
    const a = computeAnalytics(currentState);

    const contextSummary = [
      `Overall Syllabus: ${a.overallCompletionPct}% (${a.completedChapters}/${a.totalChapters} chapters).`,
      `Subject breakdown: ${a.subjectStats.map((s) => `${s.subject.name} ${s.completed}/${s.total}`).join(', ')}.`,
      `Difficult chapters: ${a.difficultChaptersList.map((c) => c.chapterName).join(', ') || 'None'}.`,
      `Chapters needing revision: ${a.chaptersNeedingRevision.slice(0, 6).map((r) => r.chapter.chapterName).join(', ') || 'None'}.`,
      `Today's plan targets: ${a.todayPlanTargets.map((t) => `${t.subjectName}: ${t.title} (${t.completed ? 'Done' : 'Pending'})`).join('; ') || 'None'}.`,
      `Average test score: ${a.avgTestScore !== null ? `${a.avgTestScore}%` : 'No tests yet'}.`,
    ].join('\n');

    store.update((draft) => {
      draft.assistantHistory.push({
        id: uid('msg'),
        role: 'user',
        mode: selectedMode,
        subjectId: selectedSubjectId,
        chapterId: selectedChapterId,
        content: text,
        createdAt: new Date().toISOString(),
      });
    });

    const sendBtn = document.querySelector('#ast-send-btn');
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = 'Thinking...';
    }

    try {
      const reply = await askStudyAssistantAI(store.getState(), {
        userMessage: text,
        mode: selectedMode,
        subjectName: subj?.name || '',
        chapter: ch,
        contextSummary,
        chatHistory: currentState.assistantHistory,
      });

      store.update((draft) => {
        draft.assistantHistory.push({
          id: uid('msg'),
          role: 'assistant',
          mode: selectedMode,
          subjectId: selectedSubjectId,
          chapterId: selectedChapterId,
          content: reply,
          createdAt: new Date().toISOString(),
        });
      });
    } catch (err) {
      store.update((draft) => {
        draft.assistantHistory.push({
          id: uid('msg'),
          role: 'assistant',
          mode: selectedMode,
          content: `**Setup Needed:** ${err.message}`,
          createdAt: new Date().toISOString(),
        });
      });
    }
  }
}
