import { store } from './store.js';
import { firebaseSync } from './firebase.js';
import { computeAnalytics } from './analytics.js';
import {
  buildNotifications,
  getOrCreateDeviceInfo,
  requestDesktopNotifications,
  showSystemNotification,
} from './notifications.js';
import { icon } from './components/icons.js';
import { initInstallListener, triggerInstallOrGuide } from './components/install.js';
import { openInAppLinkViewer } from './components/modal.js';
import { esc, formatSecondsHMS, isMobileDevice, isStandaloneApp, showToast } from './utils.js';

import { renderAuthGate } from './views/auth.js';
import { renderDashboard } from './views/dashboard.js';
import { renderOnboarding } from './views/onboarding.js';
import { renderMasterLesson } from './views/master-lesson.js';
import { renderNotebook } from './views/notebook.js';
import { renderSyllabus } from './views/syllabus.js';
import { renderPlanner } from './views/planner.js';
import { renderRoutine, studyTimer, getTimerSeconds } from './views/routine.js';
import { renderProgress } from './views/progress.js';
import { renderRevisions } from './views/revisions.js';
import { renderUpdates, runDirectOfficialCheck, runAISearchCheck } from './views/updates.js';
import { renderAssistant } from './views/assistant.js';
import { renderSettings } from './views/settings.js';

const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', subtitle: 'Topper · Personal Study Overview', icon: 'dashboard', render: renderDashboard },
  { id: 'masterLesson', label: 'AI Master Lesson', subtitle: '1-Prompt Complete Chapter Research & Exam Prep', icon: 'sparkles', render: renderMasterLesson },
  { id: 'notebook', label: 'NotebookLM Studio', subtitle: 'Source-Grounded Study Research & Audio Overview', icon: 'progress', render: renderNotebook },
  { id: 'syllabus', label: 'Syllabus Manager', subtitle: 'Official RBSE Verification & Chapter Tracking', icon: 'syllabus', render: renderSyllabus },
  { id: 'planner', label: '7 / 15 / 30-Day Plan', subtitle: 'AI File Upload, Auto-Distribute & Calendar', icon: 'planner', render: renderPlanner },
  { id: 'routine', label: 'Daily Routine', subtitle: 'Study Hours, Timer & Targets', icon: 'routine', render: renderRoutine },
  { id: 'progress', label: 'Book Progress', subtitle: 'Subject & Book Chapter Tracker', icon: 'progress', render: renderProgress },
  { id: 'revisions', label: 'Revisions & Tests', subtitle: 'R1–R4 Tracking & Practice Tests', icon: 'revisions', render: renderRevisions },
  { id: 'updates', label: 'RBSE & NCERT Updates', subtitle: 'Verified Official Announcements', icon: 'updates', render: renderUpdates },
  { id: 'assistant', label: 'AI Study Assistant', subtitle: 'Smart Search, Exam Prep & Personal Syllabus Tutor', icon: 'assistant', render: renderAssistant },
  { id: 'onboarding', label: 'Stream & Syllabus Setup', subtitle: 'Class, Stream, Subjects & Official Auto-Fetch', icon: 'sparkles', render: renderOnboarding },
  { id: 'settings', label: 'Profile & Account', subtitle: 'Academic Profile, Subjects & Cloud Sync', icon: 'settings', render: renderSettings },
];

let currentRoute = 'dashboard';

function navigate(routeId) {
  if (!ROUTES.some((r) => r.id === routeId)) routeId = 'dashboard';
  currentRoute = routeId;
  window.location.hash = routeId;
  closeMobileSidebar();
  renderApp();
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.add('hidden');
}

function renderSidebar(state, a) {
  const profileEl = document.getElementById('sidebar-profile-card');
  const p = state.profile;
  profileEl.innerHTML = `
    <div class="between">
      <div class="sp-name">${esc(p.studentName || 'Student')}</div>
      <span class="badge badge-green" style="font-size:10px;">${esc(p.stream || 'Arts')}</span>
    </div>
    <div class="sp-meta">Class ${esc(p.className)} · ${esc(p.board)}</div>
    <div class="sp-meta">${esc(p.medium)} Medium · ${esc(p.session)}</div>
  `;

  const navEl = document.getElementById('sidebar-nav');
  const unreadUpdates = (state.updates?.items || []).filter((u) => !u.read).length;

  navEl.innerHTML = ROUTES.map((r) => {
    let badge = '';
    if (r.id === 'syllabus' && a.totalChapters > 0) badge = `${a.overallCompletionPct}%`;
    if (r.id === 'planner' && a.todayPlanTargets.length > 0) badge = `${a.todayPlanTargets.filter((t) => !t.completed).length}`;
    if (r.id === 'updates' && unreadUpdates > 0) badge = `${unreadUpdates}`;

    return `
      <button class="nav-item ${currentRoute === r.id ? 'active' : ''}" data-route="${r.id}">
        <span class="nav-item-left">${icon(r.icon, 17)} <span>${esc(r.label)}</span></span>
        ${badge ? `<span class="nav-pill">${esc(badge)}</span>` : ''}
      </button>
    `;
  }).join('');

  navEl.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });
}

function renderNotifications(state) {
  const all = buildNotifications(state);
  const active = all.filter((n) => !n.dismissed);
  const badge = document.getElementById('notif-badge');
  const list = document.getElementById('notif-list');

  if (active.length > 0) {
    badge.textContent = String(active.length);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  if (active.length === 0) {
    list.innerHTML = '<div class="empty-mini">All caught up! No pending alerts right now.</div>';
    return;
  }

  list.innerHTML = active.map((n) => `
    <div class="notif-item" data-route="${esc(n.route)}">
      <div class="between">
        <span class="notif-item-title">${esc(n.title)}</span>
        <span class="badge ${n.priority === 'high' ? 'badge-red' : n.priority === 'medium' ? 'badge-amber' : 'badge-gray'}">${esc(n.priority)}</span>
      </div>
      <div class="notif-item-body">${esc(n.body)}</div>
    </div>
  `).join('');

  list.querySelectorAll('.notif-item').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById('notif-popover').classList.add('hidden');
      navigate(el.dataset.route);
    });
  });
}

function renderApp() {
  const authGate = document.getElementById('auth-gate');
  const appShell = document.getElementById('app');
  const state = store.getState();

  if (!state) {
    appShell.classList.add('hidden');
    authGate.classList.remove('hidden');
    renderAuthGate(authGate, {
      onAuthenticated: () => {
        const s = store.getState();
        currentRoute = s?.profile?.onboardingComplete ? 'dashboard' : 'onboarding';
        renderApp();
      },
    });
    return;
  }

  authGate.classList.add('hidden');
  appShell.classList.remove('hidden');

  if (!state.profile.onboardingComplete && currentRoute !== 'onboarding') {
    currentRoute = 'onboarding';
  }

  const a = computeAnalytics(state);
  const routeObj = ROUTES.find((r) => r.id === currentRoute) || ROUTES[0];

  document.getElementById('page-title').textContent = routeObj.label;
  document.getElementById('page-subtitle').textContent = routeObj.subtitle;

  renderSidebar(state, a);
  renderNotifications(state);

  const main = document.getElementById('main-content');
  routeObj.render(main, { navigate });
}

function updateTimerDisplays() {
  const secs = getTimerSeconds();
  const formatted = formatSecondsHMS(secs);
  const miniPill = document.getElementById('mini-timer-pill');
  const miniDisp = document.getElementById('mini-timer-display');
  const routineDisp = document.getElementById('routine-timer-display');

  if (miniPill && miniDisp) {
    if (studyTimer.running || secs > 0) {
      miniPill.classList.remove('hidden');
      miniDisp.textContent = formatted;
    } else {
      miniPill.classList.add('hidden');
    }
  }
  if (routineDisp) {
    routineDisp.textContent = formatted;
  }
}

function applyTheme(theme) {
  const mode = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', mode);
  try { localStorage.setItem('topper_theme', mode); } catch {}
  const btn = document.getElementById('theme-toggle-btn');
  if (btn) {
    btn.innerHTML = mode === 'dark'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  }
}

export function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}

async function bootstrap() {
  applyTheme(localStorage.getItem('topper_theme') || 'light');

  const initialHash = window.location.hash.replace('#', '');
  if (ROUTES.some((r) => r.id === initialHash)) {
    currentRoute = initialHash;
  }

  try {
    await store.init();
  } catch (err) {
    console.warn('Store init fallback:', err);
  }
  store.subscribe(() => renderApp());

  // Render UI immediately so Chrome never waits on network/cloud config before mounting
  renderApp();

  firebaseSync.setCallbacks({
    onStatusChange: ({ status, message }) => {
      const pill = document.getElementById('sync-status-pill');
      const txt = document.getElementById('sync-status-text');
      if (txt) txt.textContent = message;
      if (pill) {
        pill.className = `sync-pill ${status === 'error' ? 'error' : status === 'signed-out' ? 'warn' : ''}`;
      }
    },
    onAuthUser: async (user) => {
      const cur = store.getState();
      if (!cur || cur.auth?.uid !== user.uid) {
        store.hydrateCloudStudent(user.uid, user.email || user.phoneNumber || 'Google User', 'google', null, user.displayName || '');
      }
    },
    onRemoteStudent: (uid, remoteStudent) => {
      const cur = store.getState();
      const localUpdated = new Date(cur?.updatedAt || 0).getTime();
      const remoteUpdated = new Date(remoteStudent?.updatedAt || 0).getTime();
      if (!cur || remoteUpdated > localUpdated) {
        store.hydrateCloudStudent(uid, remoteStudent.auth?.identifier || '', remoteStudent.auth?.method || 'google', remoteStudent);
        showToast('Synced your progress from Google Cloud');
      }
    },
    onForegroundPush: async (payload) => {
      const title = payload?.notification?.title || payload?.data?.title || 'Topper Security Alert';
      const body = payload?.notification?.body || payload?.data?.body || 'New activity on your Topper account.';
      const link = payload?.data?.link || '/#dashboard';
      showToast(`${title}: ${body}`);
      if (store.getState()?.settings?.notifications?.enabled !== false) {
        await showSystemNotification({ title, body, tag: payload?.data?.tag || 'topper-push', link });
      }
    },
  });

  store.setCloudSyncHandler((studentState) => firebaseSync.pushStudentToCloud(studentState));
  firebaseSync.initFromServer().catch(() => {});

  document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme);

  document.getElementById('open-sidebar-btn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.remove('hidden');
  });
  document.getElementById('close-sidebar-btn').addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

  document.getElementById('mini-timer-pill').addEventListener('click', () => navigate('routine'));

  const notifBtn = document.getElementById('notif-toggle-btn');
  const notifPop = document.getElementById('notif-popover');
  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    notifPop.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!notifPop.contains(e.target) && e.target !== notifBtn) {
      notifPop.classList.add('hidden');
    }
  });

  document.getElementById('mark-notifs-read-btn').addEventListener('click', () => {
    const activeIds = buildNotifications(store.getState()).map((n) => n.id);
    store.update((draft) => {
      draft.dismissedNotificationIds = [...new Set([...(draft.dismissedNotificationIds || []), ...activeIds])];
    });
  });

  document.getElementById('enable-browser-notif-btn').addEventListener('click', async () => {
    try {
      const ok = await requestDesktopNotifications();
      store.update((draft) => {
        draft.settings.browserNotifications = ok;
        if (!draft.settings.notifications) draft.settings.notifications = {};
        draft.settings.notifications.enabled = ok;
      });
      if (ok && firebaseSync.isConfigured()) {
        await firebaseSync.registerDevicePushToken(getOrCreateDeviceInfo());
      }
      showToast(ok ? 'Device notifications enabled' : 'Notifications blocked — open Settings for help');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  window.addEventListener('hashchange', () => {
    const next = window.location.hash.replace('#', '');
    if (ROUTES.some((r) => r.id === next) && next !== currentRoute) {
      currentRoute = next;
      renderApp();
    }
  });

  setInterval(updateTimerDisplays, 1000);

  initInstallListener();
  const installBtn = document.getElementById('pwa-install-btn');
  installBtn?.addEventListener('click', triggerInstallOrGuide);
  if (installBtn && isStandaloneApp()) {
    installBtn.classList.add('hidden');
  }

  // Phone In-App Isolation:
  // - Laptop / Desktop browser: works normally in browser (external links open new browser tabs)
  // - Phone (App / Standalone / Mobile): keeps ALL navigation & external links strictly inside Topper App so phone browser never launches
  document.addEventListener('click', (e) => {
    const anchor = e.target?.closest?.('a[href]');
    if (!anchor) return;
    if (!isMobileDevice() && !isStandaloneApp()) return;

    const href = anchor.getAttribute('href') || '';
    if (!href || href.startsWith('#')) {
      const targetRoute = href.replace(/^#/, '');
      if (targetRoute && ROUTES.some((r) => r.id === targetRoute)) {
        e.preventDefault();
        navigate(targetRoute);
      }
      return;
    }

    try {
      const parsed = new URL(href, window.location.origin);
      if (parsed.origin === window.location.origin) {
        e.preventDefault();
        const hashRoute = parsed.hash.replace(/^#/, '');
        if (ROUTES.some((r) => r.id === hashRoute)) navigate(hashRoute);
        return;
      }
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        e.preventDefault();
        openInAppLinkViewer({
          url: parsed.href,
          title: (anchor.textContent || 'Official Resource').trim().slice(0, 60),
        });
      }
    } catch {
      // Ignore invalid anchor URL
    }
  }, true);

  // If opened inside Phone browser (not yet installed as standalone App), show subtle quick Install App notice bar
  if (isMobileDevice() && !isStandaloneApp()) {
    const existing = document.getElementById('phone-app-only-banner');
    if (!existing) {
      const banner = document.createElement('div');
      banner.id = 'phone-app-only-banner';
      banner.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:900;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:var(--green-800,#166534);color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.22);font-size:12.5px;';
      banner.innerHTML = `
        <span><strong>Topper App Mode:</strong> Phone me browser ke bajay installed Topper App me chalayein.</span>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button type="button" id="banner-install-app-btn" class="btn btn-sm" style="background:#fff;color:#14532d;border:0;font-weight:700;">Install App</button>
          <button type="button" id="banner-close-app-btn" style="background:transparent;border:0;color:#fff;font-size:16px;padding:0 4px;cursor:pointer;" aria-label="Dismiss">×</button>
        </div>
      `;
      document.body.appendChild(banner);
      banner.querySelector('#banner-install-app-btn')?.addEventListener('click', triggerInstallOrGuide);
      banner.querySelector('#banner-close-app-btn')?.addEventListener('click', () => banner.remove());
    }
  }

  const st = store.getState();
  if (st?.updates?.autoCheckEnabled && st?.updates?.lastCheckedAt) {
    const elapsedHrs = (Date.now() - new Date(st.updates.lastCheckedAt).getTime()) / 3600000;
    if (elapsedHrs >= 24) {
      if (firebaseSync.hasServerAI) runAISearchCheck(st);
      else runDirectOfficialCheck(st);
    }
  }
}

bootstrap();
