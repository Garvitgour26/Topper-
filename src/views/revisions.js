import { store, TEST_TYPES, todayISO, uid } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { generatePracticeTestAI } from '../ai.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { esc, formatDateReadable, showToast } from '../utils.js';

let activeTab = 'revisions'; // 'revisions' | 'tests'

export function renderRevisions(container) {
  const state = store.getState();
  const a = computeAnalytics(state);

  container.innerHTML = `
    <div class="stack-lg">
      <div class="card">
        <div class="between mb-2">
          <div>
            <h2 class="card-title" style="font-size:17px;">Revision (R1–R4) & Test Management</h2>
            <p class="card-sub">Track 4 revision cycles per chapter, practice tests, and auto-detected revision priorities</p>
          </div>
          <div class="row">
            <button id="ai-practice-test-btn" class="btn btn-secondary btn-sm">${icon('sparkles', 15)} AI Practice Test</button>
            <button id="log-test-btn" class="btn btn-primary btn-sm">${icon('plus', 15)} Log / Schedule Test</button>
          </div>
        </div>

        <div class="tabs">
          <button class="tab-btn rev-tab ${activeTab === 'revisions' ? 'active' : ''}" data-tab="revisions">Revision Tracker (R1–R4)</button>
          <button class="tab-btn rev-tab ${activeTab === 'tests' ? 'active' : ''}" data-tab="tests">Tests & Practice (${state.tests.length})</button>
        </div>

        ${activeTab === 'revisions' ? renderRevisionTab(state, a) : renderTestsTab(state)}
      </div>
    </div>
  `;

  container.querySelectorAll('.rev-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderRevisions(container);
    });
  });

  container.querySelector('#log-test-btn').addEventListener('click', () => openLogTestModal(state));
  container.querySelector('#ai-practice-test-btn').addEventListener('click', () => openAIQuizGeneratorModal(state));

  // Toggle R1..R4
  container.querySelectorAll('.rev-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { chId, key } = btn.dataset;
      store.update((draft) => {
        const ch = draft.chapters.find((c) => c.id === chId);
        if (!ch) return;
        if (!ch.revisions) {
          ch.revisions = {
            r1: { done: false, date: null },
            r2: { done: false, date: null },
            r3: { done: false, date: null },
            r4: { done: false, date: null },
          };
        }
        const cur = Boolean(ch.revisions[key]?.done);
        ch.revisions[key] = {
          done: !cur,
          date: !cur ? todayISO() : null,
        };
      });
    });
  });

  // Complete or delete test
  container.querySelectorAll('.del-test-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.tests = draft.tests.filter((t) => t.id !== btn.dataset.id);
      });
      showToast('Test record removed');
    });
  });

  container.querySelectorAll('.take-test-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = state.tests.find((x) => x.id === btn.dataset.id);
      if (t) openInteractiveTestRunner(t);
    });
  });
}

function renderRevisionTab(state, a) {
  return `
    <div class="stack-lg">
      <!-- Auto-Identified Chapters Needing Revision -->
      <div style="padding:14px;border-radius:12px;background:var(--amber-50);border:1px solid #fde68a;">
        <div class="between">
          <strong style="color:var(--amber-700);">Auto-Identified Chapters Needing Revision (${a.chaptersNeedingRevision.length})</strong>
          <span class="muted">Based on chapter status, 0 revisions, elapsed days & test scores &lt; 70%</span>
        </div>
        ${a.chaptersNeedingRevision.length === 0 ? '<div class="muted mt-1">No chapters currently flagged for urgent revision.</div>' : `
          <div class="row mt-2" style="gap:8px;">
            ${a.chaptersNeedingRevision.slice(0, 8).map((r) => {
              const sn = state.subjects.find((s) => s.id === r.chapter.subjectId)?.name || '';
              return `<span class="badge badge-amber">${esc(sn)} Ch ${esc(r.chapter.chapterNumber)}: ${esc(r.chapter.chapterName)} (${esc(r.reasons[0])})</span>`;
            }).join('')}
          </div>
        `}
      </div>

      ${state.chapters.length === 0 ? '<div class="empty-mini">Add chapters in the Syllabus section to track First, Second, Third, and Fourth Revisions here.</div>' : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Subject & Chapter</th>
                <th>Status</th>
                <th>1st Rev</th>
                <th>2nd Rev</th>
                <th>3rd Rev</th>
                <th>4th Rev</th>
              </tr>
            </thead>
            <tbody>
              ${state.chapters.map((ch) => {
                const sn = state.subjects.find((s) => s.id === ch.subjectId)?.name || '';
                const revs = ch.revisions || {};
                return `
                  <tr>
                    <td>
                      <div style="font-weight:600;">${esc(sn)} · Ch ${esc(ch.chapterNumber)}: ${esc(ch.chapterName)}</div>
                      <div class="muted">${esc(ch.bookName || '')}</div>
                    </td>
                    <td><span class="badge badge-gray">${esc(ch.status)}</span></td>
                    ${['r1', 'r2', 'r3', 'r4'].map((k, idx) => {
                      const done = Boolean(revs[k]?.done);
                      const dt = revs[k]?.date;
                      return `
                        <td>
                          <button class="rev-btn rev-toggle ${done ? 'done' : ''}" data-ch-id="${esc(ch.id)}" data-key="${k}" title="${dt ? `Revised on ${dt}` : 'Mark revised'}">
                            ${done ? `✓ R${idx + 1}` : `R${idx + 1}`}
                          </button>
                          ${dt ? `<div class="muted" style="font-size:10px;margin-top:2px;">${esc(dt)}</div>` : ''}
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderTestsTab(state) {
  if (!state.tests.length) {
    return '<div class="empty-mini">No tests logged or scheduled yet. Use "AI Practice Test" to generate an interactive MCQ/Subjective test or "Log / Schedule Test" to record scores.</div>';
  }
  const sorted = [...state.tests].sort((a, b) => (b.date || b.scheduledDate || '').localeCompare(a.date || a.scheduledDate || ''));

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Test Title</th>
            <th>Type</th>
            <th>Subject</th>
            <th>Date</th>
            <th>Score</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((t) => {
            const sn = state.subjects.find((s) => s.id === t.subjectId)?.name || 'All';
            const pct = t.status === 'completed' && t.totalMarks > 0 ? Math.round((t.scoredMarks / t.totalMarks) * 100) : null;
            return `
              <tr>
                <td><strong>${esc(t.title)}</strong></td>
                <td><span class="badge badge-gray">${esc(t.type)}</span></td>
                <td>${esc(sn)}</td>
                <td>${formatDateReadable(t.status === 'scheduled' ? t.scheduledDate : t.date)}</td>
                <td>
                  ${t.status === 'scheduled'
                    ? '<span class="badge badge-blue">Scheduled</span>'
                    : `<span class="badge ${pct >= 85 ? 'badge-green' : pct >= 65 ? 'badge-amber' : 'badge-red'}">${t.scoredMarks}/${t.totalMarks} (${pct}%)</span>`}
                </td>
                <td>
                  <div class="row" style="gap:6px;">
                    ${Array.isArray(t.questions) && t.questions.length ? `<button class="btn btn-secondary btn-sm take-test-btn" data-id="${esc(t.id)}">Open Quiz</button>` : ''}
                    <button class="btn btn-danger btn-sm del-test-btn" data-id="${esc(t.id)}">${icon('trash', 13)}</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function openLogTestModal(state) {
  openModal({
    title: 'Log Completed or Schedule Upcoming Test',
    width: '540px',
    bodyHtml: `
      <form id="log-test-form" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Test Title</label>
          <input name="title" class="input" placeholder="e.g. Geography Unit 1 Mock Test" required />
        </div>
        <div class="form-group">
          <label class="form-label">Practice / Test Type</label>
          <select name="type" class="select">
            ${TEST_TYPES.map((tp) => `<option value="${esc(tp)}">${esc(tp)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Status</label>
          <select name="status" id="test-status-sel" class="select">
            <option value="completed">Completed (Record Score)</option>
            <option value="scheduled">Upcoming Scheduled Test</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Subject</label>
          <select name="subjectId" class="select">
            ${state.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Chapter (optional)</label>
          <select name="chapterId" class="select">
            <option value="">Full Subject / Multiple</option>
            ${state.chapters.map((c) => `<option value="${esc(c.id)}">Ch ${esc(c.chapterNumber)}: ${esc(c.chapterName)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Test Date</label>
          <input name="date" type="date" class="input" value="${todayISO()}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Total Marks</label>
          <input name="totalMarks" type="number" min="1" class="input" value="20" required />
        </div>
        <div class="form-group" id="scored-marks-group">
          <label class="form-label">Scored Marks</label>
          <input name="scoredMarks" type="number" min="0" class="input" value="0" />
        </div>
        <div class="form-group full">
          <label class="form-label">Notes / Weak Topics Found</label>
          <textarea name="notes" class="textarea" placeholder="Topics to revise after this test..."></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="log-test-form" class="btn btn-primary">Save Test</button>
    `,
    onMount(root, close) {
      root.querySelector('#test-status-sel').addEventListener('change', (e) => {
        root.querySelector('#scored-marks-group').style.display = e.target.value === 'scheduled' ? 'none' : 'flex';
      });
      root.querySelector('#log-test-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const status = fd.get('status');
        const dateVal = String(fd.get('date'));
        store.update((draft) => {
          draft.tests.unshift({
            id: uid('test'),
            title: String(fd.get('title')).trim(),
            type: fd.get('type'),
            subjectId: fd.get('subjectId'),
            chapterId: fd.get('chapterId') || null,
            status,
            date: status === 'completed' ? dateVal : null,
            scheduledDate: status === 'scheduled' ? dateVal : null,
            totalMarks: Number(fd.get('totalMarks') || 20),
            scoredMarks: status === 'completed' ? Number(fd.get('scoredMarks') || 0) : 0,
            questions: [],
            notes: String(fd.get('notes') || '').trim(),
            createdAt: new Date().toISOString(),
          });
        });
        showToast(status === 'scheduled' ? 'Test scheduled' : 'Test score logged');
        close();
      });
    },
  });
}

function openAIQuizGeneratorModal(state) {
  openModal({
    title: 'Generate RBSE Practice Test with AI',
    width: '520px',
    bodyHtml: `
      <form id="ai-quiz-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Subject</label>
          <select name="subjectId" class="select">
            ${state.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Test Mode</label>
          <select name="testType" class="select">
            <option value="MCQ Practice">MCQ Practice</option>
            <option value="Short-Answer Practice">Short-Answer Practice</option>
            <option value="Long-Answer Practice">Long-Answer Practice</option>
            <option value="PYQ Practice">Previous Year Question (PYQ) Practice</option>
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Chapter / Topic Scope</label>
          <input name="chapterName" class="input" placeholder="e.g. Chapter 1: Human Geography or Full Book 1" required />
        </div>
        <div class="form-group">
          <label class="form-label">Number of Questions</label>
          <select name="count" class="select">
            <option value="5">5 Questions</option>
            <option value="10">10 Questions</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="ai-quiz-form" class="btn btn-primary">Generate & Start Test</button>
    `,
    onMount(root, close) {
      root.querySelector('#ai-quiz-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const subjectId = fd.get('subjectId');
        const subj = state.subjects.find((s) => s.id === subjectId);
        const testType = fd.get('testType');
        const chapterName = String(fd.get('chapterName')).trim();
        const count = Number(fd.get('count') || 5);
        const btn = root.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Generating questions...';
        try {
          const generated = await generatePracticeTestAI(state, {
            subjectName: subj?.name || 'Geography',
            chapterName,
            testType,
            count,
          });
          const totalMarks = generated.questions.reduce((acc, q) => acc + Number(q.marks || 1), 0);
          const testObj = {
            id: uid('test'),
            title: generated.title || `${subj?.name} - ${chapterName}`,
            type: testType,
            subjectId,
            chapterId: null,
            status: 'scheduled',
            date: todayISO(),
            scheduledDate: todayISO(),
            totalMarks,
            scoredMarks: 0,
            questions: generated.questions,
            notes: '',
            createdAt: new Date().toISOString(),
          };
          store.update((draft) => {
            draft.tests.unshift(testObj);
          });
          close();
          openInteractiveTestRunner(testObj);
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = 'Generate & Start Test';
        }
      });
    },
  });
}

function openInteractiveTestRunner(test) {
  openModal({
    title: test.title,
    width: '720px',
    bodyHtml: `
      <form id="quiz-runner-form" class="stack-md">
        ${test.questions.map((q, idx) => `
          <div style="padding:14px;border:1px solid var(--border);border-radius:10px;">
            <div class="between mb-2">
              <strong>Q${idx + 1}. ${esc(q.question)}</strong>
              <span class="badge badge-gray">${q.marks || 1} mark(s)</span>
            </div>
            ${q.kind === 'mcq' && Array.isArray(q.options) && q.options.length ? `
              <div class="stack-sm">
                ${q.options.map((opt, oIdx) => `
                  <label class="row" style="cursor:pointer;">
                    <input type="radio" name="q_${idx}" value="${oIdx}" />
                    <span>${esc(opt)}</span>
                  </label>
                `).join('')}
              </div>
            ` : `
              <textarea name="sub_${idx}" class="textarea" placeholder="Write your answer according to RBSE marking scheme..."></textarea>
            `}
            <div class="quiz-feedback hidden mt-2" data-q="${idx}" style="padding:10px;border-radius:8px;background:var(--green-50);font-size:12.5px;"></div>
          </div>
        `).join('')}
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Close</button>
      <button type="submit" form="quiz-runner-form" class="btn btn-primary">Submit & Check Answers</button>
    `,
    onMount(root) {
      root.querySelector('#quiz-runner-form').addEventListener('submit', (e) => {
        e.preventDefault();
        let scored = 0;
        let total = 0;
        test.questions.forEach((q, idx) => {
          const marks = Number(q.marks || 1);
          total += marks;
          const fb = root.querySelector(`.quiz-feedback[data-q="${idx}"]`);
          fb.classList.remove('hidden');

          if (q.kind === 'mcq') {
            const chosen = root.querySelector(`input[name="q_${idx}"]:checked`);
            const chosenIdx = chosen ? Number(chosen.value) : -1;
            const correct = chosenIdx === Number(q.correctIndex);
            if (correct) scored += marks;
            fb.style.background = correct ? 'var(--green-50)' : 'var(--red-50)';
            fb.innerHTML = `<strong>${correct ? 'Correct!' : 'Incorrect.'}</strong> Correct Answer: <strong>${esc(q.options?.[q.correctIndex] || '')}</strong><br/>${esc(q.explanation || q.modelAnswer || '')}`;
          } else {
            // Self-evaluated subjective question: award marks if written, display RBSE model points
            const ans = root.querySelector(`textarea[name="sub_${idx}"]`)?.value?.trim() || '';
            if (ans.length > 15) scored += marks;
            fb.innerHTML = `<strong>RBSE Marking Scheme Key Points:</strong><br/>${esc(q.modelAnswer || q.explanation || '')}`;
          }
        });

        store.update((draft) => {
          const target = draft.tests.find((t) => t.id === test.id);
          if (target) {
            target.status = 'completed';
            target.date = todayISO();
            target.totalMarks = total;
            target.scoredMarks = scored;
          }
        });
        showToast(`Test checked: ${scored}/${total} marks saved!`);
      });
    },
  });
}
