import { store, CHAPTER_STATUSES, uid } from '../store.js';
import { computeAnalytics } from '../analytics.js';
import { fetchOfficialSubjectSyllabusAI, parseOfficialSyllabusPdfAI } from '../ai.js';
import { extractPdfText, fileToBase64 } from '../parsers.js';
import { applyFetchedSyllabusToSubject } from './onboarding.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { esc, safeUrl, showToast } from '../utils.js';

let selectedSubjectFilter = 'all';
let selectedStatusFilter = 'all';
let searchQuery = '';

export function renderSyllabus(container, { navigate }) {
  const state = store.getState();
  const a = computeAnalytics(state);

  const filtered = state.chapters
    .filter((ch) => selectedSubjectFilter === 'all' || ch.subjectId === selectedSubjectFilter)
    .filter((ch) => selectedStatusFilter === 'all' || ch.status === selectedStatusFilter)
    .filter((ch) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (ch.chapterName || '').toLowerCase().includes(q) ||
        (ch.bookName || '').toLowerCase().includes(q) ||
        String(ch.chapterNumber || '').toLowerCase().includes(q) ||
        (ch.importantQuestions || '').toLowerCase().includes(q)
      );
    })
    .sort((x, y) => {
      if (x.subjectId !== y.subjectId) return x.subjectId.localeCompare(y.subjectId);
      return Number(x.chapterNumber || 0) - Number(y.chapterNumber || 0);
    });

  const focusedSubj = selectedSubjectFilter !== 'all'
    ? state.subjects.find((s) => s.id === selectedSubjectFilter)
    : null;
  const focusedMeta = focusedSubj ? state.subjectMeta?.[focusedSubj.id] : null;

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Overall & Subject Completion Banner -->
      <div class="card">
        <div class="between mb-2">
          <div>
            <h2 class="card-title" style="font-size:17px;">Complete ${esc(state.profile.board)} Class ${esc(state.profile.className)} (${esc(state.profile.stream || 'Arts')}) Syllabus</h2>
            <p class="card-sub">
              Combined Completion: <strong>${a.overallCompletionPct}%</strong> (${a.completedChapters}/${a.totalChapters} chapters) ·
              Topic-Weighted: <strong>${a.topicCompletionPct}%</strong>
            </p>
          </div>
          <div class="row">
            <button id="syl-stream-wizard-btn" class="btn btn-ghost btn-sm">${icon('sparkles', 15)} Stream & Auto-Fetch</button>
            <button id="bulk-add-chapters-btn" class="btn btn-secondary btn-sm">${icon('plus', 15)} Quick Bulk Add</button>
            <button id="add-chapter-btn" class="btn btn-primary btn-sm">${icon('plus', 15)} Add Chapter</button>
          </div>
        </div>

        <div class="progress-track" style="height:11px;margin-bottom:16px;">
          <div class="progress-fill" style="width:${a.overallCompletionPct}%"></div>
        </div>

        <div class="grid-kpi" style="margin-bottom:0;">
          ${a.subjectStats.map((s) => {
            const meta = state.subjectMeta?.[s.subject.id];
            const vStatus = meta?.verificationStatus || 'Verification Pending';
            return `
              <div class="kpi-card" style="padding:12px;cursor:pointer;border-color:${selectedSubjectFilter === s.subject.id ? 'var(--green-600)' : 'var(--border)'};background:${selectedSubjectFilter === s.subject.id ? 'var(--green-50)' : 'var(--bg-surface)'}"
                data-subj-card="${esc(s.subject.id)}">
                <div class="between">
                  <strong style="font-size:13px;">${esc(s.subject.name)}</strong>
                  <span class="badge badge-green">${s.pct}%</span>
                </div>
                <div class="muted mt-1">${s.completed} / ${s.total} chapters</div>
                <div class="progress-track mt-1" style="height:6px;">
                  <div class="progress-fill" style="width:${s.pct}%;background:${esc(s.subject.color || '#16a34a')}"></div>
                </div>
                <div class="mt-1">
                  <span class="badge ${vStatus === 'Verified' ? 'badge-green' : vStatus.includes('Partial') ? 'badge-blue' : 'badge-amber'}" style="font-size:10px;">
                    ${esc(vStatus)}
                  </span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      ${focusedSubj ? renderSubjectVerificationPanel(focusedSubj, focusedMeta) : ''}

      <!-- Filters & Table -->
      <div class="card">
        <div class="between mb-2">
          <div class="row" style="flex:1;min-width:240px;">
            <select id="syl-subj-filter" class="select" style="max-width:200px;">
              <option value="all">All Subjects (${state.chapters.length})</option>
              ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${selectedSubjectFilter === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select>
            <select id="syl-status-filter" class="select" style="max-width:200px;">
              <option value="all">All Statuses</option>
              ${CHAPTER_STATUSES.map((st) => `<option value="${esc(st)}" ${selectedStatusFilter === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
            </select>
            <input id="syl-search" class="input" style="max-width:260px;" placeholder="Search book, chapter, questions..." value="${esc(searchQuery)}" />
          </div>
          <span class="muted">${filtered.length} chapter(s) shown</span>
        </div>

        ${filtered.length === 0 ? `
          <div class="empty-box" style="border:none;padding:28px 12px;">
            <h3>${state.chapters.length === 0 ? 'No Syllabus Chapters Entered Yet' : 'No Matching Chapters'}</h3>
            <p>${state.chapters.length === 0
              ? 'Click a subject card above to Auto-Fetch or upload its official RBSE PDF syllabus, or add chapters manually.'
              : 'Try clearing your search or status filter.'}</p>
            ${state.chapters.length === 0 ? `
              <div class="row" style="justify-content:center;">
                <button id="empty-stream-btn" class="btn btn-secondary">${icon('sparkles', 16)} Auto-Fetch Official Syllabus</button>
                <button id="empty-add-ch-btn" class="btn btn-primary">${icon('plus', 16)} Add First Chapter</button>
              </div>
            ` : ''}
          </div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Subject & Book</th>
                  <th>Ch #</th>
                  <th>Chapter Name</th>
                  <th>Topics & Ch %</th>
                  <th>Status</th>
                  <th>Imp. Questions</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((ch) => {
                  const subj = state.subjects.find((s) => s.id === ch.subjectId);
                  const totalT = Math.max(0, Number(ch.totalTopics || 0));
                  const compT = ch.status === 'Completed' ? totalT : Math.min(totalT, Number(ch.completedTopics || 0));
                  const chPct = totalT > 0 ? Math.round((compT / totalT) * 100) : (ch.status === 'Completed' ? 100 : 0);
                  return `
                    <tr>
                      <td>
                        <div style="font-weight:600;">${esc(subj?.name || 'Unknown')}</div>
                        <div class="muted">${esc(ch.bookName || 'Main Textbook')}</div>
                      </td>
                      <td><strong>${esc(ch.chapterNumber)}</strong></td>
                      <td>
                        <div style="font-weight:600;">${esc(ch.chapterName)}</div>
                        ${ch.needsPractice ? '<span class="badge badge-amber" style="margin-top:4px;">Needs Practice</span>' : ''}
                      </td>
                      <td>
                        <div class="row" style="gap:6px;">
                          <span>${compT}/${totalT} (${chPct}%)</span>
                          <button class="btn btn-ghost btn-sm inc-topic-btn" data-id="${esc(ch.id)}" title="Mark +1 topic studied">+1</button>
                        </div>
                      </td>
                      <td>
                        <select class="select ch-status-select" data-id="${esc(ch.id)}" style="min-width:155px;padding:6px 8px;">
                          ${CHAPTER_STATUSES.map((st) => `<option value="${esc(st)}" ${ch.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                        </select>
                      </td>
                      <td style="max-width:240px;">
                        <div class="muted" style="white-space:pre-line;max-height:52px;overflow:hidden;">${esc(ch.importantQuestions || '—')}</div>
                      </td>
                      <td>
                        <div class="row" style="gap:6px;flex-wrap:nowrap;">
                          <button class="btn btn-ghost btn-sm edit-ch-btn" data-id="${esc(ch.id)}" title="Edit">${icon('edit', 14)}</button>
                          <button class="btn btn-danger btn-sm del-ch-btn" data-id="${esc(ch.id)}" title="Delete">${icon('trash', 14)}</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-subj-card]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.subjCard;
      selectedSubjectFilter = selectedSubjectFilter === id ? 'all' : id;
      renderSyllabus(container, { navigate });
    });
  });

  container.querySelector('#syl-subj-filter')?.addEventListener('change', (e) => {
    selectedSubjectFilter = e.target.value;
    renderSyllabus(container, { navigate });
  });
  container.querySelector('#syl-status-filter')?.addEventListener('change', (e) => {
    selectedStatusFilter = e.target.value;
    renderSyllabus(container, { navigate });
  });
  container.querySelector('#syl-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderSyllabus(container, { navigate });
    const input = container.querySelector('#syl-search');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });

  container.querySelector('#add-chapter-btn')?.addEventListener('click', () => openChapterModal(null));
  container.querySelector('#empty-add-ch-btn')?.addEventListener('click', () => openChapterModal(null));
  container.querySelector('#bulk-add-chapters-btn')?.addEventListener('click', () => openBulkChapterModal());
  container.querySelector('#syl-stream-wizard-btn')?.addEventListener('click', () => navigate('onboarding'));
  container.querySelector('#empty-stream-btn')?.addEventListener('click', () => navigate('onboarding'));

  // Subject Verification actions
  if (focusedSubj) {
    container.querySelector('#verify-subj-ai-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const res = await fetchOfficialSubjectSyllabusAI(state, {
          subjectName: focusedSubj.name,
          className: state.profile.className,
          medium: state.profile.medium,
          stream: state.profile.stream || 'Arts',
          session: state.profile.session,
        });
        const added = applyFetchedSyllabusToSubject(focusedSubj.id, res);
        showToast(`${focusedSubj.name}: ${res.verificationStatus} (${added} new chapter(s) added)`);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Verify via Official Search';
      }
    });

    const pdfInput = container.querySelector('#upload-official-pdf-input');
    container.querySelector('#upload-official-pdf-btn')?.addEventListener('click', () => pdfInput.click());
    pdfInput?.addEventListener('change', async () => {
      const file = pdfInput.files?.[0];
      if (!file) return;
      try {
        let extractedText = '';
        try {
          extractedText = await extractPdfText(file);
        } catch {
          extractedText = '';
        }
        const base64 = await fileToBase64(file);
        showToast(`Parsing official PDF for ${focusedSubj.name}...`);
        const parsed = await parseOfficialSyllabusPdfAI(state, {
          fileBase64: base64,
          mimeType: 'application/pdf',
          extractedText,
          subjectName: focusedSubj.name,
        });
        const added = applyFetchedSyllabusToSubject(focusedSubj.id, {
          ...parsed,
          verificationStatus: 'Verified',
          officialSourceUrl: 'https://rajeduboard.rajasthan.gov.in/',
        });
        showToast(`Verified from official PDF: ${added} chapter(s) imported`);
      } catch (err) {
        showToast(`Official PDF parse failed: ${err.message}`, 'error');
      }
      pdfInput.value = '';
    });

    container.querySelector('#view-subj-versions-btn')?.addEventListener('click', () => {
      openVersionHistoryModal(focusedSubj, focusedMeta);
    });
  }

  container.querySelectorAll('.ch-status-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const chId = sel.dataset.id;
      store.update((draft) => {
        const ch = draft.chapters.find((c) => c.id === chId);
        if (ch) {
          ch.status = sel.value;
          ch.updatedAt = new Date().toISOString();
          if (sel.value === 'Completed') {
            ch.completedTopics = Number(ch.totalTopics || 0);
            ch.lastStudiedAt = new Date().toISOString();
          } else if (sel.value === 'Currently Studying') {
            ch.lastStudiedAt = new Date().toISOString();
          }
        }
      });
      showToast('Chapter status updated');
    });
  });

  container.querySelectorAll('.inc-topic-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chId = btn.dataset.id;
      store.update((draft) => {
        const ch = draft.chapters.find((c) => c.id === chId);
        if (ch) {
          const total = Number(ch.totalTopics || 0);
          const next = Number(ch.completedTopics || 0) + 1;
          ch.completedTopics = total > 0 ? Math.min(total, next) : next;
          ch.lastStudiedAt = new Date().toISOString();
        }
      });
    });
  });

  container.querySelectorAll('.edit-ch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ch = store.getState().chapters.find((c) => c.id === btn.dataset.id);
      if (ch) openChapterModal(ch);
    });
  });

  container.querySelectorAll('.del-ch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const chId = btn.dataset.id;
      store.update((draft) => {
        draft.chapters = draft.chapters.filter((c) => c.id !== chId);
      });
      showToast('Chapter deleted');
    });
  });
}

function renderSubjectVerificationPanel(subj, meta) {
  const status = meta?.verificationStatus || 'Verification Pending';
  const lastVer = meta?.lastVerifiedAt ? new Date(meta.lastVerifiedAt).toLocaleString('en-IN') : 'Not verified yet';
  const sourceUrl = meta?.officialSourceUrl || 'https://rajeduboard.rajasthan.gov.in/';

  return `
    <div class="card" style="background:var(--green-50);border-color:var(--green-200);">
      <div class="between">
        <div>
          <div class="row" style="gap:8px;">
            <h3 class="card-title">${esc(subj.name)} — Official Syllabus Verification</h3>
            <span class="badge ${status === 'Verified' ? 'badge-green' : status.includes('Partial') ? 'badge-blue' : 'badge-amber'}">${esc(status)}</span>
          </div>
          <div class="muted mt-1">
            Last Verified: ${esc(lastVer)} ·
            Official Source: <a href="${esc(safeUrl(sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(sourceUrl)}</a>
          </div>
          ${meta?.examPattern ? `<div class="muted mt-1"><strong>Exam Pattern:</strong> ${esc(meta.examPattern)}</div>` : ''}
          ${meta?.practicalSyllabus ? `<div class="muted mt-1"><strong>Practical:</strong> ${esc(meta.practicalSyllabus)}</div>` : ''}
          ${meta?.deletedChapters?.length ? `<div class="muted mt-1" style="color:var(--red-600);"><strong>Excluded/Deleted:</strong> ${esc(meta.deletedChapters.join(', '))}</div>` : ''}
        </div>
        <div class="row">
          <input id="upload-official-pdf-input" type="file" accept=".pdf" class="hidden" />
          <button id="upload-official-pdf-btn" class="btn btn-secondary btn-sm">${icon('upload', 14)} Upload Official PDF</button>
          <button id="verify-subj-ai-btn" class="btn btn-primary btn-sm">${icon('sparkles', 14)} Verify via Official Search</button>
          <button id="view-subj-versions-btn" class="btn btn-ghost btn-sm">Versions (${meta?.versionHistory?.length || 0})</button>
        </div>
      </div>
    </div>
  `;
}

function openVersionHistoryModal(subj, meta) {
  const versions = meta?.versionHistory || [];
  openModal({
    title: `${subj.name} — Syllabus Version History`,
    width: '600px',
    bodyHtml: versions.length === 0
      ? '<div class="empty-mini">No syllabus verification snapshots recorded yet for this subject.</div>'
      : `<div class="stack-sm">
          ${versions.map((v) => `
            <div style="padding:10px 12px;border:1px solid var(--border);border-radius:9px;">
              <div class="between">
                <strong>${new Date(v.checkedAt).toLocaleString('en-IN')}</strong>
                <span class="badge badge-green">${esc(v.status)}</span>
              </div>
              <div class="muted mt-1">${esc(v.summary)} (${v.totalChapters} chapters)</div>
              ${v.deletedChapters?.length ? `<div class="muted">Deleted noted: ${esc(v.deletedChapters.join(', '))}</div>` : ''}
            </div>
          `).join('')}
        </div>`,
  });
}

function openChapterModal(existing) {
  const state = store.getState();
  const existingBooks = [...new Set(state.chapters.map((c) => c.bookName).filter(Boolean))];
  const isEdit = Boolean(existing);

  openModal({
    title: isEdit ? 'Edit Chapter' : 'Add Syllabus Chapter',
    bodyHtml: `
      <form id="chapter-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Subject</label>
          <select name="subjectId" class="select" required>
            ${state.subjects.map((s) => `<option value="${esc(s.id)}" ${(existing?.subjectId || (selectedSubjectFilter !== 'all' ? selectedSubjectFilter : '')) === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Book Name</label>
          <input name="bookName" class="input" list="book-suggestions" placeholder="e.g. Fundamentals of Human Geography" value="${esc(existing?.bookName || '')}" required />
          <datalist id="book-suggestions">
            ${existingBooks.map((b) => `<option value="${esc(b)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="form-group">
          <label class="form-label">Chapter Number</label>
          <input name="chapterNumber" type="text" class="input" placeholder="e.g. 1" value="${esc(existing?.chapterNumber || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Chapter Status</label>
          <select name="status" class="select">
            ${CHAPTER_STATUSES.map((st) => `<option value="${esc(st)}" ${(existing?.status || 'Not Started') === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Chapter Name</label>
          <input name="chapterName" class="input" placeholder="e.g. Human Geography: Nature and Scope" value="${esc(existing?.chapterName || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Total Topics</label>
          <input name="totalTopics" type="number" min="0" class="input" value="${Number(existing?.totalTopics ?? 5)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Topics Completed</label>
          <input name="completedTopics" type="number" min="0" class="input" value="${Number(existing?.completedTopics ?? 0)}" />
        </div>
        <div class="form-group full">
          <label class="form-label">Important Questions (one per line or notes)</label>
          <textarea name="importantQuestions" class="textarea" placeholder="Enter important board exam questions for this chapter...">${esc(existing?.importantQuestions || '')}</textarea>
        </div>
        <div class="form-group full">
          <label class="row" style="cursor:pointer;">
            <input type="checkbox" name="needsPractice" ${existing?.needsPractice ? 'checked' : ''} />
            <span>Flag as "Requires More Practice"</span>
          </label>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="chapter-form" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Chapter'}</button>
    `,
    onMount(root, close) {
      const form = root.querySelector('#chapter-form');
      const statusSel = form.querySelector('select[name="status"]');
      const totalInput = form.querySelector('input[name="totalTopics"]');
      const compInput = form.querySelector('input[name="completedTopics"]');
      statusSel.addEventListener('change', () => {
        if (statusSel.value === 'Completed') {
          compInput.value = totalInput.value || '0';
        }
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const now = new Date().toISOString();
        const payload = {
          subjectId: fd.get('subjectId'),
          bookName: String(fd.get('bookName') || '').trim(),
          chapterNumber: String(fd.get('chapterNumber') || '').trim(),
          chapterName: String(fd.get('chapterName') || '').trim(),
          totalTopics: Number(fd.get('totalTopics') || 0),
          completedTopics: Number(fd.get('completedTopics') || 0),
          importantQuestions: String(fd.get('importantQuestions') || '').trim(),
          status: fd.get('status'),
          needsPractice: fd.get('needsPractice') === 'on',
          updatedAt: now,
        };
        store.update((draft) => {
          if (isEdit) {
            const idx = draft.chapters.findIndex((c) => c.id === existing.id);
            if (idx !== -1) {
              draft.chapters[idx] = { ...draft.chapters[idx], ...payload };
            }
          } else {
            draft.chapters.push({
              id: uid('ch'),
              ...payload,
              revisions: {
                r1: { done: false, date: null },
                r2: { done: false, date: null },
                r3: { done: false, date: null },
                r4: { done: false, date: null },
              },
              notes: '',
              lastStudiedAt: payload.status === 'Completed' ? now : null,
              createdAt: now,
            });
          }
        });
        showToast(isEdit ? 'Chapter updated' : 'Chapter added to syllabus');
        close();
      });
    },
  });
}

function openBulkChapterModal() {
  const state = store.getState();
  openModal({
    title: 'Quick Bulk Add Chapters',
    width: '620px',
    bodyHtml: `
      <form id="bulk-ch-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Subject</label>
          <select name="subjectId" class="select" required>
            ${state.subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Book Name</label>
          <input name="bookName" class="input" placeholder="e.g. Contemporary World Politics" required />
        </div>
        <div class="form-group full">
          <label class="form-label">Paste Chapters (one per line: "1 | Chapter Name | Total Topics")</label>
          <textarea name="lines" class="textarea" style="min-height:170px;" placeholder="1 | The End of Bipolarity | 6&#10;2 | Contemporary Centres of Power | 7&#10;3 | Contemporary South Asia | 5" required></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="bulk-ch-form" class="btn btn-primary">Import Chapters</button>
    `,
    onMount(root, close) {
      root.querySelector('#bulk-ch-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const subjectId = fd.get('subjectId');
        const bookName = String(fd.get('bookName') || '').trim();
        const lines = String(fd.get('lines') || '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        const now = new Date().toISOString();
        let added = 0;
        store.update((draft) => {
          lines.forEach((line, idx) => {
            const parts = line.split('|').map((p) => p.trim());
            const chNum = parts.length >= 2 ? parts[0] : String(idx + 1);
            const chName = parts.length >= 2 ? parts[1] : parts[0];
            const topics = parts[2] ? Number(parts[2]) || 5 : 5;
            if (!chName) return;
            draft.chapters.push({
              id: uid('ch'),
              subjectId,
              bookName,
              chapterNumber: chNum,
              chapterName: chName,
              totalTopics: topics,
              completedTopics: 0,
              importantQuestions: '',
              status: 'Not Started',
              needsPractice: false,
              revisions: {
                r1: { done: false, date: null },
                r2: { done: false, date: null },
                r3: { done: false, date: null },
                r4: { done: false, date: null },
              },
              notes: '',
              lastStudiedAt: null,
              createdAt: now,
              updatedAt: now,
            });
            added++;
          });
        });
        showToast(`Added ${added} chapters`);
        close();
      });
    },
  });
}
