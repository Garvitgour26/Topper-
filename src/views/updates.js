import { store, uid } from '../store.js';
import { fetchVerifiedAcademicUpdatesAI } from '../ai.js';
import { sendDesktopNotification } from '../notifications.js';
import { icon } from '../components/icons.js';
import { esc, safeUrl, showToast } from '../utils.js';

let categoryFilter = 'all';

export function renderUpdates(container, { navigate }) {
  const state = store.getState();
  const updatesState = state.updates || { lastCheckedAt: null, autoCheckEnabled: true, items: [], checkHistory: [] };
  const items = updatesState.items || [];
  const filtered = categoryFilter === 'all' ? items : items.filter((u) => u.category === categoryFilter);

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Top Verification Banner -->
      <div class="card">
        <div class="between mb-2">
          <div>
            <h2 class="card-title" style="font-size:17px;">AI-Powered RBSE & NCERT Academic Updates</h2>
            <p class="card-sub">
              Verified announcements only — prioritizes <strong>rajeduboard.rajasthan.gov.in</strong> and <strong>ncert.nic.in</strong>. Never generates fake updates.
            </p>
          </div>
          <div class="row">
            <button id="check-official-direct-btn" class="btn btn-secondary btn-sm">${icon('updates', 15)} Check Official Portals</button>
            <button id="check-ai-search-btn" class="btn btn-primary btn-sm">${icon('sparkles', 15)} AI Google Search Check</button>
          </div>
        </div>

        <div class="between" style="padding:10px 14px;background:var(--bg-subtle);border-radius:10px;">
          <div class="row" style="gap:16px;">
            <span class="muted"><strong>Last Checked:</strong> ${updatesState.lastCheckedAt ? new Date(updatesState.lastCheckedAt).toLocaleString('en-IN') : 'Never checked yet'}</span>
            <label class="row" style="cursor:pointer;font-size:12px;">
              <input id="auto-check-cb" type="checkbox" ${updatesState.autoCheckEnabled ? 'checked' : ''} />
              <span>Auto-check every 24h</span>
            </label>
          </div>
          <div class="row" style="gap:12px;font-size:12px;">
            <a href="https://rajeduboard.rajasthan.gov.in/" target="_blank" rel="noopener noreferrer">RBSE Official ${icon('external', 12)}</a>
            <a href="https://ncert.nic.in/syllabus.php" target="_blank" rel="noopener noreferrer">NCERT Syllabus ${icon('external', 12)}</a>
            <a href="https://ncert.nic.in/textbook.php" target="_blank" rel="noopener noreferrer">NCERT Textbooks ${icon('external', 12)}</a>
          </div>
        </div>

        <div id="updates-check-status" class="mt-2 muted"></div>
      </div>

      <!-- Updates Feed -->
      <div class="card">
        <div class="between mb-2">
          <div class="row">
            <select id="upd-cat-filter" class="select" style="width:auto;">
              <option value="all">All Categories (${items.length})</option>
              ${['Syllabus', 'NCERT', 'Model Paper', 'Exam Pattern', 'Practical', 'Notification'].map((c) => `
                <option value="${c}" ${categoryFilter === c ? 'selected' : ''}>${c}</option>
              `).join('')}
            </select>
          </div>
          ${items.length ? `<button id="mark-all-upd-read" class="btn btn-ghost btn-sm">Mark All Read</button>` : ''}
        </div>

        ${filtered.length === 0 ? `
          <div class="empty-box" style="border:none;padding:28px 12px;">
            <h3>No Verified Updates Stored Yet</h3>
            <p>Click <strong>Check Official Portals</strong> or <strong>AI Google Search Check</strong> above to scan rajeduboard.rajasthan.gov.in and ncert.nic.in for real Class 12 RBSE & NCERT notifications.</p>
          </div>
        ` : `
          <div class="stack-md">
            ${filtered.map((u) => `
              <div style="padding:14px;border:1px solid ${u.read ? 'var(--border)' : 'var(--green-200)'};border-radius:12px;background:${u.read ? 'var(--bg-surface)' : 'var(--bg-canvas)'};">
                <div class="between">
                  <div class="row" style="gap:8px;">
                    <span class="badge badge-gray">${esc(u.category || 'Notification')}</span>
                    <span class="badge ${u.affectsSyllabus ? 'badge-red' : 'badge-green'}">
                      ${u.affectsSyllabus ? 'Affects Your Syllabus' : 'General / Reference'}
                    </span>
                    ${!u.read ? '<span class="badge badge-blue">New</span>' : ''}
                  </div>
                  <span class="muted">Date: ${esc(u.publicationDate || 'Not specified')}</span>
                </div>
                <h4 style="margin:8px 0 6px;font-size:15px;">${esc(u.title)}</h4>
                <p style="margin:0 0 10px;color:var(--text-secondary);font-size:13px;">${esc(u.summary)}</p>
                <div class="between">
                  <a href="${esc(safeUrl(u.sourceUrl))}" target="_blank" rel="noopener noreferrer" class="row" style="font-size:12px;font-weight:600;">
                    Source: ${esc(u.sourceName || u.sourceUrl)} ${icon('external', 13)}
                  </a>
                  <div class="row" style="gap:8px;">
                    ${!u.read ? `<button class="btn btn-ghost btn-sm mark-upd-read" data-id="${esc(u.id)}">Mark Read</button>` : ''}
                    <button class="btn btn-danger btn-sm del-upd-btn" data-id="${esc(u.id)}">${icon('trash', 13)}</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelector('#upd-go-settings')?.addEventListener('click', () => navigate('settings'));

  container.querySelector('#auto-check-cb')?.addEventListener('change', (e) => {
    store.update((draft) => {
      draft.updates.autoCheckEnabled = e.target.checked;
    });
  });

  container.querySelector('#upd-cat-filter')?.addEventListener('change', (e) => {
    categoryFilter = e.target.value;
    renderUpdates(container, { navigate });
  });

  container.querySelector('#mark-all-upd-read')?.addEventListener('click', () => {
    store.update((draft) => {
      draft.updates.items.forEach((u) => { u.read = true; });
    });
  });

  container.querySelectorAll('.mark-upd-read').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        const item = draft.updates.items.find((u) => u.id === btn.dataset.id);
        if (item) item.read = true;
      });
    });
  });

  container.querySelectorAll('.del-upd-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.update((draft) => {
        draft.updates.items = draft.updates.items.filter((u) => u.id !== btn.dataset.id);
      });
    });
  });

  const statusEl = container.querySelector('#updates-check-status');

  // 1) Direct official portal check via local server
  container.querySelector('#check-official-direct-btn').addEventListener('click', async () => {
    await runDirectOfficialCheck(state, statusEl);
  });

  // 2) AI Google Search Grounding Check
  container.querySelector('#check-ai-search-btn').addEventListener('click', async () => {
    await runAISearchCheck(state, statusEl);
  });
}

export async function runDirectOfficialCheck(state, statusEl = null) {
  if (statusEl) statusEl.innerHTML = '<strong>Connecting to rajeduboard.rajasthan.gov.in and ncert.nic.in...</strong>';
  try {
    const res = await fetch('/api/official-check');
    if (!res.ok) throw new Error(`Server check failed (HTTP ${res.status})`);
    const data = await res.json();
    const subjectNames = state.subjects.map((s) => s.name.toLowerCase());

    const collected = [];
    const errors = [];
    for (const src of data.sources || []) {
      if (!src.ok) {
        errors.push(`${src.source}: ${src.error}`);
        continue;
      }
      for (const item of src.items || []) {
        const lower = item.title.toLowerCase();
        const affected = subjectNames.filter((sn) => lower.includes(sn));
        const affectsSyllabus =
          affected.length > 0 ||
          /syllabus|deleted|rational|curriculum|model paper|blueprint/i.test(item.title);
        collected.push({
          title: item.title,
          publicationDate: 'Verify on official portal',
          sourceName: src.source,
          sourceUrl: item.url,
          category: /model|sample|question/i.test(item.title)
            ? 'Model Paper'
            : /practical/i.test(item.title)
              ? 'Practical'
              : /syllabus|curriculum|rational/i.test(item.title)
                ? 'Syllabus'
                : 'Notification',
          summary: `Official link detected on ${src.source}. Open the source URL to read or download the full document.`,
          affectsSyllabus,
          affectedSubjects: affected,
        });
      }
    }

    mergeVerifiedUpdates(collected, data.checkedAt);
    const msg = `Checked official portals: ${collected.length} relevant link(s) found.${errors.length ? ` Warnings: ${errors.join('; ')}` : ''}`;
    if (statusEl) statusEl.textContent = msg;
    showToast(`Portal check complete (${collected.length} items)`);
  } catch (err) {
    const friendly = err.message === 'Failed to fetch'
      ? 'Could not reach the portal check service. Make sure your server is running (or deploy the latest api/ folder to Vercel) and your internet connection is active.'
      : err.message;
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--red-600)">Official check error: ${esc(friendly)}</span>`;
    showToast('Official portal check unavailable right now', 'error');
  }
}

export async function runAISearchCheck(state, statusEl = null) {
  if (statusEl) statusEl.innerHTML = '<strong>Searching official RBSE & NCERT sources via Gemini Google Search Grounding...</strong>';
  try {
    const { updates } = await fetchVerifiedAcademicUpdatesAI(state);
    const now = new Date().toISOString();
    const addedCount = mergeVerifiedUpdates(updates, now);

    if (addedCount > 0 && state.settings?.browserNotifications) {
      sendDesktopNotification('RBSE / NCERT Update Found', `${addedCount} new verified academic update(s) added.`);
    }
    if (statusEl) statusEl.textContent = `Verified search complete: ${updates.length} item(s) checked, ${addedCount} new added.`;
    showToast(`Verified ${updates.length} update(s)`);
  } catch (err) {
    if (statusEl) statusEl.innerHTML = `<span style="color:var(--red-600)">${esc(err.message)}</span>`;
    showToast(err.message, 'error');
  }
}

function mergeVerifiedUpdates(incoming, checkedAt) {
  let added = 0;
  store.update((draft) => {
    draft.updates.lastCheckedAt = checkedAt || new Date().toISOString();
    const existingKeys = new Set(
      draft.updates.items.map((u) => `${(u.title || '').toLowerCase()}|${u.sourceUrl || ''}`)
    );

    for (const raw of incoming || []) {
      if (!raw?.title || !raw?.sourceUrl) continue;
      const key = `${raw.title.toLowerCase()}|${raw.sourceUrl}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      draft.updates.items.unshift({
        id: uid('upd'),
        title: raw.title,
        publicationDate: raw.publicationDate || 'Not specified',
        sourceName: raw.sourceName || 'Official Source',
        sourceUrl: raw.sourceUrl,
        category: raw.category || 'Notification',
        summary: raw.summary || '',
        affectsSyllabus: Boolean(raw.affectsSyllabus),
        affectedSubjects: Array.isArray(raw.affectedSubjects) ? raw.affectedSubjects : [],
        read: false,
        fetchedAt: checkedAt || new Date().toISOString(),
      });
      added++;
    }
  });
  return added;
}
