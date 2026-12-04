import { store, uid } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { generateMasterLessonAI } from '../ai.js';
import { icon } from '../components/icons.js';
import { esc, renderMarkdownLite, showToast } from '../utils.js';

let selectedSubjectId = '';
let selectedChapterId = '';
let activeLessonId = null;
let activeSectionTab = 'analysis'; // 'analysis' | 'notes' | 'questions' | 'mcqs' | 'pyq'

export function renderMasterLesson(container) {
  const state = store.getState();
  const a = computeAnalytics(state);
  if (!selectedSubjectId && state.subjects[0]) selectedSubjectId = state.subjects[0].id;

  const subjectChapters = state.chapters.filter((c) => !selectedSubjectId || c.subjectId === selectedSubjectId);
  const lessons = state.masterLessons || [];
  const currentLesson = lessons.find((l) => l.id === activeLessonId) || lessons[0] || null;

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Single-Prompt Generator Card -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title" style="font-size:18px;">AI Master Lesson Generator</h2>
            <p class="card-sub">
              Give ONE topic or chapter prompt — AI generates Complete Chapter Analysis, RBSE Important Topics, Short & Long Notes, 2/3/6-Mark Questions, MCQs, PYQ Analysis, Weak Topics & Exam Material automatically.
            </p>
          </div>
        </div>

        <form id="ml-form" class="stack-md">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Subject</label>
              <select id="ml-subj-select" class="select">
                ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${selectedSubjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Syllabus Chapter (optional)</label>
              <select id="ml-ch-select" class="select">
                <option value="">Custom Topic / Any Chapter</option>
                ${subjectChapters.map((c) => `<option value="${esc(c.id)}" ${selectedChapterId === c.id ? 'selected' : ''}>Ch ${esc(c.chapterNumber)}: ${esc(c.chapterName)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group full">
              <label class="form-label">Master Lesson Prompt / Chapter Topic</label>
              <div class="row">
                <input id="ml-prompt-input" class="input" style="flex:1;" placeholder="e.g. Human Geography: Nature and Scope — full RBSE board exam master lesson" required />
                <button type="submit" id="ml-generate-btn" class="btn btn-primary">${icon('sparkles', 16)} Generate Master Lesson</button>
              </div>
            </div>
          </div>
        </form>
      </div>

      <!-- Saved Lessons + Active Lesson Dossier -->
      ${currentLesson ? renderLessonViewer(state, lessons, currentLesson) : `
        <div class="empty-box">
          <h3>No Master Lessons Generated Yet</h3>
          <p>Select a subject above, enter a chapter or topic prompt, and generate a complete all-in-one RBSE board exam study package in one click.</p>
        </div>
      `}
    </div>
  `;

  container.querySelector('#ml-subj-select').addEventListener('change', (e) => {
    selectedSubjectId = e.target.value;
    selectedChapterId = '';
    renderMasterLesson(container);
  });

  container.querySelector('#ml-ch-select').addEventListener('change', (e) => {
    selectedChapterId = e.target.value;
    const ch = state.chapters.find((c) => c.id === selectedChapterId);
    if (ch) {
      const inp = container.querySelector('#ml-prompt-input');
      if (!inp.value.trim()) {
        inp.value = `Chapter ${ch.chapterNumber}: ${ch.chapterName} (${ch.bookName})`;
      }
    }
  });

  container.querySelector('#ml-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const topicPrompt = container.querySelector('#ml-prompt-input').value.trim();
    if (!topicPrompt) return;
    const subj = state.subjects.find((s) => s.id === selectedSubjectId);
    const ch = state.chapters.find((c) => c.id === selectedChapterId) || null;
    const btn = container.querySelector('#ml-generate-btn');
    btn.disabled = true;
    btn.textContent = 'Researching & Building Lesson...';

    try {
      const data = await generateMasterLessonAI(state, {
        subjectName: subj?.name || 'Subject',
        chapter: ch,
        topicPrompt,
        analytics: a,
      });

      const id = uid('ml');
      store.update((draft) => {
        draft.masterLessons.unshift({
          id,
          subjectId: selectedSubjectId,
          subjectName: subj?.name || 'Subject',
          chapterId: selectedChapterId,
          topic: topicPrompt,
          data,
          createdAt: new Date().toISOString(),
        });
      });
      activeLessonId = id;
      activeSectionTab = 'analysis';
      showToast('AI Master Lesson generated & saved!');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Generate Master Lesson';
    }
  });

  if (!currentLesson) return;

  container.querySelector('#ml-lesson-switcher')?.addEventListener('change', (e) => {
    activeLessonId = e.target.value;
    renderMasterLesson(container);
  });

  container.querySelector('#ml-delete-btn')?.addEventListener('click', () => {
    store.update((draft) => {
      draft.masterLessons = draft.masterLessons.filter((l) => l.id !== currentLesson.id);
    });
    activeLessonId = null;
    showToast('Master Lesson removed');
  });

  container.querySelectorAll('.ml-sec-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeSectionTab = btn.dataset.tab;
      renderMasterLesson(container);
    });
  });

  // Interactive MCQ check inside Master Lesson
  container.querySelector('#ml-check-mcq-btn')?.addEventListener('click', () => {
    const mcqs = currentLesson.data.mcqs || [];
    let score = 0;
    mcqs.forEach((q, idx) => {
      const checked = container.querySelector(`input[name="ml_mcq_${idx}"]:checked`);
      const fb = container.querySelector(`.ml-mcq-fb[data-idx="${idx}"]`);
      const chosen = checked ? Number(checked.value) : -1;
      const ok = chosen === Number(q.correctIndex);
      if (ok) score++;
      fb.classList.remove('hidden');
      fb.style.background = ok ? 'var(--green-50)' : 'var(--red-50)';
      fb.innerHTML = `<strong>${ok ? 'Correct!' : 'Incorrect.'}</strong> Answer: <strong>${esc(q.options?.[q.correctIndex] || '')}</strong> — ${esc(q.explanation || '')}`;
    });
    showToast(`MCQ Score: ${score}/${mcqs.length}`);
  });
}

function renderLessonViewer(state, lessons, lesson) {
  const d = lesson.data || {};
  return `
    <div class="card">
      <div class="between mb-2">
        <div>
          <span class="badge badge-green">${esc(lesson.subjectName)}</span>
          <h3 class="card-title" style="font-size:17px;margin-top:6px;">${esc(d.title || lesson.topic)}</h3>
          <p class="card-sub">Saved Master Lesson · ${new Date(lesson.createdAt).toLocaleString('en-IN')}</p>
        </div>
        <div class="row">
          ${lessons.length > 1 ? `
            <select id="ml-lesson-switcher" class="select" style="width:auto;max-width:240px;">
              ${lessons.map((l) => `<option value="${esc(l.id)}" ${l.id === lesson.id ? 'selected' : ''}>${esc(l.subjectName)}: ${esc(l.data?.title || l.topic)}</option>`).join('')}
            </select>
          ` : ''}
          <button id="ml-delete-btn" class="btn btn-danger btn-sm">${icon('trash', 14)}</button>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ml-sec-tab ${activeSectionTab === 'analysis' ? 'active' : ''}" data-tab="analysis">Chapter Analysis & RBSE Topics</button>
        <button class="tab-btn ml-sec-tab ${activeSectionTab === 'notes' ? 'active' : ''}" data-tab="notes">Short & Long Notes</button>
        <button class="tab-btn ml-sec-tab ${activeSectionTab === 'questions' ? 'active' : ''}" data-tab="questions">2 / 3 / 6 Mark Questions</button>
        <button class="tab-btn ml-sec-tab ${activeSectionTab === 'mcqs' ? 'active' : ''}" data-tab="mcqs">MCQs Quiz (${d.mcqs?.length || 0})</button>
        <button class="tab-btn ml-sec-tab ${activeSectionTab === 'pyq' ? 'active' : ''}" data-tab="pyq">PYQ, Weak Topics & Exam Material</button>
      </div>

      ${activeSectionTab === 'analysis' ? `
        <div class="stack-md">
          <div class="card" style="background:var(--bg-canvas);">
            <h4 style="margin:0 0 8px;">Complete Chapter Analysis</h4>
            <div style="font-size:13.5px;line-height:1.6;">${renderMarkdownLite(d.chapterAnalysis)}</div>
          </div>
          <div class="card">
            <h4 style="margin:0 0 8px;">RBSE Syllabus Important Topics</h4>
            <ul style="margin:0;padding-left:18px;">
              ${(d.rbseImportantTopics || []).map((t) => `<li style="margin-bottom:5px;">${esc(t)}</li>`).join('')}
            </ul>
          </div>
        </div>
      ` : ''}

      ${activeSectionTab === 'notes' ? `
        <div class="stack-md">
          <div class="card" style="background:var(--green-50);border-color:var(--green-200);">
            <h4 style="margin:0 0 8px;color:var(--green-800);">Short Revision Notes (Quick Recall)</h4>
            <ul style="margin:0;padding-left:18px;">
              ${(d.shortNotes || []).map((n) => `<li style="margin-bottom:5px;">${esc(n)}</li>`).join('')}
            </ul>
          </div>
          <div class="card">
            <h4 style="margin:0 0 8px;">Long Detailed Revision Notes</h4>
            <div style="font-size:13.5px;line-height:1.65;">${renderMarkdownLite(d.longNotes)}</div>
          </div>
        </div>
      ` : ''}

      ${activeSectionTab === 'questions' ? `
        <div class="stack-md">
          ${renderQGroup('2-Mark Important Board Questions', d.questions2Mark)}
          ${renderQGroup('3-Mark Important Board Questions', d.questions3Mark)}
          ${renderQGroup('6-Mark Long Answer Questions (RBSE Marking Scheme)', d.questions6Mark)}
        </div>
      ` : ''}

      ${activeSectionTab === 'mcqs' ? `
        <div class="stack-md">
          ${(d.mcqs || []).map((q, idx) => `
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;">
              <div style="font-weight:700;margin-bottom:8px;">Q${idx + 1}. ${esc(q.question)}</div>
              <div class="stack-sm">
                ${(q.options || []).map((opt, oIdx) => `
                  <label class="row" style="cursor:pointer;">
                    <input type="radio" name="ml_mcq_${idx}" value="${oIdx}" />
                    <span>${esc(opt)}</span>
                  </label>
                `).join('')}
              </div>
              <div class="ml-mcq-fb hidden mt-2" data-idx="${idx}" style="padding:8px 10px;border-radius:8px;font-size:12.5px;"></div>
            </div>
          `).join('')}
          ${(d.mcqs || []).length ? `<button id="ml-check-mcq-btn" class="btn btn-primary" style="align-self:flex-start;">Check MCQ Answers</button>` : '<div class="empty-mini">No MCQs generated.</div>'}
        </div>
      ` : ''}

      ${activeSectionTab === 'pyq' ? `
        <div class="stack-md">
          <div class="card">
            <h4 style="margin:0 0 8px;">Previous Year Questions (PYQ) Analysis</h4>
            <div style="font-size:13.5px;line-height:1.6;">${renderMarkdownLite(d.pyqAnalysis)}</div>
          </div>
          <div class="card" style="background:var(--amber-50);border-color:#fde68a;">
            <h4 style="margin:0 0 8px;color:var(--amber-700);">Weak Topics & Common Exam Traps</h4>
            <ul style="margin:0;padding-left:18px;">
              ${(d.weakTopicsAndTraps || []).map((w) => `<li style="margin-bottom:5px;">${esc(w)}</li>`).join('')}
            </ul>
          </div>
          <div class="card">
            <h4 style="margin:0 0 8px;">Exam-Oriented Study Material & Presentation Tips</h4>
            <div style="font-size:13.5px;line-height:1.6;">${renderMarkdownLite(d.examStudyMaterial)}</div>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderQGroup(title, list) {
  return `
    <div class="card">
      <h4 style="margin:0 0 10px;">${esc(title)}</h4>
      ${!list?.length ? '<div class="muted">No questions generated for this section.</div>' : `
        <div class="stack-sm">
          ${list.map((item, i) => `
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--bg-canvas);">
              <div style="font-weight:700;">Q${i + 1}. ${esc(item.question)}</div>
              <div style="margin-top:6px;color:var(--text-secondary);font-size:13px;">${renderMarkdownLite(item.answer)}</div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}
