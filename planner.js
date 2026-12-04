import { store, uid, todayISO, addDaysISO } from '../store.js';
import { firebaseSync } from '../firebase.js';
import { computeAnalytics } from '../analytics.js';
import { parseStudyPlanWithAI } from '../ai.js';
import { fileToBase64, extractExcelText, extractPdfText, parseStudyPlanLocally, matchSubject } from '../parsers.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { esc, formatDateReadable, showToast } from '../utils.js';

let activeTab = 'calendar'; // 'calendar' | 'today' | 'list'

export function renderPlanner(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);
  const plan = a.activePlan;

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Upload & Creation Card -->
      <div class="card">
        <div class="between mb-2">
          <div>
            <h2 class="card-title" style="font-size:17px;">Smart Study Planner (7 / 15 / 30-Day)</h2>
            <p class="card-sub">Upload a PDF, image, or Excel file of your plan — or auto-distribute your syllabus chapters across 7, 15, or 30 days.</p>
          </div>
          <div class="row">
            <button id="auto-gen-plan-btn" class="btn btn-primary btn-sm">${icon('sparkles', 15)} Generate from Syllabus</button>
            <button id="paste-plan-btn" class="btn btn-secondary btn-sm">${icon('edit', 15)} Paste / Type Plan</button>
            <button id="create-empty-plan-btn" class="btn btn-ghost btn-sm">${icon('plus', 15)} Blank Plan</button>
          </div>
        </div>

        <div id="plan-dropzone" class="dropzone">
          <input id="plan-file-input" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.txt" class="hidden" />
          <div style="color:var(--green-700);margin-bottom:6px;">${icon('upload', 26)}</div>
          <div style="font-weight:700;font-size:14px;">Drop your Study Plan here or click to upload</div>
          <div class="muted mt-1">Supports PDF, Handwritten/Printed Images (PNG, JPG, WEBP), and Excel/CSV (.xlsx, .xls, .csv)</div>
          <div id="plan-upload-status" class="mt-2 muted"></div>
        </div>
      </div>

      ${plan ? renderActivePlanSection(state, a, plan) : `
        <div class="empty-box">
          <h3>No Study Plan Active</h3>
          <p>Click <strong>Generate from Syllabus</strong> to auto-create a 7-day, 15-day, or 30-day plan from your chapters, or upload/paste your own plan above.</p>
        </div>
      `}
    </div>
  `;

  setupUploadHandlers(container, state);

  container.querySelector('#auto-gen-plan-btn')?.addEventListener('click', () => openAutoGenerateModal(state, navigate));
  container.querySelector('#paste-plan-btn')?.addEventListener('click', () => openPastePlanModal(state));
  container.querySelector('#create-empty-plan-btn')?.addEventListener('click', () => openNewBlankPlanModal(state));

  if (!plan) return;

  container.querySelector('#plan-selector')?.addEventListener('change', (e) => {
    store.update((draft) => {
      draft.activePlanId = e.target.value;
    });
  });

  container.querySelector('#delete-plan-btn')?.addEventListener('click', () => {
    store.update((draft) => {
      draft.studyPlans = draft.studyPlans.filter((p) => p.id !== plan.id);
      draft.activePlanId = draft.studyPlans[0]?.id || null;
    });
    showToast('Study plan deleted');
  });

  container.querySelector('#add-plan-target-btn')?.addEventListener('click', () => {
    openTargetModal(plan, null, 1);
  });

  container.querySelectorAll('.planner-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      renderPlanner(container, { navigate });
    });
  });

  container.querySelectorAll('.cal-day').forEach((dayEl) => {
    dayEl.addEventListener('click', (e) => {
      if (e.target.closest('input[type="checkbox"]')) return;
      const dayNum = Number(dayEl.dataset.day);
      openDayModal(plan, dayNum);
    });
  });

  container.querySelectorAll('.plan-target-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      const targetId = cb.dataset.id;
      store.update((draft) => {
        const p = draft.studyPlans.find((x) => x.id === plan.id);
        const t = p?.targets.find((x) => x.id === targetId);
        if (t) {
          t.completed = cb.checked;
          t.completedAt = cb.checked ? new Date().toISOString() : null;
        }
      });
    });
  });

  container.querySelectorAll('.edit-target-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = plan.targets.find((x) => x.id === btn.dataset.id);
      if (t) openTargetModal(plan, t, t.dayNumber);
    });
  });

  container.querySelectorAll('.del-target-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.id;
      store.update((draft) => {
        const p = draft.studyPlans.find((x) => x.id === plan.id);
        if (p) p.targets = p.targets.filter((x) => x.id !== targetId);
      });
      showToast('Target removed');
    });
  });
}

function renderActivePlanSection(state, a, plan) {
  const duration = Number(plan.durationDays || 30);
  const completedCount = plan.targets.filter((t) => t.completed).length;
  const totalCount = plan.targets.length;
  const pct = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;
  const weeklyTargetAvg = Math.max(1, Math.round(totalCount / Math.max(1, Math.ceil(duration / 7))));

  return `
    <div class="card">
      <div class="between mb-2">
        <div class="row">
          <select id="plan-selector" class="select" style="width:auto;min-width:240px;font-weight:600;">
            ${state.studyPlans.map((p) => `<option value="${esc(p.id)}" ${p.id === plan.id ? 'selected' : ''}>${esc(p.title)} (${p.durationDays || 30}d · ${formatDateReadable(p.startDate)})</option>`).join('')}
          </select>
          <span class="badge badge-green">${pct}% Complete (${completedCount}/${totalCount})</span>
          <span class="badge badge-gray">~${weeklyTargetAvg} targets/week</span>
        </div>
        <div class="row">
          <button id="add-plan-target-btn" class="btn btn-primary btn-sm">${icon('plus', 15)} Add Target</button>
          <button id="delete-plan-btn" class="btn btn-danger btn-sm">${icon('trash', 15)} Delete Plan</button>
        </div>
      </div>

      <div class="progress-track mb-2">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>

      <div class="tabs">
        <button class="tab-btn planner-tab ${activeTab === 'calendar' ? 'active' : ''}" data-tab="calendar">${duration}-Day Calendar View</button>
        <button class="tab-btn planner-tab ${activeTab === 'today' ? 'active' : ''}" data-tab="today">Today & Upcoming (${a.todayPlanTargets.length})</button>
        <button class="tab-btn planner-tab ${activeTab === 'list' ? 'active' : ''}" data-tab="list">All Targets List (${totalCount})</button>
      </div>

      ${activeTab === 'calendar' ? renderCalendarView(plan, a.today) : ''}
      ${activeTab === 'today' ? renderTodayUpcomingView(plan, a) : ''}
      ${activeTab === 'list' ? renderTargetsListView(plan) : ''}
    </div>
  `;
}

function shortSubjectLabel(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.includes('geography')) return 'Geo';
  if (lower.includes('political')) return 'Pol Sci';
  if (lower.includes('drawing')) return 'Drawing';
  if (lower.includes('english')) return 'English';
  if (lower.includes('hindi')) return 'Hindi';
  return String(name || '').slice(0, 10);
}

function renderCalendarView(plan, today) {
  const duration = Number(plan.durationDays || 30);
  const days = [];
  for (let d = 1; d <= duration; d++) {
    const date = addDaysISO(plan.startDate, d - 1);
    const dayTargets = plan.targets.filter((t) => Number(t.dayNumber) === d || t.date === date);
    const allDone = dayTargets.length > 0 && dayTargets.every((t) => t.completed);
    const isToday = date === today;

    days.push(`
      <div class="cal-day ${isToday ? 'is-today' : ''} ${allDone ? 'is-complete' : ''}" data-day="${d}">
        <div class="cal-day-head" style="gap:4px;flex-wrap:wrap;">
          <span class="cal-day-num">Day ${d}${isToday ? ' · Today' : ''}</span>
          <span class="cal-day-date">${formatDateReadable(date).replace(/,\s*\d{4}$/, '')}</span>
        </div>
        <div class="stack-sm" style="gap:4px;flex:1;">
          ${dayTargets.length === 0 ? `<span class="muted" style="font-size:11px;">Click to add</span>` : ''}
          ${dayTargets.slice(0, 4).map((t) => `
            <div class="cal-target-chip ${t.completed ? 'done' : ''}">
              <input type="checkbox" class="plan-target-cb" data-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} style="margin-top:2px;" />
              <span><strong>${esc(shortSubjectLabel(t.subjectName))}:</strong> ${esc(t.title)}</span>
            </div>
          `).join('')}
          ${dayTargets.length > 4 ? `<span class="muted" style="font-size:11px;">+${dayTargets.length - 4} more...</span>` : ''}
        </div>
      </div>
    `);
  }
  return `<div class="calendar-grid">${days.join('')}</div>`;
}

function renderTodayUpcomingView(plan, a) {
  const renderRows = (list, emptyMsg) => {
    if (!list.length) return `<div class="empty-mini">${emptyMsg}</div>`;
    return `<div class="stack-sm">
      ${list.map((t) => `
        <div class="between" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;">
          <label class="row" style="cursor:pointer;flex:1;">
            <input type="checkbox" class="plan-target-cb" data-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} />
            <span>
              <strong>Day ${t.dayNumber} (${formatDateReadable(t.date)})</strong> ·
              <span class="badge badge-green">${esc(t.subjectName)}</span>
              <span style="margin-left:6px;${t.completed ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(t.title)}</span>
            </span>
          </label>
          <div class="row" style="gap:6px;">
            <button class="btn btn-ghost btn-sm edit-target-btn" data-id="${esc(t.id)}">${icon('edit', 14)}</button>
            <button class="btn btn-danger btn-sm del-target-btn" data-id="${esc(t.id)}">${icon('trash', 14)}</button>
          </div>
        </div>
      `).join('')}
    </div>`;
  };

  return `
    <div class="stack-lg">
      <div>
        <h4 style="margin:0 0 8px;">Today's Targets (${formatDateReadable(a.today)})</h4>
        ${renderRows(a.todayPlanTargets, 'No targets scheduled for today in this plan.')}
      </div>
      ${a.overduePlanTargets.length ? `
        <div>
          <h4 style="margin:0 0 8px;color:var(--amber-700);">Pending from Earlier Days (${a.overduePlanTargets.length})</h4>
          ${renderRows(a.overduePlanTargets, '')}
        </div>
      ` : ''}
      <div>
        <h4 style="margin:0 0 8px;">Upcoming Targets</h4>
        ${renderRows(a.upcomingPlanTargets.slice(0, 20), 'No upcoming targets remaining.')}
      </div>
    </div>
  `;
}

function renderTargetsListView(plan) {
  const sorted = [...plan.targets].sort((x, y) => Number(x.dayNumber) - Number(y.dayNumber));
  if (!sorted.length) return '<div class="empty-mini">No targets in this plan yet. Click "Add Target" or click any day on the calendar.</div>';

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Done</th>
            <th>Day</th>
            <th>Date</th>
            <th>Subject</th>
            <th>Target / Chapter</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((t) => `
            <tr>
              <td><input type="checkbox" class="plan-target-cb" data-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} /></td>
              <td><strong>Day ${t.dayNumber}</strong></td>
              <td>${formatDateReadable(t.date)}</td>
              <td><span class="badge badge-green">${esc(t.subjectName)}</span></td>
              <td style="${t.completed ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(t.title)}</td>
              <td>
                <div class="row" style="gap:6px;">
                  <button class="btn btn-ghost btn-sm edit-target-btn" data-id="${esc(t.id)}">${icon('edit', 14)}</button>
                  <button class="btn btn-danger btn-sm del-target-btn" data-id="${esc(t.id)}">${icon('trash', 14)}</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function openAutoGenerateModal(state, navigate) {
  const pendingChapters = state.chapters.filter((c) => c.status !== 'Completed');
  if (pendingChapters.length === 0) {
    openModal({
      title: 'No Pending Syllabus Chapters Found',
      width: '460px',
      bodyHtml: '<p>Add chapters in your <strong>Syllabus Manager</strong> (or run Stream & Auto-Fetch) first so we can distribute your chapters across 7, 15, or 30 days automatically.</p>',
      footerHtml: `
        <button class="btn btn-ghost" data-close="1">Close</button>
        <button id="go-syl-from-plan" class="btn btn-primary">Go to Syllabus</button>
      `,
      onMount(root, close) {
        root.querySelector('#go-syl-from-plan').addEventListener('click', () => {
          close();
          navigate('syllabus');
        });
      },
    });
    return;
  }

  openModal({
    title: 'Auto-Generate Study Plan from Syllabus',
    width: '520px',
    bodyHtml: `
      <form id="autogen-plan-form" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Plan Title</label>
          <input name="title" class="input" value="Syllabus Smart Plan" required />
        </div>
        <div class="form-group">
          <label class="form-label">Duration</label>
          <select name="durationDays" class="select">
            <option value="7">7-Day Sprint Plan</option>
            <option value="15">15-Day Target Plan</option>
            <option value="30" selected>30-Day Complete Plan</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Start Date (Day 1)</label>
          <input name="startDate" type="date" class="input" value="${todayISO()}" required />
        </div>
        <div class="form-group full">
          <label class="form-label">Include Subjects (${pendingChapters.length} pending chapters available)</label>
          <div class="row" style="gap:8px;">
            ${state.subjects.map((s) => `
              <label class="row" style="padding:5px 10px;border:1px solid var(--border);border-radius:8px;cursor:pointer;">
                <input type="checkbox" name="subjIds" value="${esc(s.id)}" checked />
                <span>${esc(s.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="autogen-plan-form" class="btn btn-primary">Generate Plan</button>
    `,
    onMount(root, close) {
      root.querySelector('#autogen-plan-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const durationDays = Number(fd.get('durationDays') || 30);
        const startDate = String(fd.get('startDate') || todayISO());
        const title = `${fd.get('title')} (${durationDays}-Day)`;
        const selectedIds = new Set(fd.getAll('subjIds'));

        const pool = pendingChapters
          .filter((c) => selectedIds.has(c.subjectId))
          .sort((a, b) => Number(a.chapterNumber || 0) - Number(b.chapterNumber || 0));

        if (!pool.length) {
          showToast('No pending chapters in selected subjects', 'error');
          return;
        }

        const targets = pool.map((ch, idx) => {
          const dayNumber = (idx % durationDays) + 1;
          const subj = state.subjects.find((s) => s.id === ch.subjectId);
          return {
            id: uid('pt'),
            dayNumber,
            date: addDaysISO(startDate, dayNumber - 1),
            subjectId: ch.subjectId,
            subjectName: subj?.name || 'Subject',
            chapterRef: `Ch ${ch.chapterNumber}`,
            title: `Ch ${ch.chapterNumber}: ${ch.chapterName} (${ch.bookName})`,
            completed: false,
            completedAt: null,
            notes: '',
          };
        });

        const newId = uid('plan');
        store.update((draft) => {
          draft.studyPlans.unshift({
            id: newId,
            title,
            durationDays,
            startDate,
            sourceType: 'syllabus-auto',
            sourceFileName: '',
            createdAt: new Date().toISOString(),
            targets,
          });
          draft.activePlanId = newId;
        });
        showToast(`Generated ${durationDays}-day plan with ${targets.length} chapter targets!`);
        close();
      });
    },
  });
}

function setupUploadHandlers(container, state) {
  const dropzone = container.querySelector('#plan-dropzone');
  const fileInput = container.querySelector('#plan-file-input');
  const statusEl = container.querySelector('#plan-upload-status');

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleUploadedPlanFile(file, state, statusEl);
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleUploadedPlanFile(file, state, statusEl);
    fileInput.value = '';
  });
}

async function handleUploadedPlanFile(file, state, statusEl) {
  const ext = file.name.split('.').pop().toLowerCase();
  const hasAI = firebaseSync.hasServerAI;
  statusEl.innerHTML = `<strong>Reading ${esc(file.name)}...</strong>`;

  try {
    let parsed = null;
    let sourceType = ext;

    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      sourceType = 'image';
      if (!hasAI) {
        statusEl.innerHTML = `<span style="color:var(--amber-700)">Image study plan OCR requires Google Cloud AI to be enabled on the server. You can still upload Excel/CSV/PDF or paste your plan.</span>`;
        return;
      }
      const base64 = await fileToBase64(file);
      statusEl.textContent = 'Analyzing image study plan with Gemini Vision AI...';
      parsed = await parseStudyPlanWithAI(state, {
        fileBase64: base64,
        mimeType: file.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
        subjects: state.subjects,
      });
    } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
      sourceType = 'excel';
      const excelText = await extractExcelText(file);
      if (hasAI) {
        statusEl.textContent = 'Understanding spreadsheet plan with AI...';
        parsed = await parseStudyPlanWithAI(state, {
          extractedText: excelText,
          subjects: state.subjects,
        });
      } else {
        parsed = parseStudyPlanLocally(excelText, state.subjects);
      }
    } else if (ext === 'pdf') {
      sourceType = 'pdf';
      let pdfText = '';
      try {
        pdfText = await extractPdfText(file);
      } catch {
        pdfText = '';
      }
      if (hasAI) {
        const base64 = await fileToBase64(file);
        statusEl.textContent = 'Reading PDF study plan with Gemini AI...';
        parsed = await parseStudyPlanWithAI(state, {
          fileBase64: base64,
          mimeType: 'application/pdf',
          extractedText: pdfText,
          subjects: state.subjects,
        });
      } else if (pdfText.trim()) {
        parsed = parseStudyPlanLocally(pdfText, state.subjects);
      } else {
        statusEl.innerHTML = `<span style="color:var(--amber-700)">Scanned PDF detected without selectable text. Enable server AI or paste/enter targets manually.</span>`;
        return;
      }
    } else {
      const txt = await file.text();
      if (hasAI) {
        parsed = await parseStudyPlanWithAI(state, { extractedText: txt, subjects: state.subjects });
      } else {
        parsed = parseStudyPlanLocally(txt, state.subjects);
      }
    }

    statusEl.textContent = '';
    openReviewParsedPlanModal({
      title: parsed.planTitle || file.name.replace(/\.[^.]+$/, ''),
      sourceType,
      sourceFileName: file.name,
      targets: parsed.targets || [],
    });
  } catch (err) {
    console.error(err);
    statusEl.innerHTML = `<span style="color:var(--red-600)">Failed to parse file: ${esc(err.message)}</span>`;
  }
}

function openPastePlanModal(state) {
  openModal({
    title: 'Paste or Type Your Study Plan',
    width: '620px',
    bodyHtml: `
      <form id="paste-plan-form" class="stack-md">
        <div class="form-group">
          <label class="form-label">Plan Title</label>
          <input name="title" class="input" value="My 30-Day Board Exam Plan" required />
        </div>
        <div class="form-group">
          <label class="form-label">Paste Plan (AI or smart parser will convert every Day & Subject automatically)</label>
          <textarea name="rawText" class="textarea" style="min-height:200px;" placeholder="Day 1:&#10;- Geography: Chapter 1&#10;- Drawing: Chapter 1&#10;- English: Chapter 1&#10;&#10;Day 2:&#10;- Political Science: Chapter 1&#10;- Geography: Chapter 2&#10;- Hindi: Chapter 1" required></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="paste-plan-form" class="btn btn-primary">Parse & Preview</button>
    `,
    onMount(root, close) {
      root.querySelector('#paste-plan-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '30-Day Study Plan').trim();
        const rawText = String(fd.get('rawText') || '').trim();
        const submitBtn = root.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Parsing...';
        try {
          let parsed;
          if (firebaseSync.hasServerAI) {
            parsed = await parseStudyPlanWithAI(state, { extractedText: rawText, subjects: state.subjects });
          } else {
            parsed = parseStudyPlanLocally(rawText, state.subjects);
          }
          close();
          openReviewParsedPlanModal({
            title,
            sourceType: 'manual',
            sourceFileName: '',
            targets: parsed.targets || [],
          });
        } catch (err) {
          showToast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Parse & Preview';
        }
      });
    },
  });
}

function openReviewParsedPlanModal({ title, sourceType, sourceFileName, targets }) {
  const state = store.getState();
  const rows = targets.map((t, idx) => ({
    idx,
    dayNumber: Math.max(1, Math.min(30, Number(t.dayNumber || 1))),
    subjectName: t.subjectName || state.subjects[0]?.name || 'Geography',
    chapterRef: t.chapterRef || '',
    title: t.title || t.chapterRef || 'Study Target',
  }));
  const maxDay = Math.max(7, ...rows.map((r) => r.dayNumber));
  const defaultDuration = maxDay <= 7 ? 7 : maxDay <= 15 ? 15 : 30;

  openModal({
    title: 'Review & Assign Dates',
    width: '780px',
    bodyHtml: `
      <form id="confirm-plan-form" class="stack-md">
        <div class="form-grid" style="grid-template-columns:2fr 1fr 1fr;">
          <div class="form-group">
            <label class="form-label">Plan Title</label>
            <input name="planTitle" class="input" value="${esc(title)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Plan Duration</label>
            <select name="durationDays" class="select">
              <option value="7" ${defaultDuration === 7 ? 'selected' : ''}>7 Days</option>
              <option value="15" ${defaultDuration === 15 ? 'selected' : ''}>15 Days</option>
              <option value="30" ${defaultDuration === 30 ? 'selected' : ''}>30 Days</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Day 1 Start Date</label>
            <input name="startDate" type="date" class="input" value="${todayISO()}" required />
          </div>
        </div>
        <div class="between">
          <span class="muted">Review or edit parsed targets (${rows.length} found):</span>
          <button type="button" id="add-preview-row-btn" class="btn btn-secondary btn-sm">+ Add Row</button>
        </div>
        <div class="table-wrap" style="max-height:320px;overflow-y:auto;">
          <table>
            <thead>
              <tr><th>Day (1-30)</th><th>Subject</th><th>Chapter / Target</th><th></th></tr>
            </thead>
            <tbody id="preview-targets-body">
              ${rows.map((r) => renderPreviewRow(r, state.subjects)).join('')}
            </tbody>
          </table>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="confirm-plan-form" class="btn btn-primary">Save Study Plan</button>
    `,
    onMount(root, close) {
      const tbody = root.querySelector('#preview-targets-body');
      root.querySelector('#add-preview-row-btn').addEventListener('click', () => {
        tbody.insertAdjacentHTML(
          'beforeend',
          renderPreviewRow({ dayNumber: 1, subjectName: state.subjects[0]?.name || '', title: '' }, state.subjects)
        );
      });
      tbody.addEventListener('click', (e) => {
        const del = e.target.closest('.del-preview-row');
        if (del) del.closest('tr').remove();
      });

      root.querySelector('#confirm-plan-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const planTitle = String(fd.get('planTitle') || 'Study Plan').trim();
        const durationDays = Number(fd.get('durationDays') || 30);
        const startDate = String(fd.get('startDate') || todayISO());

        const finalTargets = [];
        tbody.querySelectorAll('tr').forEach((tr) => {
          const dayNumber = Math.max(1, Math.min(durationDays, Number(tr.querySelector('.p-day').value || 1)));
          const subjectName = tr.querySelector('.p-subj').value;
          const targetTitle = tr.querySelector('.p-title').value.trim();
          if (!targetTitle) return;
          const matchedSubj = matchSubject(subjectName, state.subjects);
          finalTargets.push({
            id: uid('pt'),
            dayNumber,
            date: addDaysISO(startDate, dayNumber - 1),
            subjectId: matchedSubj?.id || null,
            subjectName: matchedSubj?.name || subjectName,
            chapterRef: '',
            title: targetTitle,
            completed: false,
            completedAt: null,
            notes: '',
          });
        });

        const newPlanId = uid('plan');
        store.update((draft) => {
          draft.studyPlans.unshift({
            id: newPlanId,
            title: planTitle,
            durationDays,
            startDate,
            sourceType,
            sourceFileName,
            createdAt: new Date().toISOString(),
            targets: finalTargets,
          });
          draft.activePlanId = newPlanId;
        });
        showToast(`${durationDays}-day plan saved with ${finalTargets.length} targets!`);
        close();
      });
    },
  });
}

function renderPreviewRow(row, subjects) {
  return `
    <tr>
      <td style="width:90px;"><input type="number" min="1" max="30" class="input p-day" value="${row.dayNumber}" /></td>
      <td style="width:170px;">
        <select class="select p-subj">
          ${subjects.map((s) => `<option value="${esc(s.name)}" ${s.name.toLowerCase() === String(row.subjectName || '').toLowerCase() ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </td>
      <td><input type="text" class="input p-title" value="${esc(row.title)}" placeholder="e.g. Chapter 1: Human Geography" /></td>
      <td style="width:50px;"><button type="button" class="btn btn-danger btn-sm del-preview-row">×</button></td>
    </tr>
  `;
}

function openNewBlankPlanModal() {
  openModal({
    title: 'Create Blank Calendar Plan',
    width: '460px',
    bodyHtml: `
      <form id="blank-plan-form" class="stack-md">
        <div class="form-group">
          <label class="form-label">Plan Title</label>
          <input name="title" class="input" value="Board Preparation Plan" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Duration</label>
            <select name="durationDays" class="select">
              <option value="7">7 Days</option>
              <option value="15">15 Days</option>
              <option value="30" selected>30 Days</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Start Date (Day 1)</label>
            <input name="startDate" type="date" class="input" value="${todayISO()}" required />
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="blank-plan-form" class="btn btn-primary">Create Calendar</button>
    `,
    onMount(root, close) {
      root.querySelector('#blank-plan-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const newId = uid('plan');
        const durationDays = Number(fd.get('durationDays') || 30);
        store.update((draft) => {
          draft.studyPlans.unshift({
            id: newId,
            title: String(fd.get('title')).trim(),
            durationDays,
            startDate: String(fd.get('startDate')),
            sourceType: 'manual',
            sourceFileName: '',
            createdAt: new Date().toISOString(),
            targets: [],
          });
          draft.activePlanId = newId;
        });
        showToast(`Blank ${durationDays}-day calendar created`);
        close();
      });
    },
  });
}

function openDayModal(plan, dayNum) {
  const date = addDaysISO(plan.startDate, dayNum - 1);
  const targets = plan.targets.filter((t) => Number(t.dayNumber) === dayNum || t.date === date);

  openModal({
    title: `Day ${dayNum} · ${formatDateReadable(date)}`,
    width: '580px',
    bodyHtml: `
      <div class="stack-md">
        ${targets.length === 0 ? '<div class="empty-mini">No targets scheduled for this day yet.</div>' : `
          <div class="stack-sm">
            ${targets.map((t) => `
              <div class="between" style="padding:9px 12px;border:1px solid var(--border);border-radius:9px;">
                <label class="row" style="cursor:pointer;">
                  <input type="checkbox" class="dm-cb" data-id="${esc(t.id)}" ${t.completed ? 'checked' : ''} />
                  <span><strong>${esc(t.subjectName)}:</strong> ${esc(t.title)}</span>
                </label>
                <div class="row" style="gap:6px;">
                  <button class="btn btn-ghost btn-sm dm-edit" data-id="${esc(t.id)}">${icon('edit', 14)}</button>
                  <button class="btn btn-danger btn-sm dm-del" data-id="${esc(t.id)}">${icon('trash', 14)}</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
        <button id="dm-add-btn" class="btn btn-primary btn-sm">${icon('plus', 15)} Add Target to Day ${dayNum}</button>
      </div>
    `,
    onMount(root, close) {
      root.querySelector('#dm-add-btn').addEventListener('click', () => {
        close();
        openTargetModal(plan, null, dayNum);
      });
      root.querySelectorAll('.dm-cb').forEach((cb) => {
        cb.addEventListener('change', () => {
          store.update((draft) => {
            const p = draft.studyPlans.find((x) => x.id === plan.id);
            const t = p?.targets.find((x) => x.id === cb.dataset.id);
            if (t) {
              t.completed = cb.checked;
              t.completedAt = cb.checked ? new Date().toISOString() : null;
            }
          });
        });
      });
      root.querySelectorAll('.dm-edit').forEach((btn) => {
        btn.addEventListener('click', () => {
          const t = plan.targets.find((x) => x.id === btn.dataset.id);
          close();
          if (t) openTargetModal(plan, t, dayNum);
        });
      });
      root.querySelectorAll('.dm-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.update((draft) => {
            const p = draft.studyPlans.find((x) => x.id === plan.id);
            if (p) p.targets = p.targets.filter((x) => x.id !== btn.dataset.id);
          });
          close();
          showToast('Target deleted');
        });
      });
    },
  });
}

function openTargetModal(plan, existing, defaultDay = 1) {
  const state = store.getState();
  const isEdit = Boolean(existing);
  const maxDays = Number(plan.durationDays || 30);
  openModal({
    title: isEdit ? 'Edit Study Target' : 'Add Study Target',
    width: '480px',
    bodyHtml: `
      <form id="target-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Day (1–${maxDays})</label>
          <input name="dayNumber" type="number" min="1" max="${maxDays}" class="input" value="${existing?.dayNumber || defaultDay}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Subject</label>
          <select name="subjectId" class="select" required>
            ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${(existing?.subjectId === s.id || existing?.subjectName === s.name) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Chapter / Target Description</label>
          <input name="title" class="input" placeholder="e.g. Chapter 1: Human Geography" value="${esc(existing?.title || '')}" required />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="target-form" class="btn btn-primary">${isEdit ? 'Save Target' : 'Add Target'}</button>
    `,
    onMount(root, close) {
      root.querySelector('#target-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const dayNumber = Math.max(1, Math.min(maxDays, Number(fd.get('dayNumber') || 1)));
        const subjectId = fd.get('subjectId');
        const subj = state.subjects.find((s) => s.id === subjectId);
        const title = String(fd.get('title') || '').trim();
        const date = addDaysISO(plan.startDate, dayNumber - 1);

        store.update((draft) => {
          const p = draft.studyPlans.find((x) => x.id === plan.id);
          if (!p) return;
          if (isEdit) {
            const t = p.targets.find((x) => x.id === existing.id);
            if (t) {
              t.dayNumber = dayNumber;
              t.date = date;
              t.subjectId = subjectId;
              t.subjectName = subj?.name || '';
              t.title = title;
            }
          } else {
            p.targets.push({
              id: uid('pt'),
              dayNumber,
              date,
              subjectId,
              subjectName: subj?.name || '',
              chapterRef: '',
              title,
              completed: false,
              completedAt: null,
              notes: '',
            });
          }
        });
        showToast(isEdit ? 'Target updated' : 'Target added');
        close();
      });
    },
  });
}
