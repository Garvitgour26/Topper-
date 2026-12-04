import { store, uid } from '../store.js';
import { runNotebookLMResearchAI } from '../ai.js';
import { fileToBase64, extractExcelText, extractPdfText } from '../parsers.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { esc, renderMarkdownLite, showToast } from '../utils.js';

let selectedSubjectId = '';
let activeOutputId = null;

export function renderNotebook(container) {
  const state = store.getState();
  if (!selectedSubjectId && state.subjects[0]) selectedSubjectId = state.subjects[0].id;

  const sources = state.notebooks?.sources || [];
  const outputs = state.notebooks?.outputs || [];
  const selectedSources = sources.filter((s) => s.selected);
  const currentOutput = outputs.find((o) => o.id === activeOutputId) || outputs[0] || null;
  const activeSubjectName = state.subjects.find((s) => s.id === selectedSubjectId)?.name || 'All Subjects';

  container.innerHTML = `
    <div class="stack-lg">
      <div class="card">
        <div class="between">
          <div>
            <h2 class="card-title" style="font-size:18px;">Google NotebookLM Study Studio</h2>
            <p class="card-sub">Upload your PDFs, notes, or syllabus chapters as sources — AI researches strictly from your selected sources with citations & Audio Overview.</p>
          </div>
          <select id="nb-subj-select" class="select" style="width:auto;min-width:190px;">
            ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${selectedSubjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="grid-2" style="grid-template-columns:1fr 1.6fr;align-items:start;">
        <!-- Left Panel: Sources -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Study Sources (${selectedSources.length}/${sources.length} active)</h3>
              <p class="card-sub">Check sources to include in research</p>
            </div>
          </div>

          <div class="row mb-2" style="gap:6px;">
            <input id="nb-file-input" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx" class="hidden" />
            <button id="nb-upload-btn" class="btn btn-primary btn-sm">${icon('upload', 14)} Upload PDF / Img</button>
            <button id="nb-paste-btn" class="btn btn-secondary btn-sm">${icon('plus', 14)} Paste Notes</button>
            <button id="nb-pull-ch-btn" class="btn btn-ghost btn-sm">From Syllabus</button>
          </div>

          ${sources.length === 0 ? `
            <div class="empty-mini">No study sources added yet. Upload a chapter PDF, image of notes, or paste text to begin.</div>
          ` : `
            <div class="stack-sm" style="max-height:430px;overflow-y:auto;">
              ${sources.map((src) => {
                const sn = state.subjects.find((s) => s.id === src.subjectId)?.name || 'General';
                return `
                  <div class="between" style="padding:9px 10px;border:1px solid ${src.selected ? 'var(--green-500)' : 'var(--border)'};border-radius:9px;background:${src.selected ? 'var(--green-50)' : 'var(--bg-surface)'};">
                    <label class="row" style="cursor:pointer;flex:1;min-width:0;">
                      <input type="checkbox" class="nb-src-cb" data-id="${esc(src.id)}" ${src.selected ? 'checked' : ''} />
                      <div style="min-width:0;">
                        <div style="font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(src.title)}</div>
                        <div class="muted" style="font-size:11px;">${esc(sn)} · ${esc(src.type)}</div>
                      </div>
                    </label>
                    <button class="btn btn-danger btn-sm nb-del-src" data-id="${esc(src.id)}">${icon('trash', 12)}</button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>

        <!-- Right Panel: Studio Actions & Output -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">NotebookLM Research Workspace</h3>
              <p class="card-sub">Generate Study Guides, FAQs, Flashcards, Audio Overviews, or ask source-cited questions</p>
            </div>
          </div>

          <div class="row mb-2" style="gap:8px;">
            <button class="btn btn-secondary btn-sm nb-action-btn" data-action="briefing">${icon('sparkles', 14)} Study Guide</button>
            <button class="btn btn-secondary btn-sm nb-action-btn" data-action="faq">Exam FAQ</button>
            <button class="btn btn-secondary btn-sm nb-action-btn" data-action="flashcards">Flashcards</button>
            <button class="btn btn-secondary btn-sm nb-action-btn" data-action="audio">Audio Overview</button>
          </div>

          <form id="nb-qa-form" class="row mb-2">
            <input id="nb-qa-input" class="input" style="flex:1;" placeholder="Ask a research question across your selected sources..." required />
            <button type="submit" id="nb-qa-btn" class="btn btn-primary btn-sm">Ask Sources</button>
          </form>

          ${outputs.length > 1 ? `
            <div class="row mb-2" style="gap:6px;">
              <span class="muted">Saved Notes:</span>
              <select id="nb-output-switcher" class="select" style="width:auto;padding:5px 10px;font-size:12px;">
                ${outputs.map((o) => `<option value="${esc(o.id)}" ${currentOutput?.id === o.id ? 'selected' : ''}>${esc(o.title)} (${esc(o.actionType)})</option>`).join('')}
              </select>
            </div>
          ` : ''}

          ${currentOutput ? renderNotebookOutput(currentOutput) : `
            <div class="empty-box" style="border:none;padding:30px 12px;">
              <h3>Select Sources & Generate Study Research</h3>
              <p>Add notes or PDFs on the left, check the ones you want, and click <strong>Study Guide</strong>, <strong>Flashcards</strong>, or <strong>Audio Overview</strong>.</p>
            </div>
          `}
        </div>
      </div>
    </div>
  `;

  container.querySelector('#nb-subj-select').addEventListener('change', (e) => {
    selectedSubjectId = e.target.value;
  });

  const fileInput = container.querySelector('#nb-file-input');
  container.querySelector('#nb-upload-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []);
    for (const file of files) {
      const ext = file.name.split('.').pop().toLowerCase();
      try {
        let content = '';
        let fileBase64 = '';
        let mimeType = '';
        if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
          fileBase64 = await fileToBase64(file);
          mimeType = file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        } else if (ext === 'pdf') {
          try { content = await extractPdfText(file); } catch { content = ''; }
          fileBase64 = await fileToBase64(file);
          mimeType = 'application/pdf';
        } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
          content = await extractExcelText(file);
        } else {
          content = await file.text();
        }

        store.update((draft) => {
          draft.notebooks.sources.unshift({
            id: uid('src'),
            subjectId: selectedSubjectId,
            title: file.name,
            type: ext.toUpperCase(),
            content,
            fileBase64,
            mimeType,
            selected: true,
            createdAt: new Date().toISOString(),
          });
        });
        showToast(`Added source: ${file.name}`);
      } catch (err) {
        showToast(`Could not read ${file.name}: ${err.message}`, 'error');
      }
    }
    fileInput.value = '';
  });

  container.querySelector('#nb-paste-btn').addEventListener('click', () => openPasteSourceModal(selectedSubjectId));
  container.querySelector('#nb-pull-ch-btn').addEventListener('click', () => openPullChapterSourceModal(state));

  container.querySelectorAll('.nb-src-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      store.update((draft) => {
        const s = draft.notebooks.sources.find((x) => x.id === cb.dataset.id);
        if (s) s.selected = cb.checked;
      });
    });
  });

  container.querySelectorAll('.nb-del-src').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.notebooks.sources = draft.notebooks.sources.filter((x) => x.id !== btn.dataset.id);
      });
    });
  });

  container.querySelector('#nb-output-switcher')?.addEventListener('change', (e) => {
    activeOutputId = e.target.value;
    renderNotebook(container);
  });

  container.querySelectorAll('.nb-action-btn').forEach((btn) => {
    btn.addEventListener('click', () => runResearch(btn.dataset.action, ''));
  });

  container.querySelector('#nb-qa-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = container.querySelector('#nb-qa-input').value.trim();
    if (!q) return;
    container.querySelector('#nb-qa-input').value = '';
    runResearch('qa', q);
  });

  // Flashcard flip & audio speech handlers
  container.querySelectorAll('.nb-flashcard').forEach((card) => {
    card.addEventListener('click', () => {
      card.querySelector('.nb-fc-back').classList.toggle('hidden');
    });
  });

  container.querySelector('#nb-play-audio-btn')?.addEventListener('click', () => {
    const text = currentOutput?.audioScript || currentOutput?.content || '';
    if (!('speechSynthesis' in window)) {
      showToast('Speech synthesis not supported in this browser', 'error');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''));
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
    showToast('Playing Audio Overview...');
  });

  container.querySelector('#nb-stop-audio-btn')?.addEventListener('click', () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  });

  async function runResearch(actionType, question) {
    if (selectedSources.length === 0) {
      showToast('Add and select at least 1 study source first', 'error');
      return;
    }
    showToast('NotebookLM AI is researching your sources...');
    try {
      const res = await runNotebookLMResearchAI(state, {
        subjectName: activeSubjectName,
        sources: selectedSources,
        actionType,
        userQuestion: question,
      });
      const newId = uid('nbo');
      store.update((draft) => {
        draft.notebooks.outputs.unshift({
          id: newId,
          actionType,
          ...res,
          createdAt: new Date().toISOString(),
        });
      });
      activeOutputId = newId;
      showToast('Research ready!');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }
}

function renderNotebookOutput(out) {
  return `
    <div class="stack-md" style="border-top:1px solid var(--border);padding-top:14px;">
      <div class="between">
        <h4 style="margin:0;font-size:15px;">${esc(out.title)}</h4>
        <span class="badge badge-green">${esc(out.actionType)}</span>
      </div>

      ${out.audioScript || out.actionType === 'audio' ? `
        <div class="between" style="padding:10px 14px;background:var(--green-50);border:1px solid var(--green-200);border-radius:10px;">
          <span style="font-weight:600;color:var(--green-800);">Audio Overview Voice Player</span>
          <div class="row">
            <button id="nb-play-audio-btn" class="btn btn-primary btn-sm">${icon('play', 14)} Listen</button>
            <button id="nb-stop-audio-btn" class="btn btn-ghost btn-sm">Stop</button>
          </div>
        </div>
      ` : ''}

      ${out.flashcards?.length ? `
        <div class="grid-2">
          ${out.flashcards.map((fc, i) => `
            <div class="nb-flashcard" style="padding:12px;border:1px solid var(--border-strong);border-radius:10px;cursor:pointer;background:var(--bg-surface);">
              <div style="font-weight:700;font-size:13px;">Q${i + 1}: ${esc(fc.front)}</div>
              <div class="muted" style="font-size:11px;margin-top:4px;">Tap to reveal answer</div>
              <div class="nb-fc-back hidden mt-2" style="padding-top:8px;border-top:1px dashed var(--border);color:var(--green-800);font-size:12.5px;">
                ${esc(fc.back)}
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${out.content ? `
        <div style="padding:14px;background:var(--bg-canvas);border-radius:10px;border:1px solid var(--border);font-size:13.5px;line-height:1.6;">
          ${renderMarkdownLite(out.content)}
        </div>
      ` : ''}
    </div>
  `;
}

function openPasteSourceModal(subjectId) {
  const state = store.getState();
  openModal({
    title: 'Add Study Notes / Text Source',
    width: '560px',
    bodyHtml: `
      <form id="nb-paste-form" class="stack-md">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Subject</label>
            <select name="subjectId" class="select">
              ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === subjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Source Title</label>
            <input name="title" class="input" placeholder="e.g. Ch 1 Class Notes" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Paste Study Material</label>
          <textarea name="content" class="textarea" style="min-height:170px;" placeholder="Paste textbook extract, class notes, or important questions..." required></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="nb-paste-form" class="btn btn-primary">Add Source</button>
    `,
    onMount(root, close) {
      root.querySelector('#nb-paste-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        store.update((draft) => {
          draft.notebooks.sources.unshift({
            id: uid('src'),
            subjectId: fd.get('subjectId'),
            title: String(fd.get('title')).trim(),
            type: 'NOTES',
            content: String(fd.get('content')).trim(),
            fileBase64: '',
            mimeType: '',
            selected: true,
            createdAt: new Date().toISOString(),
          });
        });
        showToast('Source added to NotebookLM');
        close();
      });
    },
  });
}

function openPullChapterSourceModal(state) {
  if (!state.chapters.length) {
    showToast('Add syllabus chapters first to import them as sources', 'error');
    return;
  }
  openModal({
    title: 'Import Syllabus Chapters into NotebookLM',
    width: '520px',
    bodyHtml: `
      <form id="nb-ch-pull-form" class="stack-sm">
        ${state.chapters.map((ch) => {
          const sn = state.subjects.find((s) => s.id === ch.subjectId)?.name || '';
          return `
            <label class="row" style="padding:7px 10px;border:1px solid var(--border);border-radius:8px;cursor:pointer;">
              <input type="checkbox" name="chIds" value="${esc(ch.id)}" />
              <span><strong>${esc(sn)}</strong> · Ch ${esc(ch.chapterNumber)}: ${esc(ch.chapterName)}</span>
            </label>
          `;
        }).join('')}
      </form>
    `,
    footerHtml: `
      <button class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="nb-ch-pull-form" class="btn btn-primary">Import Selected</button>
    `,
    onMount(root, close) {
      root.querySelector('#nb-ch-pull-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const ids = new Set(new FormData(e.target).getAll('chIds'));
        let count = 0;
        store.update((draft) => {
          for (const ch of draft.chapters) {
            if (!ids.has(ch.id)) continue;
            draft.notebooks.sources.unshift({
              id: uid('src'),
              subjectId: ch.subjectId,
              title: `Ch ${ch.chapterNumber}: ${ch.chapterName} (${ch.bookName})`,
              type: 'SYLLABUS',
              content: `Book: ${ch.bookName}\nChapter ${ch.chapterNumber}: ${ch.chapterName}\nTotal Topics: ${ch.totalTopics}\nImportant Questions:\n${ch.importantQuestions || 'None listed'}\nNotes:\n${ch.notes || ''}`,
              fileBase64: '',
              mimeType: '',
              selected: true,
              createdAt: new Date().toISOString(),
            });
            count++;
          }
        });
        showToast(`Imported ${count} chapter source(s)`);
        close();
      });
    },
  });
}
