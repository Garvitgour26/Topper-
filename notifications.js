import { computeAnalytics } from './analytics.js';
import { todayISO } from './store.js';

/**
 * Derive real, actionable reminders from actual student state (never fake notifications).
 */
export function buildNotifications(state) {
  const analytics = computeAnalytics(state);
  const dismissed = new Set(state.dismissedNotificationIds || []);
  const today = todayISO();
  const items = [];

  // 1. Today's pending 30-day plan targets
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

  // 2. Overdue 30-day plan tasks
  if (analytics.overduePlanTargets.length > 0) {
    items.push({
      id: `plan_overdue_${today}_${analytics.overduePlanTargets.length}`,
      type: 'warning',
      priority: 'high',
      title: `${analytics.overduePlanTargets.length} Incomplete Task${analytics.overduePlanTargets.length > 1 ? 's' : ''} from Previous Days`,
      body: 'Reschedule or complete overdue targets in your 30-day planner.',
      route: 'planner',
    });
  }

  // 3. Daily routine incomplete goals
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

  // 4. Chapters needing revision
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

  // 5. Upcoming scheduled tests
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

  // 6. Unread RBSE / NCERT academic updates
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

export async function requestDesktopNotifications() {
  if (!('Notification' in window)) {
    throw new Error('Browser notifications are not supported in this browser.');
  }
  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

export function sendDesktopNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}
