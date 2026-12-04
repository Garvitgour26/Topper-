import { computeAnalytics } from './analytics.js';
import { store, todayISO, uid } from './store.js';
import { firebaseSync } from './firebase.js';

const DEVICE_ID_KEY = 'topper_device_id';

export function getOrCreateDeviceInfo() {
  let deviceId = '';
  try {
    deviceId = localStorage.getItem(DEVICE_ID_KEY) || '';
    if (!deviceId) {
      deviceId = uid('dev');
      localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
  } catch {
    deviceId = uid('dev');
  }

  const ua = navigator.userAgent || '';
  let os = 'Unknown Device';
  if (/Android/i.test(ua)) os = 'Android Mobile';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iPhone / iOS';
  else if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Mac OS X/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true;
  const appLabel = isStandalone ? `${browser} App` : browser;

  return {
    deviceId,
    deviceLabel: `${appLabel} on ${os}`,
  };
}

export function getNotificationPermissionState() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function requestDesktopNotifications() {
  if (!('Notification' in window)) {
    throw new Error('Browser notifications are not supported on this device.');
  }
  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

/**
 * Deliver a real OS/Device notification using Service Worker registration first (required on Android Chrome/PWA)
 * and falling back to window Notification API when SW is not yet active.
 */
export async function showSystemNotification({ title, body, tag = 'topper-alert', link = '/#dashboard' }) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;

  const options = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag,
    renotify: true,
    data: { link },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function sendDesktopNotification(title, body, link = '/#updates') {
  if (store.getState()?.settings?.notifications?.enabled === false) return Promise.resolve(false);
  return showSystemNotification({ title, body, tag: 'topper-desktop-notif', link });
}

/**
 * Triggered on every successful login/signup:
 * 1. Tracks registered devices & detects new device logins
 * 2. Formats non-sensitive security/login alert (never includes password, OTP, phone, or email)
 * 3. Saves device session & registers FCM token (when Cloud Push is enabled)
 * 4. Dispatches OS/Device notification + server-side FCM push across registered devices
 */
export async function handleLoginNotificationFlow(student, { isNewSignup = false } = {}) {
  if (!student) return null;

  const deviceInfo = getOrCreateDeviceInfo();
  const nowIso = new Date().toISOString();
  const loginTime = new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const existingDevices = Array.isArray(student.knownDevices) ? student.knownDevices : [];
  const known = existingDevices.find((d) => d.deviceId === deviceInfo.deviceId);
  const isNewDevice = !isNewSignup && existingDevices.length > 0 && !known;

  const title = isNewDevice ? 'Security Alert: New Device Login' : 'Login Successful';
  const body = isNewDevice
    ? `New device detected: ${deviceInfo.deviceLabel} · ${loginTime}`
    : `Login Successful · Device: ${deviceInfo.deviceLabel} · ${loginTime}`;

  const notifPrefs = student.settings?.notifications || { enabled: true, loginAlerts: true };
  const alertsAllowed = notifPrefs.enabled !== false && notifPrefs.loginAlerts !== false;

  // Register FCM token if Cloud Messaging & permission are ready
  const tokenRes = await firebaseSync.registerDevicePushToken(deviceInfo);

  store.update((draft) => {
    if (!Array.isArray(draft.knownDevices)) draft.knownDevices = [];
    const idx = draft.knownDevices.findIndex((d) => d.deviceId === deviceInfo.deviceId);
    const devRecord = {
      deviceId: deviceInfo.deviceId,
      deviceLabel: deviceInfo.deviceLabel,
      fcmToken: tokenRes.fcmToken || '',
      active: true,
      firstSeenAt: idx !== -1 ? draft.knownDevices[idx].firstSeenAt : nowIso,
      lastLoginAt: nowIso,
      lastLogoutAt: null,
    };
    if (idx !== -1) draft.knownDevices[idx] = devRecord;
    else draft.knownDevices.unshift(devRecord);

    if (!Array.isArray(draft.loginEvents)) draft.loginEvents = [];
    draft.loginEvents.unshift({
      id: uid('login'),
      title,
      body,
      isNewDevice,
      deviceLabel: deviceInfo.deviceLabel,
      loginTime,
      read: false,
    });
    draft.loginEvents = draft.loginEvents.slice(0, 15);
  });

  if (alertsAllowed) {
    await showSystemNotification({
      title,
      body,
      tag: isNewDevice ? 'topper-security-alert' : 'topper-login-alert',
      link: '/#settings',
    });

    // Dispatch FCM push via /api/notify for background/cross-device delivery
    await firebaseSync.sendLoginPushViaServer({
      title,
      body,
      isNewDevice,
      deviceLabel: deviceInfo.deviceLabel,
      loginTime,
      currentDeviceId: deviceInfo.deviceId,
    });
  }

  return { title, body, isNewDevice, deviceInfo };
}

/**
 * Derive actionable in-app notifications respecting the student's notification preferences.
 */
export function buildNotifications(state) {
  if (!state) return [];
  const prefs = state.settings?.notifications || {
    enabled: true,
    loginAlerts: true,
    studyReminders: true,
    dailyTargets: true,
    revisionReminders: true,
  };
  if (prefs.enabled === false) return [];

  const analytics = computeAnalytics(state);
  const dismissed = new Set(state.dismissedNotificationIds || []);
  const today = todayISO();
  const items = [];

  // 0. Login & New Device Security Alerts
  if (prefs.loginAlerts !== false) {
    for (const ev of (state.loginEvents || []).slice(0, 3)) {
      items.push({
        id: ev.id,
        type: 'security',
        priority: ev.isNewDevice ? 'high' : 'low',
        title: ev.title,
        body: ev.body,
        route: 'settings',
      });
    }
  }

  // 1. Daily Study Targets
  if (prefs.dailyTargets !== false) {
    const todayPendingPlan = analytics.todayPlanTargets.filter((t) => !t.completed);
    if (todayPendingPlan.length > 0) {
      items.push({
        id: `plan_today_${today}_${todayPendingPlan.length}`,
        type: 'target',
        priority: 'high',
        title: `${todayPendingPlan.length} Study Plan Target${todayPendingPlan.length > 1 ? 's' : ''} Pending Today`,
        body: todayPendingPlan.slice(0, 2).map((t) => `${t.subjectName}: ${t.title}`).join(' · '),
        route: 'planner',
      });
    }

    if (analytics.overduePlanTargets.length > 0) {
      items.push({
        id: `plan_overdue_${today}_${analytics.overduePlanTargets.length}`,
        type: 'warning',
        priority: 'high',
        title: `${analytics.overduePlanTargets.length} Incomplete Task${analytics.overduePlanTargets.length > 1 ? 's' : ''} from Previous Days`,
        body: 'Reschedule or complete overdue targets in your study planner.',
        route: 'planner',
      });
    }
  }

  // 2. Study Reminders (Daily Routine)
  if (prefs.studyReminders !== false) {
    const todayLog = state.dailyLogs?.[today];
    const pendingDailyGoals = (todayLog?.goals || []).filter((g) => !g.completed);
    if (pendingDailyGoals.length > 0) {
      items.push({
        id: `routine_goals_${today}_${pendingDailyGoals.length}`,
        type: 'routine',
        priority: 'medium',
        title: `${pendingDailyGoals.length} Daily Routine Goal${pendingDailyGoals.length > 1 ? 's' : ''} Remaining`,
        body: `Actual studied today: ${analytics.todayActualHours}h / ${analytics.todayPlannedHours}h target.`,
        route: 'routine',
      });
    }
  }

  // 3. Revision Reminders & Upcoming Tests
  if (prefs.revisionReminders !== false) {
    if (analytics.chaptersNeedingRevision.length > 0) {
      const names = analytics.chaptersNeedingRevision
        .slice(0, 2)
        .map((r) => r.chapter.chapterName)
        .join(', ');
      items.push({
        id: `revisions_due_${analytics.chaptersNeedingRevision.length}`,
        type: 'revision',
        priority: 'medium',
        title: `${analytics.chaptersNeedingRevision.length} Chapter${analytics.chaptersNeedingRevision.length > 1 ? 's' : ''} Need Revision`,
        body: `Priority: ${names}${analytics.chaptersNeedingRevision.length > 2 ? '…' : ''}`,
        route: 'revisions',
      });
    }

    const upcomingTests = (state.tests || []).filter(
      (t) => t.status === 'scheduled' && t.scheduledDate && t.scheduledDate >= today
    );
    if (upcomingTests.length > 0) {
      const nextTest = [...upcomingTests].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0];
      items.push({
        id: `test_upcoming_${nextTest.id}`,
        type: 'test',
        priority: 'medium',
        title: `Upcoming Test: ${nextTest.title}`,
        body: `Scheduled for ${nextTest.scheduledDate} (${nextTest.type})`,
        route: 'revisions',
      });
    }
  }

  // 4. Unread RBSE / NCERT academic updates
  const unreadUpdates = (state.updates?.items || []).filter((u) => !u.read);
  if (unreadUpdates.length > 0) {
    const relevant = unreadUpdates.filter((u) => u.affectsSyllabus).length;
    items.push({
      id: `rbse_updates_${unreadUpdates.length}`,
      type: 'update',
      priority: relevant > 0 ? 'high' : 'low',
      title: `${unreadUpdates.length} New RBSE / NCERT Update${unreadUpdates.length > 1 ? 's' : ''}`,
      body: relevant > 0 ? `${relevant} update(s) may affect your syllabus.` : unreadUpdates[0].title,
      route: 'updates',
    });
  }

  return items.map((item) => ({
    ...item,
    dismissed: dismissed.has(item.id),
  }));
}
