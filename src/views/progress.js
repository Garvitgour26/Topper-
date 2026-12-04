import { store } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { icon } from '../components/icons.js';
import { esc, statusBadgeClass } from '../utils.js';

export function renderProgress(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);

  container.innerHTML = `
    <div class="stack-lg">
      <!-- 5 Required Book & Chapter KPIs -->
      <div class="grid-kpi">
        <div class="kpi-card kpi-accent">
          <div class="kpi-label">Total Chapters Studied</div>
          <div class="kpi-value">${a.completedChapters}</div>
          <div class="kpi-hint">${a.overallCompletionPct}% of ${a.totalChapters} total chapters</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Chapters Remaining</div>
          <div class="kpi-value">${a.remainingChapters}</div>
          <div class="kpi-hint">${a.studyingChapters} currently studying</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Chapters Revised</div>
          <div class="kpi-value">${a.revisedChaptersCount}</div>
          <div class="kpi-hint">R1: ${a.revCounts.r1} · R2: ${a.revCounts.r2} · R3: ${a.revCounts.r3} · R4: ${a.revCounts.r4}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Difficult Chapters</div>
          <div class="kpi-value" style="color:var(--red-600);">${a.difficultChaptersList.length}</div>
          <div class="kpi-hint">Marked as Difficult Chapter</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Need More Practice</div>
          <div class="kpi-value" style="color:var(--amber-700);">${a.chaptersNeedingPractice.length}</div>
          <div class="kpi-hint">Low test score, revision, or flagged</div>
        </div>
      </div>

      ${a.totalChapters === 0 ? `
        <div class="empty-box">
          <h3>No Books or Chapters Added Yet</h3>
          <p>Add your Class 12 RBSE textbooks and chapters in the Syllabus section to see book-by-book progress bars here.</p>
          <button class="btn btn-primary" id="prog-go-syllabus">${icon('plus', 16)} Add Syllabus Chapters</button>
        </div>
      ` : `
        <!-- Subject & Book Progress Cards -->
        <div class="stack-md">
          ${a.subjectStats.map((s) => `
            <div class="card">
              <div class="between mb-2">
                <div>
                  <h3 class="card-title" style="font-size:16px;">${esc(s.subject.name)}</h3>
                  <p class="card-sub">Total Chapters: ${s.total} · Completed: ${s.completed} · Pending: ${s.pending}</p>
                </div>
                <span class="badge badge-green" style="font-size:13px;padding:5px 12px;">${s.pct}% Complete</span>
              </div>

              <div class="progress-track" style="height:10px;margin-bottom:16px;">
                <div class="progress-fill" style="width:${s.pct}%;background:${esc(s.subject.color || '#16a34a')}"></div>
              </div>

              ${s.books.length === 0 ? '<div class="muted">No chapters entered for this subject yet.</div>' : `
                <div class="grid-2">
                  ${s.books.map((book) => `
                    <div style="padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--bg-canvas);">
                      <div class="between">
                        <strong style="font-size:13.5px;">${esc(book.bookName)}</strong>
                        <span class="badge badge-gray">${book.completed}/${book.total} (${book.pct}%)</span>
                      </div>
                      <div class="muted mt-1">Completed: ${book.completed} · Pending: ${book.pending}</div>
                      <div class="progress-track mt-1" style="height:7px;">
                        <div class="progress-fill" style="width:${book.pct}%"></div>
                      </div>
                      <div class="stack-sm mt-2" style="gap:5px;max-height:150px;overflow-y:auto;">
                        ${book.chapters.map((ch) => `
                          <div class="between" style="font-size:12px;padding:4px 6px;background:var(--bg-surface);border-radius:6px;border:1px solid var(--border);">
                            <span>Ch ${esc(ch.chapterNumber)}: ${esc(ch.chapterName)}</span>
                            <span class="badge ${statusBadgeClass(ch.status)}">${esc(ch.status)}</span>
                          </div>
                        `).join('')}
                      </div>
                    </div>
                  `).join('')}
                </div>
              `}
            </div>
          `).join('')}
        </div>

        <!-- Difficult & Practice Lists -->
        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Difficult Chapters (${a.difficultChaptersList.length})</h3>
                <p class="card-sub">Focus here with AI Assistant explanations</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="prog-go-assistant">${icon('sparkles', 14)} Explain with AI</button>
            </div>
            ${a.difficultChaptersList.length === 0 ? '<div class="empty-mini">No chapters marked difficult.</div>' : `
              <div class="stack-sm">
                ${a.difficultChaptersList.map((ch) => {
                  const sn = state.subjects.find((s) => s.id === ch.subjectId)?.name || '';
                  return `<div class="between" style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
                    <span><strong>${esc(sn)}</strong> · Ch ${esc(ch.chapterNumber)}: ${esc(ch.chapterName)}</span>
                    <span class="badge badge-red">Difficult</span>
                  </div>`;
                }).join('')}
              </div>
            `}
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Chapters Requiring More Practice (${a.chaptersNeedingPractice.length})</h3>
                <p class="card-sub">Flagged chapters & chapters with test scores under 65%</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="prog-go-tests">Open Tests</button>
            </div>
            ${a.chaptersNeedingPractice.length === 0 ? '<div class="empty-mini">All practiced chapters are in good standing.</div>' : `
              <div class="stack-sm">
                ${a.chaptersNeedingPractice.map((item) => {
                  const sn = state.subjects.find((s) => s.id === item.chapter.subjectId)?.name || '';
                  return `<div class="between" style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
                    <span><strong>${esc(sn)}</strong> · Ch ${esc(item.chapter.chapterNumber)}: ${esc(item.chapter.chapterName)}</span>
                    <span class="badge badge-amber">${item.avgScore !== null ? `Avg ${Math.round(item.avgScore)}%` : esc(item.chapter.status)}</span>
                  </div>`;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `}
    </div>
  `;

  container.querySelector('#prog-go-syllabus')?.addEventListener('click', () => navigate('syllabus'));
  container.querySelector('#prog-go-assistant')?.addEventListener('click', () => navigate('assistant'));
  container.querySelector('#prog-go-tests')?.addEventListener('click', () => navigate('revisions'));
}
