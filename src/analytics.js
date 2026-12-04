import { todayISO, addDaysISO } from './store.js';

export function computeAnalytics(state) {
  const today = todayISO();
  const subjects = state.subjects || [];
  const chapters = state.chapters || [];
  const tests = state.tests || [];
  const dailyLogs = state.dailyLogs || {};

  // 1. Syllabus & Weighted Topic Progress (strictly from explicit student entries)
  const totalChapters = chapters.length;
  const completedChapters = chapters.filter((c) => c.status === 'Completed').length;
  const studyingChapters = chapters.filter((c) => c.status === 'Currently Studying').length;
  const difficultChaptersList = chapters.filter((c) => c.status === 'Difficult Chapter');
  const needsRevisionStatusList = chapters.filter((c) => c.status === 'Needs Revision');
  const overallCompletionPct = totalChapters ? Math.round((completedChapters / totalChapters) * 100) : 0;

  // Topic-weighted completion %
  let totalTopicsSum = 0;
  let completedTopicsSum = 0;
  for (const ch of chapters) {
    const t = Math.max(0, Number(ch.totalTopics || 0));
    const c = ch.status === 'Completed' ? t : Math.min(t, Math.max(0, Number(ch.completedTopics || 0)));
    totalTopicsSum += t;
    completedTopicsSum += c;
  }
  const topicCompletionPct = totalTopicsSum > 0 ? Math.round((completedTopicsSum / totalTopicsSum) * 100) : overallCompletionPct;

  // Test scores per chapter & subject
  const completedTests = tests.filter((t) => t.status !== 'scheduled' && t.totalMarks > 0);
  const chapterTestMap = new Map();
  const subjectTestMap = new Map();

  for (const t of completedTests) {
    const pct = (t.scoredMarks / t.totalMarks) * 100;
    if (t.chapterId) {
      if (!chapterTestMap.has(t.chapterId)) chapterTestMap.set(t.chapterId, []);
      chapterTestMap.get(t.chapterId).push(pct);
    }
    if (t.subjectId) {
      if (!subjectTestMap.has(t.subjectId)) subjectTestMap.set(t.subjectId, []);
      subjectTestMap.get(t.subjectId).push(pct);
    }
  }

  // Revision counts & auto-identification
  const revCounts = { r1: 0, r2: 0, r3: 0, r4: 0 };
  const chaptersRevisedSet = new Set();
  const chaptersNeedingRevision = [];
  const chaptersNeedingPractice = [];

  for (const ch of chapters) {
    const revs = ch.revisions || {};
    let revDoneCount = 0;
    for (const k of ['r1', 'r2', 'r3', 'r4']) {
      if (revs[k]?.done) {
        revCounts[k]++;
        revDoneCount++;
        chaptersRevisedSet.add(ch.id);
      }
    }

    const chScores = chapterTestMap.get(ch.id) || [];
    const avgChScore = chScores.length ? chScores.reduce((a, b) => a + b, 0) / chScores.length : null;

    const lastDates = [ch.lastStudiedAt, revs.r1?.date, revs.r2?.date, revs.r3?.date, revs.r4?.date].filter(Boolean);
    let daysSinceTouch = null;
    if (lastDates.length) {
      const latestMs = Math.max(...lastDates.map((d) => new Date(d).getTime()));
      daysSinceTouch = Math.floor((Date.now() - latestMs) / 86400000);
    }

    const reasons = [];
    if (ch.status === 'Needs Revision') reasons.push('Marked Needs Revision');
    if (ch.status === 'Difficult Chapter') reasons.push('Marked Difficult');
    if (avgChScore !== null && avgChScore < 70) reasons.push(`Low test score (${Math.round(avgChScore)}%)`);
    if (ch.status === 'Completed' && revDoneCount === 0) reasons.push('0 revisions done');
    if (ch.status === 'Completed' && daysSinceTouch !== null && daysSinceTouch >= 10 && revDoneCount < 4) {
      reasons.push(`${daysSinceTouch}d since last review`);
    }

    if (reasons.length > 0) {
      chaptersNeedingRevision.push({ chapter: ch, reasons, revDoneCount, avgScore: avgChScore });
    }

    if (
      ch.needsPractice ||
      ch.status === 'Difficult Chapter' ||
      ch.status === 'Needs Revision' ||
      (avgChScore !== null && avgChScore < 65)
    ) {
      chaptersNeedingPractice.push({ chapter: ch, avgScore: avgChScore });
    }
  }

  const totalRevSlots = totalChapters * 4;
  const doneRevSlots = revCounts.r1 + revCounts.r2 + revCounts.r3 + revCounts.r4;
  const revisionCompletionPct = totalRevSlots > 0 ? Math.round((doneRevSlots / totalRevSlots) * 100) : 0;

  // Subject-wise & Book-wise breakdown
  const totalBooksSet = new Set();
  const subjectStats = subjects.map((subj) => {
    const subChapters = chapters.filter((c) => c.subjectId === subj.id);
    const total = subChapters.length;
    const completed = subChapters.filter((c) => c.status === 'Completed').length;
    const pending = total - completed;
    const pct = total ? Math.round((completed / total) * 100) : 0;

    const bookMap = new Map();
    for (const ch of subChapters) {
      const bName = (ch.bookName || 'Main Textbook').trim();
      totalBooksSet.add(`${subj.id}::${bName}`);
      if (!bookMap.has(bName)) bookMap.set(bName, []);
      bookMap.get(bName).push(ch);
    }
    const books = Array.from(bookMap.entries()).map(([bookName, list]) => {
      const bTotal = list.length;
      const bCompleted = list.filter((c) => c.status === 'Completed').length;
      return {
        bookName,
        total: bTotal,
        completed: bCompleted,
        pending: bTotal - bCompleted,
        pct: bTotal ? Math.round((bCompleted / bTotal) * 100) : 0,
        chapters: list.sort((a, b) => Number(a.chapterNumber || 0) - Number(b.chapterNumber || 0)),
      };
    });

    const scores = subjectTestMap.get(subj.id) || [];
    const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const weakCount = subChapters.filter(
      (c) => c.status === 'Difficult Chapter' || c.status === 'Needs Revision'
    ).length;

    return {
      subject: subj,
      total,
      completed,
      pending,
      pct,
      books,
      avgScore,
      weakCount,
    };
  });

  const weakSubjects = subjectStats.filter(
    (s) => s.weakCount > 0 || (s.avgScore !== null && s.avgScore < 70)
  );

  // 2. Active Study Plan Stats
  const activePlan =
    state.studyPlans.find((p) => p.id === state.activePlanId) || state.studyPlans[0] || null;
  const planTargets = activePlan?.targets || [];
  const planCompleted = planTargets.filter((t) => t.completed).length;
  const planPending = planTargets.length - planCompleted;
  const planPct = planTargets.length ? Math.round((planCompleted / planTargets.length) * 100) : 0;
  const todayPlanTargets = planTargets.filter((t) => t.date === today);
  const upcomingPlanTargets = planTargets
    .filter((t) => t.date > today && !t.completed)
    .sort((a, b) => a.date.localeCompare(b.date));
  const overduePlanTargets = planTargets.filter((t) => t.date < today && !t.completed);

  // 3. Daily Target Completion % (Today's Plan Targets + Today's Routine Goals)
  const todayLog = dailyLogs[today];
  const todayGoals = todayLog?.goals || [];
  const combinedDailyTotal = todayPlanTargets.length + todayGoals.length;
  const combinedDailyDone =
    todayPlanTargets.filter((t) => t.completed).length + todayGoals.filter((g) => g.completed).length;
  const dailyTargetCompletionPct = combinedDailyTotal
    ? Math.round((combinedDailyDone / combinedDailyTotal) * 100)
    : 0;

  // 4. Study Hours (Daily, Weekly, Previous Week, Monthly, Streak)
  function getDayMinutes(dateStr) {
    const log = dailyLogs[dateStr];
    if (!log) return { plannedMin: 0, actualMin: 0 };
    const plannedMin = Math.round(Number(log.plannedHours || 0) * 60);
    const sessionsMin = (log.sessions || []).reduce((acc, s) => acc + Number(s.minutes || 0), 0);
    const goalMin = (log.goals || []).reduce((acc, g) => acc + Number(g.actualMinutes || 0), 0);
    const actualMin = sessionsMin > 0 ? sessionsMin : goalMin;
    return { plannedMin, actualMin };
  }

  const todayStats = getDayMinutes(today);
  const todayGoalPlannedMin = todayLog
    ? Math.round(Number(todayLog.plannedHours || state.settings.defaultDailyHours || 6) * 60)
    : Math.round(Number(state.settings.defaultDailyHours || 6) * 60);

  const weeklySeries = [];
  let weeklyActualMin = 0;
  let weeklyPlannedMin = 0;
  for (let i = 6; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const { plannedMin, actualMin } = getDayMinutes(d);
    weeklyActualMin += actualMin;
    weeklyPlannedMin += plannedMin;
    weeklySeries.push({
      date: d,
      label: d.slice(5),
      plannedHours: +(plannedMin / 60).toFixed(2),
      actualHours: +(actualMin / 60).toFixed(2),
    });
  }

  let prevWeekActualMin = 0;
  for (let i = 13; i >= 7; i--) {
    const d = addDaysISO(today, -i);
    prevWeekActualMin += getDayMinutes(d).actualMin;
  }

  const monthlySeries = [];
  let monthlyActualMin = 0;
  for (let i = 29; i >= 0; i--) {
    const d = addDaysISO(today, -i);
    const { actualMin } = getDayMinutes(d);
    monthlyActualMin += actualMin;
    monthlySeries.push({
      date: d,
      label: d.slice(8),
      actualHours: +(actualMin / 60).toFixed(2),
    });
  }

  function hasActivity(dateStr) {
    const { actualMin } = getDayMinutes(dateStr);
    if (actualMin > 0) return true;
    const log = dailyLogs[dateStr];
    if (log?.goals?.some((g) => g.completed)) return true;
    if (planTargets.some((t) => t.date === dateStr && t.completed)) return true;
    return false;
  }

  let streak = 0;
  let checkDate = hasActivity(today) ? today : addDaysISO(today, -1);
  while (hasActivity(checkDate)) {
    streak++;
    checkDate = addDaysISO(checkDate, -1);
    if (streak > 365) break;
  }

  const avgTestScore = completedTests.length
    ? Math.round(
        completedTests.reduce((acc, t) => acc + (t.scoredMarks / t.totalMarks) * 100, 0) /
          completedTests.length
      )
    : null;

  return {
    today,
    lastUpdatedAt: state.updatedAt || new Date().toISOString(),
    totalBooksCount: totalBooksSet.size,
    totalChapters,
    completedChapters,
    remainingChapters: totalChapters - completedChapters,
    studyingChapters,
    overallCompletionPct,
    topicCompletionPct,
    totalTopicsSum,
    completedTopicsSum,
    revisedChaptersCount: chaptersRevisedSet.size,
    revisionCompletionPct,
    revCounts,
    difficultChaptersList,
    needsRevisionStatusList,
    chaptersNeedingRevision,
    chaptersNeedingPractice,
    subjectStats,
    weakSubjects,
    activePlan,
    planTargetsCount: planTargets.length,
    planCompleted,
    planPending,
    planPct,
    todayPlanTargets,
    upcomingPlanTargets,
    overduePlanTargets,
    dailyTargetCompletionPct,
    combinedDailyDone,
    combinedDailyTotal,
    todayPlannedHours: +(todayGoalPlannedMin / 60).toFixed(2),
    todayActualHours: +(todayStats.actualMin / 60).toFixed(2),
    weeklyHours: +(weeklyActualMin / 60).toFixed(1),
    prevWeekHours: +(prevWeekActualMin / 60).toFixed(1),
    weeklyPlannedHours: +(weeklyPlannedMin / 60).toFixed(1),
    monthlyHours: +(monthlyActualMin / 60).toFixed(1),
    weeklySeries,
    monthlySeries,
    streak,
    completedTestsCount: completedTests.length,
    scheduledTestsCount: tests.filter((t) => t.status === 'scheduled').length,
    avgTestScore,
  };
}
