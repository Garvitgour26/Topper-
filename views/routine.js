import { store, todayISO, uid } from '../store.js';
import { icon } from '../components/icons.js';
import { esc, formatMinutes, formatSecondsHMS, showToast } from '../utils.js';

let selectedDate = todayISO();

// Global persistent stopwatch state so switching pages keeps timer running
export const studyTimer = {
  running: false,
  elapsedSeconds: 0,
  startedAtMs: null,
  subjectId: '',
  chapterId: '',
  customChapterName: '',
  intervalId: null,
};

export function getTimerSeconds() {
  if (!studyTimer.running || !studyTimer.startedAtMs) return studyTimer.elapsedSeconds;
  return studyTimer.elapsedSeconds + Math.floor((Date.now() - studyTimer.startedAtMs) / 1000);
}

export function renderRoutine(container) {
  const state = store.getState();
  const log = store.getDailyLog(selectedDate);
  if (!studyTimer.subjectId && state.subjects[0]) {
    studyTimer.subjectId = state.subjects[0].id;
  }

  const plannedMin = Math.round(Number(log.plannedHours || 0) * 60);
  const actualBySubj = {};
  let totalActualMin = 0;
  for (const s of log.sessions || []) {
    const mins = Number(s.minutes || 0);
    totalActualMin += mins;
    actualBySubj[s.subjectId] = (actualBySubj[s.subjectId] || 0) + mins;
  }

  const completedGoals = (log.goals || []).filter((g) => g.completed).length;
  const pendingGoals = (log.goals || []).length - completedGoals;
  const comparisonPct = plannedMin > 0 ? Math.min(100, Math.round((totalActualMin / plannedMin) * 100)) : 0;

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Top Routine Controls & Live Timer -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title" style="font-size:17px;">Daily Routine & Time Comparison</h2>
              <p class="card-sub">Planned vs Actual study time for ${esc(selectedDate)}</p>
            </div>
            <input id="routine-date" type="date" class="input" style="width:auto;" value="${esc(selectedDate)}" />
          </div>

          <div class="grid-kpi" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:14px;">
            <div class="kpi-card" style="padding:12px;">
              <div class="kpi-label">Planned Today</div>
              <div class="kpi-value" style="font-size:20px;">${Number(log.plannedHours || 0)}h</div>
            </div>
            <div class="kpi-card" style="padding:12px;">
              <div class="kpi-label">Actual Studied</div>
              <div class="kpi-value" style="font-size:20px;color:var(--green-700);">${formatMinutes(totalActualMin)}</div>
            </div>
            <div class="kpi-card" style="padding:12px;">
              <div class="kpi-label">Tasks Done / Pending</div>
              <div class="kpi-value" style="font-size:20px;">${completedGoals} <span style="font-size:13px;color:var(--text-muted)">/ ${pendingGoals}</span></div>
            </div>
          </div>

          <div class="between mb-2">
            <span class="muted">Planned vs Actual Progress</span>
            <strong>${comparisonPct}%</strong>
          </div>
          <div class="progress-track mb-2">
            <div class="progress-fill" style="width:${comparisonPct}%"></div>
          </div>

          <div class="form-grid mt-2">
            <div class="form-group">
              <label class="form-label">Daily Study Hours Goal</label>
              <div class="row">
                <input id="daily-hours-input" type="number" step="0.5" min="0.5" max="18" class="input" value="${Number(log.plannedHours || 6)}" />
                <button id="save-daily-hours-btn" class="btn btn-secondary btn-sm">Update</button>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Import from 30-Day Plan</label>
              <button id="pull-plan-goals-btn" class="btn btn-ghost">Pull ${esc(selectedDate)} Plan Targets</button>
            </div>
          </div>
        </div>

        <!-- Live Focus Timer + Manual Log -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Live Study Timer & Time Logger</h3>
              <p class="card-sub">Track actual study minutes by subject and chapter</p>
            </div>
          </div>

          <div class="between" style="padding:14px;background:var(--green-50);border:1px solid var(--green-200);border-radius:12px;margin-bottom:14px;">
            <div>
              <div class="muted" style="color:var(--green-800);font-weight:600;">Focus Stopwatch</div>
              <div id="routine-timer-display" style="font-size:30px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--green-800);">
                ${formatSecondsHMS(getTimerSeconds())}
              </div>
            </div>
            <div class="row">
              <button id="timer-toggle-btn" class="btn btn-primary btn-sm">
                ${studyTimer.running ? `${icon('pause', 14)} Pause` : `${icon('play', 14)} Start`}
              </button>
              <button id="timer-save-btn" class="btn btn-secondary btn-sm">Save Session</button>
              <button id="timer-reset-btn" class="btn btn-ghost btn-sm">Reset</button>
            </div>
          </div>

          <form id="manual-session-form" class="form-grid">
            <div class="form-group">
              <label class="form-label">Subject</label>
              <select id="timer-subject-select" name="subjectId" class="select">
                ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${studyTimer.subjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Chapter from Syllabus (optional)</label>
              <select id="timer-chapter-select" name="chapterId" class="select">
                <option value="">General Study</option>
                ${state.chapters.map((c) => {
                  const sn = state.subjects.find((s) => s.id === c.subjectId)?.name || '';
                  return `<option value="${esc(c.id)}" ${studyTimer.chapterId === c.id ? 'selected' : ''}>${esc(sn)} - Ch ${esc(c.chapterNumber)}: ${esc(c.chapterName)}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="form-group full">
              <label class="form-label">Or Write Chapter Name (optional)</label>
              <input id="timer-custom-chapter" name="customChapterName" class="input" placeholder="Type chapter name (e.g. Ch 1: Human Geography)" value="${esc(studyTimer.customChapterName || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">Manual Minutes</label>
              <input name="minutes" type="number" min="1" max="720" class="input" placeholder="e.g. 45" required />
            </div>
            <div class="form-group" style="justify-content:flex-end;">
              <button type="submit" class="btn btn-primary">+ Log Study Time</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Subject-wise Time Targets vs Actual -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Subject-wise Time Targets vs Actual</h3>
            <p class="card-sub">Adjust daily planned hours per subject and monitor actual progress</p>
          </div>
          <button id="save-subj-targets-btn" class="btn btn-secondary btn-sm">Save Subject Targets</button>
        </div>
        <div class="stack-md">
          ${state.subjects.map((s) => {
            const targetH = Number(log.subjectTargets?.[s.id] ?? s.dailyTargetHours ?? 1);
            const actualM = actualBySubj[s.id] || 0;
            const pct = targetH > 0 ? Math.min(100, Math.round((actualM / (targetH * 60)) * 100)) : 0;
            return `
              <div class="between" style="gap:16px;">
                <div style="min-width:150px;font-weight:600;">${esc(s.name)}</div>
                <div class="row" style="width:130px;">
                  <input type="number" step="0.5" min="0" max="12" class="input subj-target-input" data-subj-id="${esc(s.id)}" value="${targetH}" style="padding:5px 8px;width:72px;" />
                  <span class="muted">hrs</span>
                </div>
                <div style="flex:1;min-width:160px;">
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${pct}%;background:${esc(s.color || '#16a34a')}"></div>
                  </div>
                </div>
                <div style="min-width:140px;text-align:right;" class="muted">
                  <strong>${formatMinutes(actualM)}</strong> / ${targetH}h (${pct}%)
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Chapter-wise Daily Goals & Notes -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Chapter-wise Study Goals</h3>
              <p class="card-sub">Mark completed tasks and track pending goals</p>
            </div>
          </div>

          <form id="add-daily-goal-form" class="row mb-2">
            <select name="subjectId" class="select" style="max-width:150px;">
              ${state.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
            </select>
            <input name="text" class="input" style="flex:1;min-width:160px;" placeholder="e.g. Complete Ch 2 notes & map practice" required />
            <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 15)} Add</button>
          </form>

          ${(log.goals || []).length === 0 ? '<div class="empty-mini">No chapter goals added for this date yet.</div>' : `
            <div class="stack-sm">
              ${log.goals.map((g) => {
                const sn = state.subjects.find((s) => s.id === g.subjectId)?.name || 'General';
                return `
                  <div class="between" style="padding:9px 12px;border:1px solid var(--border);border-radius:9px;background:${g.completed ? 'var(--green-50)' : 'var(--bg-surface)'}">
                    <label class="row" style="cursor:pointer;flex:1;">
                      <input type="checkbox" class="goal-cb" data-id="${esc(g.id)}" ${g.completed ? 'checked' : ''} />
                      <span class="badge badge-green">${esc(sn)}</span>
                      <span style="${g.completed ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(g.text)}</span>
                    </label>
                    <button class="btn btn-danger btn-sm del-goal-btn" data-id="${esc(g.id)}">${icon('trash', 13)}</button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Personal Study Notes & Session Log</h3>
              <p class="card-sub">Write reflections, doubts, or key formulas for ${esc(selectedDate)}</p>
            </div>
          </div>
          <textarea id="daily-notes-textarea" class="textarea" style="min-height:140px;" placeholder="Write your personal study notes, doubts to ask AI assistant, or exam takeaways...">${esc(log.notes || '')}</textarea>
          <div class="between mt-2">
            <span class="muted">${(log.sessions || []).length} study session(s) logged today</span>
            <button id="save-notes-btn" class="btn btn-primary btn-sm">Save Notes</button>
          </div>
          ${(log.sessions || []).length > 0 ? `
            <div class="stack-sm mt-2">
              ${log.sessions.slice().reverse().map((sess) => {
                const sn = state.subjects.find((s) => s.id === sess.subjectId)?.name || 'Subject';
                const chObj = sess.chapterId ? state.chapters.find((c) => c.id === sess.chapterId) : null;
                const chLabel = sess.chapterName || (chObj ? `Ch ${chObj.chapterNumber}: ${chObj.chapterName}` : '');
                return `
                  <div class="between" style="padding:7px 10px;background:var(--bg-subtle);border-radius:8px;font-size:12px;">
                    <span><strong>${esc(sn)}</strong>${chLabel ? ` · ${esc(chLabel)}` : ''} · ${formatMinutes(sess.minutes)} (${esc(sess.mode || 'manual')})</span>
                    <button class="btn-link del-session-btn" data-id="${esc(sess.id)}" style="color:var(--red-600)">Remove</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  // Date change
  container.querySelector('#routine-date').addEventListener('change', (e) => {
    selectedDate = e.target.value || todayISO();
    renderRoutine(container);
  });

  // Update daily planned hours
  container.querySelector('#save-daily-hours-btn').addEventListener('click', () => {
    const hrs = Number(container.querySelector('#daily-hours-input').value || 6);
    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      draft.dailyLogs[selectedDate].plannedHours = hrs;
    });
    showToast('Daily study hour goal updated');
  });

  // Save subject targets
  container.querySelector('#save-subj-targets-btn').addEventListener('click', () => {
    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      const targets = {};
      container.querySelectorAll('.subj-target-input').forEach((inp) => {
        targets[inp.dataset.subjId] = Number(inp.value || 0);
      });
      draft.dailyLogs[selectedDate].subjectTargets = targets;
    });
    showToast('Subject time targets saved');
  });

  // Pull targets from active 30-day plan
  container.querySelector('#pull-plan-goals-btn').addEventListener('click', () => {
    const activePlan = state.studyPlans.find((p) => p.id === state.activePlanId) || state.studyPlans[0];
    if (!activePlan) {
      showToast('No 30-day study plan found', 'error');
      return;
    }
    const dayTargets = activePlan.targets.filter((t) => t.date === selectedDate);
    if (!dayTargets.length) {
      showToast(`No 30-day plan targets found for ${selectedDate}`, 'error');
      return;
    }
    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      const existingTexts = new Set(draft.dailyLogs[selectedDate].goals.map((g) => g.text));
      for (const t of dayTargets) {
        if (!existingTexts.has(t.title)) {
          draft.dailyLogs[selectedDate].goals.push({
            id: uid('goal'),
            subjectId: t.subjectId || state.subjects[0]?.id,
            chapterId: '',
            text: t.title,
            plannedMinutes: 60,
            actualMinutes: 0,
            completed: Boolean(t.completed),
          });
        }
      }
    });
    showToast(`Imported ${dayTargets.length} goal(s) from 30-day plan`);
  });

  // Timer controls
  container.querySelector('#timer-subject-select').addEventListener('change', (e) => {
    studyTimer.subjectId = e.target.value;
  });
  container.querySelector('#timer-chapter-select').addEventListener('change', (e) => {
    studyTimer.chapterId = e.target.value;
  });
  container.querySelector('#timer-custom-chapter').addEventListener('input', (e) => {
    studyTimer.customChapterName = e.target.value;
  });

  container.querySelector('#timer-toggle-btn').addEventListener('click', () => {
    if (studyTimer.running) {
      studyTimer.elapsedSeconds = getTimerSeconds();
      studyTimer.running = false;
      studyTimer.startedAtMs = null;
    } else {
      studyTimer.running = true;
      studyTimer.startedAtMs = Date.now();
    }
    renderRoutine(container);
  });

  container.querySelector('#timer-reset-btn').addEventListener('click', () => {
    studyTimer.running = false;
    studyTimer.elapsedSeconds = 0;
    studyTimer.startedAtMs = null;
    renderRoutine(container);
  });

  container.querySelector('#timer-save-btn').addEventListener('click', () => {
    const secs = getTimerSeconds();
    const mins = Math.max(1, Math.round(secs / 60));
    if (secs < 10) {
      showToast('Run the timer for at least 10 seconds before saving', 'error');
      return;
    }
    const subjId = studyTimer.subjectId || state.subjects[0]?.id;
    const chId = studyTimer.chapterId || '';
    const customName = (studyTimer.customChapterName || '').trim();
    studyTimer.running = false;
    studyTimer.elapsedSeconds = 0;
    studyTimer.startedAtMs = null;
    studyTimer.customChapterName = '';

    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      draft.dailyLogs[selectedDate].sessions.push({
        id: uid('sess'),
        subjectId: subjId,
        chapterId: chId,
        chapterName: customName,
        minutes: mins,
        startedAt: new Date().toISOString(),
        mode: 'timer',
      });
      if (chId) {
        const ch = draft.chapters.find((c) => c.id === chId);
        if (ch) ch.lastStudiedAt = new Date().toISOString();
      }
    });
    showToast(`Saved ${mins} minute(s) study session`);
  });

  // Manual log form
  container.querySelector('#manual-session-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const subjId = fd.get('subjectId');
    const chId = fd.get('chapterId') || '';
    const customName = String(fd.get('customChapterName') || '').trim();
    const minutes = Number(fd.get('minutes') || 0);
    if (minutes <= 0) return;
    studyTimer.customChapterName = '';

    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      draft.dailyLogs[selectedDate].sessions.push({
        id: uid('sess'),
        subjectId: subjId,
        chapterId: chId,
        chapterName: customName,
        minutes,
        startedAt: new Date().toISOString(),
        mode: 'manual',
      });
      if (chId) {
        const ch = draft.chapters.find((c) => c.id === chId);
        if (ch) ch.lastStudiedAt = new Date().toISOString();
      }
    });
    showToast(`Logged ${minutes} minute(s)`);
  });

  // Add daily goal
  container.querySelector('#add-daily-goal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      draft.dailyLogs[selectedDate].goals.push({
        id: uid('goal'),
        subjectId: fd.get('subjectId'),
        chapterId: '',
        text: String(fd.get('text') || '').trim(),
        plannedMinutes: 60,
        actualMinutes: 0,
        completed: false,
      });
    });
    showToast('Daily goal added');
  });

  container.querySelectorAll('.goal-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      store.update((draft) => {
        const g = draft.dailyLogs[selectedDate]?.goals.find((x) => x.id === cb.dataset.id);
        if (g) g.completed = cb.checked;
      });
    });
  });

  container.querySelectorAll('.del-goal-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        if (draft.dailyLogs[selectedDate]) {
          draft.dailyLogs[selectedDate].goals = draft.dailyLogs[selectedDate].goals.filter((x) => x.id !== btn.dataset.id);
        }
      });
    });
  });

  container.querySelectorAll('.del-session-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        if (draft.dailyLogs[selectedDate]) {
          draft.dailyLogs[selectedDate].sessions = draft.dailyLogs[selectedDate].sessions.filter((x) => x.id !== btn.dataset.id);
        }
      });
    });
  });

  container.querySelector('#save-notes-btn').addEventListener('click', () => {
    const notes = container.querySelector('#daily-notes-textarea').value;
    store.update((draft) => {
      if (!draft.dailyLogs[selectedDate]) draft.dailyLogs[selectedDate] = store.getDailyLog(selectedDate);
      draft.dailyLogs[selectedDate].notes = notes;
    });
    showToast('Study notes saved');
  });
}
