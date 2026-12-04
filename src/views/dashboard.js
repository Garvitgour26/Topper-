import { store } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { renderDonutChart, renderPlannedVsActualChart, renderMonthlyHoursChart } from '../components/charts.js';
import { icon } from '../components/icons.js';
import { esc, statusBadgeClass, formatDateReadable } from '../utils.js';

export function renderDashboard(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);
  const p = state.profile;
  const isEmpty = a.totalChapters === 0 && a.planTargetsCount === 0 && a.monthlyHours === 0;

  const examCountdown = (() => {
    if (!p.examStartDate) return null;
    const diff = Math.ceil((new Date(p.examStartDate) - new Date(a.today)) / 86400000);
    return diff >= 0 ? `${diff} days left` : 'Exams started';
  })();

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Personal Academic Header -->
      <div class="card" style="background:linear-gradient(135deg,var(--green-50),var(--bg-surface));border-color:var(--green-200);">
        <div class="between">
          <div>
            <span class="badge badge-green">Topper · Class ${esc(p.className)} · ${esc(p.stream || 'Arts')} · ${esc(p.medium)} Medium · ${esc(p.session)}</span>
            <h2 style="margin:10px 0 4px;font-size:20px;">Welcome, ${esc(p.studentName || 'Student')}!</h2>
            <p class="muted" style="font-size:13px;max-width:720px;">
              Subjects (${state.subjects.length}): <strong>${esc(state.subjects.map((s) => s.name).join(', '))}</strong> ·
              Books: <strong>${a.totalBooksCount}</strong> ·
              Last Updated: ${new Date(a.lastUpdatedAt).toLocaleString('en-IN')}
            </p>
          </div>
          <div class="row">
            <button class="btn btn-primary btn-sm" data-nav="masterLesson">${icon('sparkles', 15)} AI Master Lesson</button>
            <button class="btn btn-secondary btn-sm" data-nav="notebook">${icon('syllabus', 15)} NotebookLM Studio</button>
            <button class="btn btn-ghost btn-sm" data-nav="planner">${icon('planner', 15)} Study Planner</button>
          </div>
        </div>
      </div>

      ${isEmpty ? `
        <div class="card">
          <div class="between">
            <div>
              <h3 class="card-title">Ready to Start Your Board Preparation</h3>
              <p class="card-sub">View or verify your official RBSE syllabus, generate an AI Master Lesson, or launch your 7/15/30-day planner.</p>
            </div>
            <div class="row">
              <button class="btn btn-primary btn-sm" data-nav="syllabus">Open Official Syllabus</button>
              <button class="btn btn-secondary btn-sm" data-nav="onboarding">Update Stream & Subjects</button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- KPI Summary -->
      <div class="grid-kpi">
        <div class="kpi-card kpi-accent">
          <div class="kpi-label">Overall Syllabus Completion</div>
          <div class="kpi-value">${a.overallCompletionPct}%</div>
          <div class="kpi-hint">${a.completedChapters} done · ${a.remainingChapters} pending (${a.topicCompletionPct}% topics)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Daily Target Completion</div>
          <div class="kpi-value">${a.dailyTargetCompletionPct}%</div>
          <div class="kpi-hint">${a.combinedDailyDone} / ${a.combinedDailyTotal} targets today</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Study Plan Progress</div>
          <div class="kpi-value">${a.planPct}%</div>
          <div class="kpi-hint">${a.planCompleted} done · ${a.planPending} pending targets</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Revision Completion (R1–R4)</div>
          <div class="kpi-value">${a.revisionCompletionPct}%</div>
          <div class="kpi-hint">${a.revisedChaptersCount} chapters revised</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Study Hours (Today / Week)</div>
          <div class="kpi-value">${a.todayActualHours}h <span style="font-size:15px;font-weight:600;color:var(--text-muted)">/ ${a.todayPlannedHours}h</span></div>
          <div class="kpi-hint">${a.weeklyHours}h this wk (prev: ${a.prevWeekHours}h)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Study Streak & Goal</div>
          <div class="kpi-value">${a.streak}d <span style="font-size:14px;color:var(--green-700)">${icon('flame', 18)}</span></div>
          <div class="kpi-hint">${examCountdown || `Goal ${p.targetPercentage || 85}%+`}</div>
        </div>
      </div>

      <!-- Charts Row -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Subject-wise & Book-wise Progress</h3>
              <p class="card-sub">Calculated strictly from chapters marked Completed</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="progress">Book Tracker</button>
          </div>
          <div class="stack-md">
            ${a.subjectStats.map((s) => `
              <div>
                <div class="between" style="margin-bottom:5px;">
                  <span style="font-weight:600;font-size:13px;">${esc(s.subject.name)} <span class="muted">(${s.books.length} book${s.books.length === 1 ? '' : 's'})</span></span>
                  <span class="muted">${s.completed}/${s.total} chapters (${s.pct}%)</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${s.pct}%;background:${esc(s.subject.color || '#16a34a')}"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Preparation Snapshot</h3>
              <p class="card-sub">Syllabus, Plans, Revisions (R1–R4) & Master Lessons</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="revisions">Revisions & Tests</button>
          </div>
          <div class="row" style="justify-content:space-around;padding:6px 0;">
            ${renderDonutChart(a.overallCompletionPct, 'Syllabus', `${a.completedChapters}/${a.totalChapters} Chapters`)}
            ${renderDonutChart(a.planPct, 'Study Plan', `${a.planCompleted}/${a.planTargetsCount} Targets`)}
            <div class="stack-sm" style="min-width:170px;">
              <div class="between"><span class="muted">R1–R4 Done</span><strong>${a.revCounts.r1}/${a.revCounts.r2}/${a.revCounts.r3}/${a.revCounts.r4}</strong></div>
              <div class="between"><span class="muted">Master Lessons</span><strong>${state.masterLessons?.length || 0}</strong></div>
              <div class="between"><span class="muted">NotebookLM Sources</span><strong>${state.notebooks?.sources?.length || 0}</strong></div>
              <div class="between"><span class="muted">Avg Test Score</span><strong>${a.avgTestScore !== null ? `${a.avgTestScore}%` : '—'}</strong></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Study Hours Graphs -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Weekly Planned vs Actual Study Hours</h3>
              <p class="card-sub">Last 7 days comparison (${a.weeklyHours}h vs ${a.prevWeekHours}h prev week)</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="routine">Open Routine</button>
          </div>
          ${renderPlannedVsActualChart(a.weeklySeries)}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Monthly Study Performance</h3>
              <p class="card-sub">Daily actual hours over the last 30 days (${a.monthlyHours}h total)</p>
            </div>
          </div>
          ${renderMonthlyHoursChart(a.monthlySeries)}
        </div>
      </div>

      <!-- Today's Targets & Saved AI Insights -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Today's Study Targets (${formatDateReadable(a.today)})</h3>
              <p class="card-sub">From your active study plan</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="planner">Study Planner</button>
          </div>
          ${a.todayPlanTargets.length === 0 ? `
            <div class="empty-mini">
              No study plan targets scheduled for today.
              <div class="mt-1"><button class="btn btn-secondary btn-sm" data-nav="planner">Set Up Study Plan</button></div>
            </div>
          ` : `
            <div class="stack-sm">
              ${a.todayPlanTargets.map((t) => `
                <label class="between" style="padding:9px 12px;border:1px solid var(--border);border-radius:9px;cursor:pointer;background:${t.completed ? 'var(--green-50)' : 'var(--bg-surface)'}">
                  <span class="row">
                    <input type="checkbox" class="dash-toggle-target" data-plan-id="${esc(a.activePlan.id)}" data-target-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} />
                    <span>
                      <strong style="${t.completed ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(t.subjectName)}</strong>
                      <span style="color:var(--text-secondary)"> — ${esc(t.title)}</span>
                    </span>
                  </span>
                  <span class="badge ${t.completed ? 'badge-green' : 'badge-gray'}">${t.completed ? 'Done' : 'Pending'}</span>
                </label>
              `).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Saved AI Insights & Weak Areas</h3>
              <p class="card-sub">AI recommendations & chapters needing revision</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="assistant">${icon('sparkles', 14)} AI Prompt</button>
          </div>
          ${(state.savedAIResults || []).length > 0 ? `
            <div class="stack-sm">
              ${state.savedAIResults.slice(0, 3).map((sr) => `
                <div style="padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--bg-canvas);">
                  <div class="between">
                    <strong style="font-size:12.5px;">"${esc(sr.prompt.slice(0, 58))}${sr.prompt.length > 58 ? '…' : ''}"</strong>
                    <span class="badge badge-blue">AI Insight</span>
                  </div>
                  <div class="muted mt-1">${esc((sr.importantFindings?.[0] || sr.analysis || '').slice(0, 120))}…</div>
                </div>
              `).join('')}
            </div>
          ` : a.chaptersNeedingRevision.length > 0 ? `
            <div class="stack-sm">
              ${a.chaptersNeedingRevision.slice(0, 5).map((item) => {
                const subj = state.subjects.find((s) => s.id === item.chapter.subjectId);
                return `
                  <div class="between" style="padding:8px 12px;border:1px solid var(--border);border-radius:9px;">
                    <div>
                      <div style="font-weight:600;font-size:13px;">${esc(subj?.name || '')} · Ch ${esc(item.chapter.chapterNumber)}: ${esc(item.chapter.chapterName)}</div>
                      <div class="muted">${esc(item.reasons.join(' · '))}</div>
                    </div>
                    <span class="badge ${statusBadgeClass(item.chapter.status)}">${esc(item.chapter.status)}</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<div class="empty-mini">Generate an AI Master Lesson or run a Custom AI Prompt to pin study insights here.</div>`}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  container.querySelectorAll('.dash-toggle-target').forEach((cb) => {
    cb.addEventListener('change', () => {
      const { planId, targetId } = cb.dataset;
      store.update((draft) => {
        const plan = draft.studyPlans.find((p) => p.id === planId);
        const target = plan?.targets.find((t) => t.id === targetId);
        if (target) {
          target.completed = cb.checked;
          target.completedAt = cb.checked ? new Date().toISOString() : null;
        }
      });
    });
  });
}
