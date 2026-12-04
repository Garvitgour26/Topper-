import { store, uid } from '../store.js';
import { firebaseSync } from '../firebase.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { esc, showToast } from '../utils.js';

export function renderSettings(container, { navigate } = {}) {
  const state = store.getState();

  container.innerHTML = `
    <div class="stack-lg">
      <!-- Account & Automatic Sync Status -->
      <div class="card">
        <div class="between">
          <div>
            <span class="badge badge-green">Account Active</span>
            <h2 class="card-title" style="font-size:17px;margin-top:6px;">${esc(state.profile.studentName || 'Student')} (${esc(state.auth?.identifier || 'Signed In')})</h2>
            <p class="card-sub">Sync Status: <strong>${esc(firebaseSync.statusMessage)}</strong> · All study progress saves automatically.</p>
          </div>
          <div class="row">
            ${navigate ? `<button id="settings-run-wizard-btn" class="btn btn-secondary btn-sm">${icon('sparkles', 14)} Change Stream & Auto-Fetch Syllabus</button>` : ''}
            <button id="settings-logout-btn" class="btn btn-danger btn-sm">Logout</button>
          </div>
        </div>
      </div>

      <!-- Student Profile -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Student Profile & Academic Details</h3>
            <p class="card-sub">${esc(state.profile.board)} · Class ${esc(state.profile.className)} ${esc(state.profile.stream || 'Arts')} · ${esc(state.profile.medium)} Medium</p>
          </div>
        </div>
        <form id="profile-form" class="form-grid">
          <div class="form-group">
            <label class="form-label">Student Name</label>
            <input name="studentName" class="input" placeholder="Enter your name" value="${esc(state.profile.studentName || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Class</label>
            <select name="className" class="select">
              <option value="12th" ${state.profile.className === '12th' ? 'selected' : ''}>12th</option>
              <option value="11th" ${state.profile.className === '11th' ? 'selected' : ''}>11th</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Board</label>
            <input name="board" class="input" value="${esc(state.profile.board || 'RBSE (Rajasthan Board)')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Medium</label>
            <select name="medium" class="select">
              <option value="English" ${state.profile.medium === 'English' ? 'selected' : ''}>English</option>
              <option value="Hindi" ${state.profile.medium === 'Hindi' ? 'selected' : ''}>Hindi</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Stream</label>
            <select name="stream" class="select">
              ${['Arts', 'Science', 'Commerce'].map((st) => `<option value="${st}" ${(state.profile.stream || 'Arts') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Academic Session</label>
            <input name="session" class="input" value="${esc(state.profile.session || '2026–2027')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Board Exam Target (%)</label>
            <input name="targetPercentage" type="number" min="50" max="100" class="input" value="${Number(state.profile.targetPercentage || 85)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Daily Study Hours Goal</label>
            <input name="defaultDailyHours" type="number" step="0.5" min="1" max="16" class="input" value="${Number(state.settings.defaultDailyHours || 6)}" />
          </div>
          <div class="form-group full">
            <label class="form-label">Board Exam Start Date (optional countdown)</label>
            <input name="examStartDate" type="date" class="input" value="${esc(state.profile.examStartDate || '')}" />
          </div>
          <div class="form-group full" style="align-items:flex-end;">
            <button type="submit" class="btn btn-primary">Save Profile</button>
          </div>
        </form>
      </div>

      <!-- Subjects Management -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Subjects Management</h3>
            <p class="card-sub">Add, edit, or remove your subjects anytime</p>
          </div>
          <button id="add-subject-btn" class="btn btn-primary btn-sm">${icon('plus', 15)} Add Subject</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Subject Name</th>
                <th>Daily Target</th>
                <th>Practical</th>
                <th>Color</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.subjects.map((s) => `
                <tr>
                  <td><strong>${esc(s.name)}</strong></td>
                  <td>${Number(s.dailyTargetHours || 1)} ${Number(s.dailyTargetHours || 1) === 1 ? 'hr' : 'hrs'}/day</td>
                  <td>${s.hasPractical ? '<span class="badge badge-green">Yes</span>' : '<span class="badge badge-gray">No</span>'}</td>
                  <td><span style="display:inline-block;width:18px;height:18px;border-radius:6px;background:${esc(s.color || '#16a34a')}"></span></td>
                  <td>
                    <div class="row" style="gap:6px;">
                      <button class="btn btn-ghost btn-sm edit-subj-btn" data-id="${esc(s.id)}">${icon('edit', 14)} Edit</button>
                      <button class="btn btn-danger btn-sm del-subj-btn" data-id="${esc(s.id)}">${icon('trash', 14)} Remove</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#settings-run-wizard-btn')?.addEventListener('click', () => navigate?.('onboarding'));

  container.querySelector('#settings-logout-btn').addEventListener('click', async () => {
    await firebaseSync.signOut();
    store.logout();
    showToast('Logged out safely');
  });

  container.querySelector('#profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.update((draft) => {
      draft.profile.studentName = String(fd.get('studentName') || '').trim();
      draft.profile.className = String(fd.get('className') || '12th').trim();
      draft.profile.board = String(fd.get('board') || 'RBSE (Rajasthan Board)').trim();
      draft.profile.medium = String(fd.get('medium') || 'English').trim();
      draft.profile.stream = String(fd.get('stream') || 'Arts').trim();
      draft.profile.session = String(fd.get('session') || '2026–2027').trim();
      draft.profile.targetPercentage = Number(fd.get('targetPercentage') || 85);
      draft.profile.examStartDate = String(fd.get('examStartDate') || '');
      draft.settings.defaultDailyHours = Number(fd.get('defaultDailyHours') || 6);
    });
    showToast('Student profile saved');
  });

  container.querySelector('#add-subject-btn').addEventListener('click', () => openSubjectModal(null));
  container.querySelectorAll('.edit-subj-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.subjects.find((x) => x.id === btn.dataset.id);
      if (s) openSubjectModal(s);
    });
  });
  container.querySelectorAll('.del-subj-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.subjects.find((x) => x.id === btn.dataset.id);
      if (!s) return;
      openModal({
        title: `Remove "${s.name}"?`,
        width: '420px',
        bodyHtml: `<p>Removing this subject hides it from your active list.</p>`,
        footerHtml: `
          <button class="btn btn-ghost" data-close="1">Cancel</button>
          <button id="confirm-del-subj" class="btn btn-danger">Remove Subject</button>
        `,
        onMount(root, close) {
          root.querySelector('#confirm-del-subj').addEventListener('click', () => {
            store.update((draft) => {
              draft.subjects = draft.subjects.filter((x) => x.id !== s.id);
            });
            showToast(`Removed ${s.name}`);
            close();
          });
        },
      });
    });
  });
}

function openSubjectModal(existing) {
  const isEdit = Boolean(existing);
  openModal({
    title: isEdit ? `Edit Subject: ${existing.name}` : 'Add New Subject',
    width: '460px',
    bodyHtml: `
      <form id="subject-form" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Subject Name</label>
          <input name="name" class="input" placeholder="e.g. History / Economics" value="${esc(existing?.name || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Daily Target Hours</label>
          <input name="dailyTargetHours" type="number" step="0.5" min="0.5" max="10" class="input" value="${Number(existing?.dailyTargetHours || 1)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Theme Color</label>
          <input name="color" type="color" class="input" style="height:40px;padding:4px;" value="${esc(existing?.color || '#16a34a')}" />
        </div>
        <div class="form-group full">
          <label class="row" style="cursor:pointer;">
            <input type="checkbox" name="hasPractical" ${existing?.hasPractical ? 'checked' : ''} />
            <span>Includes RBSE Practical Examination</span>
          </label>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost" data-close="1">Cancel</button>
      <button type="submit" form="subject-form" class="btn btn-primary">${isEdit ? 'Save Subject' : 'Add Subject'}</button>
    `,
    onMount(root, close) {
      root.querySelector('#subject-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        const dailyTargetHours = Number(fd.get('dailyTargetHours') || 1);
        const color = String(fd.get('color') || '#16a34a');
        const hasPractical = fd.get('hasPractical') === 'on';

        store.update((draft) => {
          if (isEdit) {
            const s = draft.subjects.find((x) => x.id === existing.id);
            if (s) {
              s.name = name;
              s.dailyTargetHours = dailyTargetHours;
              s.color = color;
              s.hasPractical = hasPractical;
            }
          } else {
            draft.subjects.push({
              id: uid('subj'),
              name,
              dailyTargetHours,
              color,
              hasPractical,
            });
          }
        });
        showToast(isEdit ? 'Subject updated' : 'Subject added');
        close();
      });
    },
  });
}
