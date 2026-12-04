import { store, todayISO, uid } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import {
  AI_STUDY_MODES,
  runCustomAIPrompt,
  streamStudyAssistantAI,
} from '../ai.js';
import { fileToBase64, extractExcelText, extractPdfText } from '../parsers.js';
import { icon } from '../components/icons.js';
import { esc, renderMarkdownLite, showToast } from '../utils.js';

let activeAssistantTab = 'search'; // 'search' | 'saved' | 'prompt'
let selectedMode = 'smart_search';
let selectedSubjectId = '';
let selectedChapterId = '';
let pendingChatAttachments = [];
let pendingPromptAttachments = [];
let latestResult = null;
let showConvDrawerMobile = false;

let isStreaming = false;
let streamingText = '';
let activeAbortController = null;
let serverAIStatus = null; // null | boolean

async function refreshServerAIStatus(container) {
  if (serverAIStatus !== null) return;
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json().catch(() => ({}));
    serverAIStatus = Boolean(cfg?.hasServerAI);
    const pill = container?.querySelector('#ast-provider-pill');
    if (pill) {
      pill.textContent = serverAIStatus ? 'Cloud Gemini AI Active' : 'Offline Syllabus Mode (Set GEMINI_API_KEY for Cloud AI)';
      pill.className = `badge ${serverAIStatus ? 'badge-green' : 'badge-amber'}`;
    }
  } catch {
    serverAIStatus = false;
  }
}

function getSelectedSubjectObj(state) {
  return (state.subjects || []).find((s) => s.id === selectedSubjectId) || null;
}

function getActiveConversation(state) {
  const convs = state.aiConversations || [];
  if (!state.activeConversationId) return null;
  return convs.find((c) => c.id === state.activeConversationId) || null;
}

function buildDynamicQuickStarters(state) {
  const subjects = state.subjects || [];
  const subjObj = getSelectedSubjectObj(state) || subjects[0];
  const s1 = subjObj?.name || 'my syllabus';
  const s2 = subjects[1]?.name || s1;
  const p = state.profile || {};
  return [
    {
      mode: 'exam_prep',
      label: `Exam Prep: ${s1}`,
      prompt: `Kal mera ${s1} ka exam hai. Mere ${p.board || ''} Class ${p.className || '12th'} syllabus ke according sabse important topics, keywords, bullet short notes, 2/3/4/6 marks expected questions, MCQs aur last-minute revision plan batao.`,
    },
    {
      mode: 'important_questions',
      label: `Important Questions (${s1})`,
      prompt: `List the most important board-pattern questions with crisp model answer points from my registered ${s1} syllabus.`,
    },
    {
      mode: 'important_keywords',
      label: `Keywords & Definitions (${s2})`,
      prompt: `Give me the most important keywords and textbook definitions for ${s2} in ${p.medium || 'English'} medium so I can highlight them in my exam answers.`,
    },
    {
      mode: 'mcq_practice',
      label: `MCQ Practice (${s1})`,
      prompt: `Create 8 exam-level MCQs strictly from my registered ${s1} syllabus with an answer key and brief explanations.`,
    },
  ];
}

function getRemainingDailyQuota(state) {
  const usage = state.aiUsage || { date: todayISO(), count: 0, dailyLimit: 40 };
  const used = usage.date === todayISO() ? Number(usage.count || 0) : 0;
  const limit = Number(usage.dailyLimit || 40);
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export function renderAssistant(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);
  const p = state.profile || {};
  if (selectedSubjectId && !(state.subjects || []).some((s) => s.id === selectedSubjectId)) {
    selectedSubjectId = '';
    selectedChapterId = '';
  }

  const quota = getRemainingDailyQuota(state);
  const savedCount = (state.savedAIResponses || []).length;
  const convCount = (state.aiConversations || []).length;

  container.innerHTML = `
    <div class="stack-lg">
      <div class="card ast-shell-card">
        <div class="between mb-2" style="flex-wrap:wrap;gap:10px;">
          <div>
            <h2 class="card-title" style="font-size:18px;display:flex;align-items:center;gap:8px;">
              ${icon('sparkles', 18)} AI Study Assistant &amp; Smart Search
            </h2>
            <p class="card-sub">
              Personalized for <strong>${esc(p.studentName || 'Student')}</strong> · Class <strong>${esc(p.className || '12th')}</strong> ·
              ${esc(p.board || 'RBSE')} · ${esc(p.stream || 'Arts')} · ${esc(p.medium || 'English')} Medium (${esc(p.session || '2026–2027')})
            </p>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap;">
            <span id="ast-provider-pill" class="badge ${serverAIStatus ? 'badge-green' : serverAIStatus === false ? 'badge-amber' : 'badge-gray'}">
              ${serverAIStatus === null ? 'Checking AI Engine...' : serverAIStatus ? 'Cloud Gemini AI Active' : 'Offline Syllabus Mode (Set GEMINI_API_KEY)'}
            </span>
            <span class="badge badge-blue" title="Daily AI usage limit helps keep costs controlled">
              Quota: ${quota.remaining}/${quota.limit} left today
            </span>
          </div>
        </div>

        <div class="ast-scope-bar">
          <span><strong>Strict Syllabus Scope:</strong> ${(state.subjects || []).length ? (state.subjects || []).map((s) => `<span class="badge badge-green" style="margin-right:4px;">${esc(s.name)}</span>`).join('') : 'No subjects selected'}</span>
          <button type="button" id="ast-edit-scope-btn" class="btn-link" style="font-size:12px;">Edit Class / Subjects</button>
        </div>

        <div class="tabs" style="margin-top:10px;">
          <button class="tab-btn ast-main-tab ${activeAssistantTab === 'search' ? 'active' : ''}" data-tab="search">Smart Search &amp; AI Chat (${convCount})</button>
          <button class="tab-btn ast-main-tab ${activeAssistantTab === 'saved' ? 'active' : ''}" data-tab="saved">Saved Answers (${savedCount})</button>
          <button class="tab-btn ast-main-tab ${activeAssistantTab === 'prompt' ? 'active' : ''}" data-tab="prompt">Progress Analyzer &amp; Goals</button>
        </div>

        ${activeAssistantTab === 'search'
          ? renderSmartSearchTab(state)
          : activeAssistantTab === 'saved'
            ? renderSavedResponsesTab(state)
            : renderCustomPromptTab(state, a)}
      </div>
    </div>
  `;

  refreshServerAIStatus(container);

  container.querySelector('#ast-edit-scope-btn')?.addEventListener('click', () => navigate('settings'));
  container.querySelectorAll('.ast-main-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeAssistantTab = btn.dataset.tab;
      renderAssistant(container, { navigate });
    });
  });

  if (activeAssistantTab === 'search') {
    bindSmartSearchHandlers(container, state, { navigate });
  } else if (activeAssistantTab === 'saved') {
    bindSavedResponsesHandlers(container, { navigate });
  } else {
    bindCustomPromptHandlers(container, state, a, { navigate });
  }
}

function renderSmartSearchTab(state) {
  const convs = [...(state.aiConversations || [])].sort(
    (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
  );
  const activeConv = getActiveConversation(state);
  const messages = activeConv?.messages || [];
  const subjects = state.subjects || [];
  const subjectChapters = (state.chapters || []).filter((c) => !selectedSubjectId || c.subjectId === selectedSubjectId);
  const activeModeObj = AI_STUDY_MODES.find((m) => m.id === selectedMode) || AI_STUDY_MODES[0];
  const starters = buildDynamicQuickStarters(state);

  return `
    <div class="ast-workspace">
      <!-- Saved Conversations Drawer -->
      <aside id="ast-conv-sidebar" class="ast-conv-sidebar ${showConvDrawerMobile ? 'open' : ''}">
        <div class="between mb-2">
          <strong style="font-size:13px;">Conversations</strong>
          <button type="button" id="ast-new-chat-btn" class="btn btn-primary btn-sm">+ New Chat</button>
        </div>
        <div class="ast-conv-list">
          ${convs.length === 0 ? `
            <div class="muted" style="font-size:12px;padding:12px 4px;">Your saved study conversations will appear here.</div>
          ` : convs.map((c) => `
            <div class="ast-conv-item ${c.id === activeConv?.id ? 'active' : ''}">
              <button type="button" class="ast-conv-open" data-conv-id="${esc(c.id)}">
                <div class="ast-conv-title">${esc(c.title || 'Study Chat')}</div>
                <div class="ast-conv-meta">${esc((c.messages || []).length)} msg · ${new Date(c.updatedAt || c.createdAt).toLocaleDateString('en-IN')}</div>
              </button>
              <button type="button" class="ast-conv-del" data-conv-id="${esc(c.id)}" title="Delete chat" aria-label="Delete chat">×</button>
            </div>
          `).join('')}
        </div>
      </aside>

      <!-- Main Search & Chat Area -->
      <div class="ast-chat-main">
        <div class="between" style="gap:8px;flex-wrap:wrap;">
          <button type="button" id="ast-toggle-drawer-btn" class="btn btn-secondary btn-sm mobile-chat-toggle">
            ${showConvDrawerMobile ? 'Hide Chats' : `Saved Chats (${convs.length})`}
          </button>
          <div class="ast-selectors">
            <select id="ast-subj-select" class="select select-sm" aria-label="Select Registered Subject">
              <option value="">All Registered Subjects (${subjects.length})</option>
              ${subjects.map((s) => `<option value="${esc(s.id)}" ${selectedSubjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select>
            <select id="ast-ch-select" class="select select-sm" aria-label="Select Syllabus Chapter">
              <option value="">All Chapters / General Doubt</option>
              ${subjectChapters.map((c) => `<option value="${esc(c.id)}" ${selectedChapterId === c.id ? 'selected' : ''}>Ch ${esc(c.chapterNumber)}: ${esc(c.chapterName)}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- 11 Study Modes Bar -->
        <div class="ast-modes-wrap">
          <div class="ast-mode-pills">
            ${AI_STUDY_MODES.map((m) => `
              <button type="button" class="ast-mode-pill ${selectedMode === m.id ? 'active' : ''}" data-mode="${esc(m.id)}">
                ${esc(m.label)}
              </button>
            `).join('')}
          </div>
          <div class="muted" style="font-size:11.5px;margin-top:4px;">
            <strong>${esc(activeModeObj.label)}:</strong> ${esc(activeModeObj.short)}
          </div>
        </div>

        <!-- Conversational Message Stream -->
        <div id="ast-chat-box" class="chat-box ast-chat-box">
          ${messages.length === 0 && !isStreaming ? `
            <div class="ast-empty-hero">
              <div class="ast-hero-badge">${icon('sparkles', 16)} Personal Syllabus Search</div>
              <h3>What do you want to master today?</h3>
              <p class="muted" style="max-width:560px;margin:4px auto 14px;">
                Ask any doubt, exam preparation prompt, or chapter question. Answers stay strictly within your registered subjects
                (<strong>${esc(subjects.map((s) => s.name).join(', ') || 'None')}</strong>) in <strong>${esc(state.profile?.medium || 'English')} Medium</strong>.
              </p>
              <div class="ast-starter-grid">
                ${starters.map((st, idx) => `
                  <button type="button" class="ast-starter-card" data-starter-idx="${idx}">
                    <span class="badge badge-green" style="font-size:10.5px;">${esc(AI_STUDY_MODES.find((m) => m.id === st.mode)?.label || 'Study')}</span>
                    <div style="font-weight:600;margin-top:4px;font-size:13px;">${esc(st.label)}</div>
                    <div class="muted" style="font-size:11.5px;margin-top:2px;">${esc(st.prompt.slice(0, 88))}${st.prompt.length > 88 ? '…' : ''}</div>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : `
            ${messages.map((msg, idx) => renderChatMessageBubble(msg, idx, state)).join('')}
            ${isStreaming ? `
              <div class="chat-msg assistant ast-streaming-msg" id="ast-streaming-bubble">
                <div class="ast-msg-meta">
                  <span class="badge badge-blue">${esc(activeModeObj.label)}</span>
                  <span class="ast-typing-dots"><span></span><span></span><span></span></span>
                </div>
                <div id="ast-streaming-body" class="ast-msg-content">
                  ${streamingText ? renderMarkdownLite(streamingText) : '<span class="muted">Analyzing your registered syllabus &amp; generating answer...</span>'}
                </div>
              </div>
            ` : ''}
          `}
        </div>

        <!-- Pending Attachments Preview -->
        ${pendingChatAttachments.length ? `
          <div class="row" style="gap:8px;flex-wrap:wrap;padding:6px 10px;background:var(--bg-subtle);border-radius:8px;">
            <span class="muted" style="font-size:12px;">Attached: ${pendingChatAttachments.map((f) => esc(f.name)).join(', ')}</span>
            <button type="button" id="ast-clear-chat-files" class="btn-link" style="font-size:12px;color:var(--red-600);">Clear</button>
          </div>
        ` : ''}

        <!-- Modern Smart Search / Prompt Composer -->
        <form id="ast-form" class="ast-composer">
          <input id="ast-chat-file-input" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv" class="hidden" />
          <button type="button" id="ast-chat-attach-btn" class="icon-btn" title="Attach notes / PDF / question paper photo" aria-label="Attach file">
            ${icon('upload', 16)}
          </button>
          <textarea
            id="ast-input"
            class="ast-composer-input"
            rows="2"
            placeholder="Search syllabus, ask a follow-up, or type: Kal mera exam hai, important topics &amp; questions batao..."
            ${isStreaming ? 'disabled' : ''}
          ></textarea>
          ${isStreaming ? `
            <button id="ast-stop-btn" type="button" class="btn btn-danger btn-sm">Stop</button>
          ` : `
            <button id="ast-send-btn" type="submit" class="btn btn-primary btn-sm">${icon('sparkles', 15)} Ask AI</button>
          `}
        </form>
      </div>
    </div>
  `;
}

function renderChatMessageBubble(msg, idx, state) {
  if (msg.role === 'user') {
    return `
      <div class="chat-msg user">
        <div class="ast-msg-meta" style="color:rgba(255,255,255,.85);">
          <span>You</span>
          ${msg.mode ? `<span>· ${esc(AI_STUDY_MODES.find((m) => m.id === msg.mode)?.label || msg.mode)}</span>` : ''}
          ${msg.subjectName ? `<span>· ${esc(msg.subjectName)}</span>` : ''}
        </div>
        <div>${esc(msg.content)}</div>
      </div>
    `;
  }

  const modeLabel = AI_STUDY_MODES.find((m) => m.id === msg.mode)?.label || 'AI Answer';
  const isSaved = (state.savedAIResponses || []).some((r) => r.sourceMsgId === msg.id);
  const badgeText = msg.isError
    ? 'Error'
    : msg.isOfflineFallback
      ? 'Offline Syllabus Mode'
      : 'Gemini Cloud AI';
  const badgeCls = msg.isError ? 'badge-red' : msg.isOfflineFallback ? 'badge-amber' : 'badge-green';

  return `
    <div class="chat-msg assistant">
      <div class="ast-msg-meta">
        <span class="badge ${badgeCls}">${esc(badgeText)}</span>
        <span class="badge badge-gray">${esc(modeLabel)}</span>
        ${msg.subjectName ? `<span class="badge badge-blue">${esc(msg.subjectName)}</span>` : ''}
      </div>
      <div class="ast-msg-content">${renderMarkdownLite(msg.content)}</div>
      <div class="ast-msg-actions">
        <button type="button" class="btn-link ast-copy-msg" data-msg-idx="${idx}">Copy</button>
        ${!msg.isError ? `
          <button type="button" class="btn-link ast-save-msg" data-msg-idx="${idx}">${isSaved ? 'Saved ✓' : 'Save Answer'}</button>
          <button type="button" class="btn-link ast-notebook-msg" data-msg-idx="${idx}">Add to Notebook</button>
        ` : `
          <button type="button" class="btn-link ast-retry-msg" data-msg-idx="${idx}" style="color:var(--green-700);">Retry</button>
        `}
      </div>
    </div>
  `;
}

function renderSavedResponsesTab(state) {
  const saved = state.savedAIResponses || [];
  if (!saved.length) {
    return `
      <div class="empty-mini" style="margin-top:14px;">
        <strong>No saved AI responses yet.</strong>
        <p class="muted mt-1">Ask any question in Smart Search &amp; AI Chat and click <strong>Save Answer</strong> to revisit important topics, keywords, or exam notes anytime offline.</p>
      </div>
    `;
  }

  return `
    <div class="stack-md" style="margin-top:14px;">
      ${saved.map((item) => `
        <div class="card" style="background:var(--bg-canvas);">
          <div class="between mb-2" style="gap:8px;flex-wrap:wrap;">
            <div>
              <div class="row" style="gap:6px;flex-wrap:wrap;">
                <span class="badge badge-green">${esc(item.subjectName || 'Registered Syllabus')}</span>
                <span class="badge badge-gray">${esc(AI_STUDY_MODES.find((m) => m.id === item.mode)?.label || item.mode || 'Study')}</span>
                <span class="muted" style="font-size:11.5px;">${new Date(item.createdAt).toLocaleString('en-IN')}</span>
              </div>
              <h4 style="margin:6px 0 0;">${esc(item.title || item.prompt || 'Saved Answer')}</h4>
            </div>
            <div class="row" style="gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm saved-copy-btn" data-id="${esc(item.id)}">Copy</button>
              <button type="button" class="btn btn-danger btn-sm saved-del-btn" data-id="${esc(item.id)}">${icon('trash', 13)}</button>
            </div>
          </div>
          <div style="font-size:13.5px;line-height:1.6;">${renderMarkdownLite(item.content)}</div>
        </div>
      `).join('')}
    </div>
  `;
}

function bindSavedResponsesHandlers(container, { navigate }) {
  container.querySelectorAll('.saved-copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = (store.getState().savedAIResponses || []).find((r) => r.id === btn.dataset.id);
      if (!item) return;
      try {
        await navigator.clipboard.writeText(item.content);
        showToast('Saved answer copied');
      } catch {
        showToast('Could not copy automatically', 'error');
      }
    });
  });

  container.querySelectorAll('.saved-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.savedAIResponses = (draft.savedAIResponses || []).filter((r) => r.id !== btn.dataset.id);
      });
      showToast('Removed saved answer');
    });
  });
}

function bindSmartSearchHandlers(container, state, { navigate }) {
  const chatBox = container.querySelector('#ast-chat-box');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

  const starters = buildDynamicQuickStarters(state);

  container.querySelector('#ast-toggle-drawer-btn')?.addEventListener('click', () => {
    showConvDrawerMobile = !showConvDrawerMobile;
    renderAssistant(container, { navigate });
  });

  container.querySelector('#ast-new-chat-btn')?.addEventListener('click', () => {
    if (isStreaming) return;
    showConvDrawerMobile = false;
    store.update((draft) => {
      draft.activeConversationId = null;
    });
  });

  container.querySelectorAll('.ast-conv-open').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isStreaming) return;
      const cid = btn.dataset.convId;
      const conv = (store.getState().aiConversations || []).find((c) => c.id === cid);
      if (!conv) return;
      showConvDrawerMobile = false;
      if (conv.mode) selectedMode = conv.mode;
      if (conv.subjectId !== undefined) selectedSubjectId = conv.subjectId;
      store.update((draft) => {
        draft.activeConversationId = cid;
      });
    });
  });

  container.querySelectorAll('.ast-conv-del').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isStreaming) return;
      const cid = btn.dataset.convId;
      store.update((draft) => {
        draft.aiConversations = (draft.aiConversations || []).filter((c) => c.id !== cid);
        if (draft.activeConversationId === cid) {
          draft.activeConversationId = draft.aiConversations[0]?.id || null;
        }
      });
      showToast('Conversation deleted');
    });
  });

  container.querySelector('#ast-subj-select')?.addEventListener('change', (e) => {
    selectedSubjectId = e.target.value;
    selectedChapterId = '';
    renderAssistant(container, { navigate });
  });

  container.querySelector('#ast-ch-select')?.addEventListener('change', (e) => {
    selectedChapterId = e.target.value;
  });

  container.querySelectorAll('.ast-mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.mode;
      renderAssistant(container, { navigate });
    });
  });

  container.querySelectorAll('.ast-starter-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const starter = starters[Number(btn.dataset.starterIdx)];
      if (!starter) return;
      selectedMode = starter.mode;
      sendConversationPrompt(starter.prompt);
    });
  });

  const fileInput = container.querySelector('#ast-chat-file-input');
  container.querySelector('#ast-chat-attach-btn')?.addEventListener('click', () => fileInput?.click());
  container.querySelector('#ast-clear-chat-files')?.addEventListener('click', () => {
    pendingChatAttachments = [];
    renderAssistant(container, { navigate });
  });

  fileInput?.addEventListener('change', async () => {
    for (const file of Array.from(fileInput.files || [])) {
      const ext = file.name.split('.').pop().toLowerCase();
      try {
        if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          pendingChatAttachments.push({
            name: file.name,
            mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
            base64: await fileToBase64(file),
          });
        } else if (ext === 'pdf') {
          let txt = '';
          try { txt = await extractPdfText(file); } catch { txt = ''; }
          pendingChatAttachments.push({
            name: file.name,
            mimeType: 'application/pdf',
            base64: await fileToBase64(file),
            extractedText: txt,
          });
        } else {
          pendingChatAttachments.push({ name: file.name, extractedText: await file.text() });
        }
      } catch (err) {
        showToast(`Failed to attach ${file.name}: ${err.message}`, 'error');
      }
    }
    fileInput.value = '';
    renderAssistant(container, { navigate });
  });

  const inputEl = container.querySelector('#ast-input');
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      container.querySelector('#ast-form')?.requestSubmit();
    }
  });

  container.querySelector('#ast-stop-btn')?.addEventListener('click', () => {
    activeAbortController?.abort();
  });

  container.querySelector('#ast-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = String(inputEl?.value || '').trim();
    if (!text || isStreaming) return;
    inputEl.value = '';
    sendConversationPrompt(text);
  });

  container.querySelectorAll('.ast-copy-msg').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const conv = getActiveConversation(store.getState());
      const msg = conv?.messages?.[Number(btn.dataset.msgIdx)];
      if (!msg) return;
      try {
        await navigator.clipboard.writeText(msg.content);
        showToast('Answer copied to clipboard');
      } catch {
        showToast('Copy not supported here', 'error');
      }
    });
  });

  container.querySelectorAll('.ast-save-msg').forEach((btn) => {
    btn.addEventListener('click', () => {
      const curState = store.getState();
      const conv = getActiveConversation(curState);
      const idx = Number(btn.dataset.msgIdx);
      const msg = conv?.messages?.[idx];
      if (!msg) return;
      if ((curState.savedAIResponses || []).some((r) => r.sourceMsgId === msg.id)) {
        showToast('Already saved in Saved Answers');
        return;
      }
      const prevUser = conv.messages.slice(0, idx).reverse().find((m) => m.role === 'user');
      store.update((draft) => {
        if (!Array.isArray(draft.savedAIResponses)) draft.savedAIResponses = [];
        draft.savedAIResponses.unshift({
          id: uid('sres'),
          sourceMsgId: msg.id,
          title: (prevUser?.content || conv.title || 'Saved AI Answer').slice(0, 90),
          prompt: prevUser?.content || '',
          mode: msg.mode || selectedMode,
          subjectName: msg.subjectName || 'Registered Syllabus',
          content: msg.content,
          createdAt: new Date().toISOString(),
        });
      });
      showToast('Response saved! Revisit anytime under Saved Answers');
    });
  });

  container.querySelectorAll('.ast-notebook-msg').forEach((btn) => {
    btn.addEventListener('click', () => {
      const curState = store.getState();
      const conv = getActiveConversation(curState);
      const idx = Number(btn.dataset.msgIdx);
      const msg = conv?.messages?.[idx];
      if (!msg) return;
      const prevUser = conv.messages.slice(0, idx).reverse().find((m) => m.role === 'user');
      const subj = curState.subjects.find((s) => s.name === msg.subjectName) || curState.subjects[0];
      store.update((draft) => {
        if (!draft.notebooks) draft.notebooks = { sources: [], outputs: [] };
        draft.notebooks.sources.unshift({
          id: uid('src'),
          subjectId: subj?.id || '',
          title: `AI Note: ${(prevUser?.content || conv.title || 'Study Answer').slice(0, 48)}`,
          type: 'text',
          content: msg.content,
          selected: true,
          createdAt: new Date().toISOString(),
        });
      });
      showToast('Added to NotebookLM Studio Sources');
    });
  });

  container.querySelectorAll('.ast-retry-msg').forEach((btn) => {
    btn.addEventListener('click', () => {
      const conv = getActiveConversation(store.getState());
      const idx = Number(btn.dataset.msgIdx);
      const prevUser = conv?.messages?.slice(0, idx).reverse().find((m) => m.role === 'user');
      if (prevUser?.content && !isStreaming) {
        sendConversationPrompt(prevUser.content);
      }
    });
  });

  async function sendConversationPrompt(text) {
    const curState = store.getState();
    const quota = getRemainingDailyQuota(curState);
    if (quota.remaining <= 0) {
      showToast(`Daily AI limit (${quota.limit} queries) reached to manage API cost. Resets tomorrow!`, 'error');
      return;
    }

    const subjObj = getSelectedSubjectObj(curState);
    const subjectLabel = subjObj?.name || (curState.subjects?.length ? 'All Registered Subjects' : 'General');
    const a = computeAnalytics(curState);
    const nowIso = new Date().toISOString();

    let convId = curState.activeConversationId;
    const attachmentsToSend = [...pendingChatAttachments];
    pendingChatAttachments = [];

    store.update((draft) => {
      if (!Array.isArray(draft.aiConversations)) draft.aiConversations = [];
      let conv = convId ? draft.aiConversations.find((c) => c.id === convId) : null;
      if (!conv) {
        convId = uid('conv');
        conv = {
          id: convId,
          title: text.slice(0, 56),
          mode: selectedMode,
          subjectId: selectedSubjectId,
          chapterId: selectedChapterId,
          createdAt: nowIso,
          updatedAt: nowIso,
          messages: [],
        };
        draft.aiConversations.unshift(conv);
        draft.activeConversationId = convId;
      }
      conv.updatedAt = nowIso;
      conv.mode = selectedMode;
      conv.messages.push({
        id: uid('msg'),
        role: 'user',
        mode: selectedMode,
        subjectName: subjectLabel,
        content: text,
        createdAt: nowIso,
      });
    });

    isStreaming = true;
    streamingText = '';
    activeAbortController = new AbortController();
    renderAssistant(container, { navigate });

    const historyForModel = (getActiveConversation(store.getState())?.messages || []).slice(0, -1);

    try {
      const result = await streamStudyAssistantAI(store.getState(), {
        userMessage: text,
        mode: selectedMode,
        subjectId: selectedSubjectId,
        chapterId: selectedChapterId,
        analytics: a,
        chatHistory: historyForModel,
        attachments: attachmentsToSend,
        signal: activeAbortController.signal,
        onToken: (accumulated) => {
          streamingText = accumulated;
          const bodyEl = container.querySelector('#ast-streaming-body');
          const boxEl = container.querySelector('#ast-chat-box');
          if (bodyEl) bodyEl.innerHTML = renderMarkdownLite(accumulated);
          if (boxEl) boxEl.scrollTop = boxEl.scrollHeight;
        },
      });

      serverAIStatus = !result.isOfflineFallback;
      isStreaming = false;
      streamingText = '';
      activeAbortController = null;

      store.update((draft) => {
        const conv = (draft.aiConversations || []).find((c) => c.id === convId);
        if (conv) {
          conv.updatedAt = new Date().toISOString();
          conv.messages.push({
            id: uid('msg'),
            role: 'assistant',
            mode: selectedMode,
            subjectName: subjectLabel,
            content: result.text,
            isOfflineFallback: Boolean(result.isOfflineFallback),
            createdAt: new Date().toISOString(),
          });
          draft.assistantHistory = conv.messages;
        }
        if (!result.isOfflineFallback) {
          const today = todayISO();
          const prevCount = draft.aiUsage?.date === today ? Number(draft.aiUsage.count || 0) : 0;
          draft.aiUsage = { date: today, count: prevCount + 1, dailyLimit: Number(draft.aiUsage?.dailyLimit || 40) };
        }
      });
    } catch (err) {
      const partial = streamingText;
      isStreaming = false;
      streamingText = '';
      activeAbortController = null;
      const aborted = err.name === 'AbortError';

      store.update((draft) => {
        const conv = (draft.aiConversations || []).find((c) => c.id === convId);
        if (conv) {
          conv.updatedAt = new Date().toISOString();
          conv.messages.push({
            id: uid('msg'),
            role: 'assistant',
            mode: selectedMode,
            subjectName: subjectLabel,
            content: aborted
              ? (partial ? `${partial}\n\n*(Stopped by student)*` : '*(Generation stopped)*')
              : `**AI Request Error:** ${err.message}`,
            isError: !aborted,
            createdAt: new Date().toISOString(),
          });
        }
      });
      if (!aborted) showToast(err.message || 'AI request failed', 'error');
    }
  }
}

function renderCustomPromptTab(state, a) {
  const savedPrompts = state.savedPrompts || [];
  const savedResults = state.savedAIResults || [];
  const shownResult = latestResult || savedResults[0] || null;

  return `
    <div class="stack-lg" style="margin-top:14px;">
      <form id="custom-ai-form" class="stack-md">
        <div class="form-group">
          <label class="form-label">Analyze Your Study Progress &amp; Attached Material</label>
          <textarea id="custom-prompt-input" class="textarea" style="min-height:88px;" placeholder="e.g. Find my weakest chapters across my subjects and suggest today's targets, or attach notes/PDF..."></textarea>
        </div>

        <div class="between" style="padding:10px 14px;background:var(--bg-subtle);border-radius:10px;flex-wrap:wrap;gap:8px;">
          <div class="row">
            <input id="cp-file-input" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.txt" class="hidden" />
            <button type="button" id="cp-attach-btn" class="btn btn-ghost btn-sm">${icon('upload', 15)} Attach PDF / Image / Doc</button>
            <span class="muted">${pendingPromptAttachments.length ? pendingPromptAttachments.map((f) => esc(f.name)).join(', ') : 'No files attached'}</span>
            ${pendingPromptAttachments.length ? `<button type="button" id="cp-clear-files" class="btn-link" style="color:var(--red-600)">Clear</button>` : ''}
          </div>
          <div class="row">
            <button type="button" id="cp-save-prompt-btn" class="btn btn-secondary btn-sm">Save Prompt</button>
            <button type="submit" id="cp-run-btn" class="btn btn-primary btn-sm">${icon('sparkles', 15)} Analyze Progress</button>
          </div>
        </div>
      </form>

      ${savedPrompts.length ? `
        <div>
          <h4 style="margin:0 0 8px;">Saved Prompts (${savedPrompts.length})</h4>
          <div class="row" style="gap:8px;flex-wrap:wrap;">
            ${savedPrompts.map((sp) => `
              <div class="row" style="padding:5px 10px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface);">
                <button type="button" class="btn-link cp-reuse-btn" data-id="${esc(sp.id)}">${esc(sp.prompt.slice(0, 52))}${sp.prompt.length > 52 ? '…' : ''}</button>
                <button type="button" class="btn-link cp-del-prompt-btn" data-id="${esc(sp.id)}" style="color:var(--red-600)">×</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${shownResult ? renderAIResultDashboard(shownResult, a, savedResults) : `
        <div class="empty-mini">Run an analysis prompt above to check completion gaps, weak chapters, and auto-create Daily Routine targets.</div>
      `}
    </div>
  `;
}

function renderAIResultDashboard(res, a, savedResults) {
  const isAlreadySaved = savedResults.some((r) => r.id === res.id);
  return `
    <div class="stack-md" style="border-top:1px solid var(--border);padding-top:16px;">
      <div class="between" style="flex-wrap:wrap;gap:8px;">
        <div>
          <span class="badge badge-blue">Progress Analysis</span>
          <span class="badge badge-green" style="margin-left:6px;">Syllabus: ${a.overallCompletionPct}% (${a.completedChapters}/${a.totalChapters})</span>
          <div class="muted mt-1">Prompt: "${esc(res.prompt)}"</div>
        </div>
        <div class="row">
          ${!isAlreadySaved ? `<button id="cp-save-result-btn" class="btn btn-primary btn-sm">Save Result</button>` : '<span class="badge badge-green">Saved</span>'}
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
      </div>

      ${(res.suggestedNextTargets || []).length ? `
        <div class="card">
          <h4 style="margin:0 0 8px;">Suggested Next Targets</h4>
          <div class="stack-sm">
            ${res.suggestedNextTargets.map((t, idx) => `
              <div class="between" style="padding:8px 12px;border:1px solid var(--border);border-radius:8px;gap:8px;flex-wrap:wrap;">
                <span><strong>${esc(t.subjectName)}:</strong> ${esc(t.title)}</span>
                <button type="button" class="btn btn-secondary btn-sm cp-add-goal-btn" data-idx="${idx}">+ Add to Today's Routine</button>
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

function bindCustomPromptHandlers(container, state, a, { navigate }) {
  const promptInput = container.querySelector('#custom-prompt-input');
  const fileInput = container.querySelector('#cp-file-input');

  container.querySelector('#cp-attach-btn')?.addEventListener('click', () => fileInput?.click());
  container.querySelector('#cp-clear-files')?.addEventListener('click', () => {
    pendingPromptAttachments = [];
    renderAssistant(container, { navigate });
  });

  fileInput?.addEventListener('change', async () => {
    for (const file of Array.from(fileInput.files || [])) {
      const ext = file.name.split('.').pop().toLowerCase();
      try {
        if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          pendingPromptAttachments.push({ name: file.name, mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`, base64: await fileToBase64(file) });
        } else if (ext === 'pdf') {
          let txt = '';
          try { txt = await extractPdfText(file); } catch { txt = ''; }
          pendingPromptAttachments.push({ name: file.name, mimeType: 'application/pdf', base64: await fileToBase64(file), extractedText: txt });
        } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
          pendingPromptAttachments.push({ name: file.name, extractedText: await extractExcelText(file) });
        } else {
          pendingPromptAttachments.push({ name: file.name, extractedText: await file.text() });
        }
      } catch (err) {
        showToast(`Failed to read ${file.name}: ${err.message}`, 'error');
      }
    }
    fileInput.value = '';
    renderAssistant(container, { navigate });
  });

  container.querySelector('#cp-save-prompt-btn')?.addEventListener('click', () => {
    const text = promptInput.value.trim();
    if (!text) return showToast('Enter a prompt first', 'error');
    store.update((draft) => {
      draft.savedPrompts.unshift({ id: uid('prm'), prompt: text, createdAt: new Date().toISOString() });
    });
    showToast('Prompt saved');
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

  container.querySelector('#custom-ai-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = promptInput.value.trim();
    if (!text) return showToast('Please enter a prompt', 'error');
    const runBtn = container.querySelector('#cp-run-btn');
    runBtn.disabled = true;
    runBtn.textContent = 'Analyzing...';

    try {
      const res = await runCustomAIPrompt(state, { prompt: text, attachments: pendingPromptAttachments, analytics: a });
      latestResult = { id: uid('air'), prompt: text, ...res, createdAt: new Date().toISOString() };
      pendingPromptAttachments = [];
      renderAssistant(container, { navigate });
    } catch (err) {
      showToast(err.message, 'error');
      runBtn.disabled = false;
      runBtn.textContent = 'Analyze Progress';
    }
  });

  container.querySelector('#cp-save-result-btn')?.addEventListener('click', () => {
    if (!latestResult) return;
    store.update((draft) => {
      draft.savedAIResults.unshift(latestResult);
    });
    showToast('AI analysis saved');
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
      showToast('Added target to Today\'s Routine');
    });
  });
}
