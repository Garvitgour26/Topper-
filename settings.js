import { store, uid } from '../store.js';
import { firebaseSync } from '../firebase.js';
import { openModal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import {
  getNotificationPermissionState,
  getOrCreateDeviceInfo,
  requestDesktopNotifications,
  showSystemNotification,
} from '../notifications.js';
import { esc, showToast } from '../utils.js';

const NOTIF_TOGGLE_ITEMS = [
  { key: 'enabled', label: 'Enable / Disable Notifications', desc: 'Master switch for all push, desktop, and in-app reminders.' },
  { key: 'loginAlerts', label: 'Login Alerts', desc: 'Notify on successful sign-in and warn on new mobile/device logins.' },
  { key: 'studyReminders', label: 'Study Reminders', desc: 'Session timers, scheduled study slots, and overdue topic nudges.' },
  { key: 'dailyTargets', label: 'Daily Study Targets', desc: 'Progress alerts for your daily hours and chapter goal.' },
  { key: 'revisionReminders', label: 'Revision Reminders', desc: 'Spaced-repetition & quiz revision alerts.' },
];

function renderNotificationSettingsCards() {
  const stu = store.getState() || {};
  const notifPrefs = stu.settings?.notifications || {};
  const perm = getNotificationPermissionState();
  const currentDevice = getOrCreateDeviceInfo();
  const knownDevices = Array.isArray(stu.knownDevices) ? stu.knownDevices : [];
  const loginEvents = Array.isArray(stu.loginEvents) ? stu.loginEvents : [];

  const permLabel = perm === 'granted'
    ? 'Allowed (Active)'
    : perm === 'denied'
      ? 'Blocked in Browser'
      : perm === 'unsupported'
        ? 'Not Supported on This Browser'
        : 'Permission Not Requested Yet';
  const permBadgeClass = perm === 'granted' ? 'badge badge-success' : perm === 'denied' ? 'badge badge-danger' : 'badge';

  const deniedHelpHtml = perm === 'denied' ? `
    <div id="notif-denied-help" style="margin-top:12px;padding:12px 14px;border-radius:10px;border:1px solid rgba(239,68,68,.35);background:rgba(239,68,68,.08);font-size:13px;line-height:1.5">
      <strong>Notifications are currently blocked by your browser/device. How to enable:</strong>
      <ul style="margin:6px 0 0 18px;padding:0">
        <li><strong>Android Chrome / Installed Topper App:</strong> Tap the lock/tune icon in the address bar (or long-press the Topper app icon -> <em>App info -> Notifications</em>), open <em>Permissions / Site settings -> Notifications</em>, set to <strong>Allow</strong>, then reload.</li>
        <li><strong>Desktop Chrome / Edge:</strong> Click the padlock/tune icon to the left of the URL -> turn ON <strong>Notifications</strong> -> reload this page.</li>
      </ul>
    </div>
  ` : '';

  const togglesHtml = NOTIF_TOGGLE_ITEMS.map((item) => {
    const checked = notifPrefs[item.key] !== false;
    return `
      <label class="row" style="justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:10px;cursor:pointer;gap:12px">
        <div style="min-width:0">
          <div style="font-weight:600;font-size:14px">${esc(item.label)}</div>
          <div class="muted" style="font-size:12px">${esc(item.desc)}</div>
        </div>
        <input type="checkbox" class="notif-pref-toggle" data-notif-key="${esc(item.key)}" ${checked ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--primary);flex-shrink:0" />
      </label>
    `;
  }).join('');

  const devicesHtml = knownDevices.length ? knownDevices.map((dev) => {
    const isCurrent = dev.deviceId === currentDevice.deviceId;
    const isActive = dev.active !== false;
    const lastSeen = dev.lastLoginAt ? new Date(dev.lastLoginAt).toLocaleString() : 'Unknown';
    return `
      <div class="row" style="justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:10px;gap:10px;flex-wrap:wrap">
        <div style="min-width:0">
          <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
            <strong>${esc(dev.deviceLabel || 'Web Device')}</strong>
            ${isCurrent ? '<span class="badge">This Device</span>' : ''}
            <span class="badge ${isActive ? 'badge-success' : ''}">${isActive ? 'Active' : 'Logged Out'}</span>
          </div>
          <div class="muted" style="font-size:12px;margin-top:2px">
            Last Login: ${esc(lastSeen)}${dev.pushEnabled ? ' · Web Push Ready' : ''}${dev.lastLogoutAt && !isActive ? ` · Logged out: ${esc(new Date(dev.lastLogoutAt).toLocaleString())}` : ''}
          </div>
        </div>
        ${!isCurrent ? `<button type="button" class="btn btn-secondary btn-sm remove-device-btn" data-device-id="${esc(dev.deviceId)}">Remove Device</button>` : ''}
      </div>
    `;
  }).join('') : '<p class="muted" style="font-size:13px">No devices recorded yet. Your current device will appear on your next login.</p>';

  const eventsHtml = loginEvents.length ? `
    <div style="margin-top:14px">
      <div style="font-weight:600;font-size:13px;margin-bottom:6px">Recent Login & Security Alerts</div>
      <div class="stack" style="gap:6px">
        ${loginEvents.slice(0, 5).map((ev) => `
          <div style="padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-size:12px">
            <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
              <strong>${esc(ev.title || 'Login Successful')}</strong>
              <span class="muted">${esc(ev.loginTime ? new Date(ev.loginTime).toLocaleString() : '')}</span>
            </div>
            <div class="muted" style="margin-top:2px">${esc(ev.body || ev.deviceLabel || '')}</div>
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  return `
    <div class="card" id="notification-settings-card">
      <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <div>
          <h3 style="margin:0">${icon('bell', 18)} Notification Settings &amp; Permissions</h3>
          <div class="muted" style="font-size:13px;margin-top:4px">
            Browser / Device Permission: <span id="notif-permission-badge" class="${permBadgeClass}">${esc(permLabel)}</span>
          </div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" id="settings-request-notif-btn" class="btn btn-primary btn-sm">
            ${perm === 'granted' ? 'Sync Push Token' : 'Enable Device Notifications'}
          </button>
          <button type="button" id="settings-test-notif-btn" class="btn btn-secondary btn-sm">
            Send Test Notification
          </button>
        </div>
      </div>
      ${deniedHelpHtml}
      <div class="stack" style="gap:8px;margin-top:10px">
        ${togglesHtml}
      </div>
    </div>

    <div class="card" id="registered-devices-card">
      <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <div>
          <h3 style="margin:0">${icon('shield', 18)} Registered Devices &amp; Active Sessions</h3>
          <div class="muted" style="font-size:13px;margin-top:2px">Current device: ${esc(currentDevice.deviceLabel)}</div>
        </div>
      </div>
      <div class="stack" style="gap:8px">
        ${devicesHtml}
      </div>
      ${eventsHtml}
    </div>
  `;
}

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
      ${renderNotificationSettingsCards()}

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
              ${['12th', '11th', '10th', '9th', '8th', '7th', '6th', 'Other'].map((c) => `<option value="${c}" ${state.profile.className === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Board</label>
            <input name="board" list="board-presets" class="input" value="${esc(state.profile.board || 'RBSE (Rajasthan Board)')}" required />
            <datalist id="board-presets">
              <option value="RBSE (Rajasthan Board)"></option>
              <option value="CBSE (NCERT)"></option>
              <option value="ICSE / ISC"></option>
              <option value="State Board / Other"></option>
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-label">Medium</label>
            <select name="medium" class="select">
              ${['English', 'Hindi', 'Hinglish'].map((m) => `<option value="${m}" ${state.profile.medium === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Stream</label>
            <select name="stream" class="select">
              ${['Arts', 'Science', 'Commerce', 'Foundation (Class 6-10)', 'Other'].map((st) => `<option value="${st}" ${(state.profile.stream || 'Arts') === st ? 'selected' : ''}>${st}</option>`).join('')}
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
    const { deviceId } = getOrCreateDeviceInfo();
    await firebaseSync.signOut(deviceId);
    store.logout(deviceId);
    showToast('Logged out safely');
  });

  container.querySelectorAll('.notif-pref-toggle').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.notifKey;
      const checked = Boolean(input.checked);
      store.update((draft) => {
        if (!draft.settings.notifications) draft.settings.notifications = {};
        draft.settings.notifications[key] = checked;
        if (key === 'enabled') draft.settings.browserNotifications = checked;
      });
      showToast('Notification preferences updated');
    });
  });

  container.querySelector('#settings-request-notif-btn')?.addEventListener('click', async () => {
    try {
      const ok = await requestDesktopNotifications();
      const deviceInfo = getOrCreateDeviceInfo();
      let tokenSaved = false;
      if (ok && firebaseSync.isConfigured()) {
        const res = await firebaseSync.registerDevicePushToken(deviceInfo);
        tokenSaved = Boolean(res?.ok && res?.token);
      }
      store.update((draft) => {
        draft.settings.browserNotifications = ok;
        if (!draft.settings.notifications) draft.settings.notifications = {};
        draft.settings.notifications.enabled = ok;
        if (tokenSaved && Array.isArray(draft.knownDevices)) {
          const found = draft.knownDevices.find((d) => d.deviceId === deviceInfo.deviceId);
          if (found) found.pushEnabled = true;
        }
      });
      if (!ok) {
        showToast('Notification permission blocked — see instructions in Settings', 'error');
      } else {
        showToast(tokenSaved ? 'Device Web Push registered' : 'Browser & device notifications enabled');
      }
    } catch (err) {
      showToast(err.message || 'Could not enable notifications', 'error');
    }
  });

  container.querySelector('#settings-test-notif-btn')?.addEventListener('click', async () => {
    const dev = getOrCreateDeviceInfo();
    const ok = await showSystemNotification({
      title: 'Topper Test Notification',
      body: `Notifications active on ${dev.deviceLabel} (${new Date().toLocaleTimeString()}).`,
      tag: 'topper-test-notif',
      link: '/#settings',
    });
    showToast(ok ? 'Test notification dispatched to your device' : 'Enable browser notification permission first');
  });

  container.querySelectorAll('.remove-device-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.deviceId;
      store.update((draft) => {
        draft.knownDevices = (draft.knownDevices || []).filter((d) => d.deviceId !== targetId);
      });
      showToast('Device removed from your account');
    });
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
