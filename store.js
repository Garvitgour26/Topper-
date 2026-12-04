// Persistent Automatic Student Store:
// - IndexedDB + localStorage + BroadcastChannel
// - Automatic Google Cloud / Firebase Real-Time Sync when server config is active
// - Zero manual API keys, zero manual backup buttons for students

const DB_NAME = 'BAMNSTARPlannerDB';
const DB_VERSION = 1;
const STORE_NAME = 'appState';
const STATE_KEY = 'main';
const LS_KEY = 'bamnstar_state_v3';

export const CHAPTER_STATUSES = [
  'Not Started',
  'Currently Studying',
  'Completed',
  'Needs Revision',
  'Difficult Chapter',
];

export const TEST_TYPES = [
  'Chapter-wise Test',
  'Subject-wise Mock Test',
  'MCQ Practice',
  'Short-Answer Practice',
  'Long-Answer Practice',
  'PYQ Practice',
];

export const STREAM_SUBJECT_CATALOG = {
  Arts: [
    { name: 'Geography', color: '#15803d', dailyTargetHours: 1.5, hasPractical: true },
    { name: 'Political Science', color: '#0d9488', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Drawing', color: '#65a30d', dailyTargetHours: 1.0, hasPractical: true },
    { name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'History', color: '#0f766e', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Economics', color: '#047857', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Sociology', color: '#15803d', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Public Administration', color: '#0d9488', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Home Science', color: '#65a30d', dailyTargetHours: 1.0, hasPractical: true },
    { name: 'Sanskrit Literature', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi Literature', color: '#22c55e', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'English Literature', color: '#10b981', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Computer Science', color: '#059669', dailyTargetHours: 1.0, hasPractical: true },
  ],
  Science: [
    { name: 'Physics', color: '#15803d', dailyTargetHours: 1.5, hasPractical: true },
    { name: 'Chemistry', color: '#0d9488', dailyTargetHours: 1.5, hasPractical: true },
    { name: 'Mathematics', color: '#047857', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Biology', color: '#16a34a', dailyTargetHours: 1.5, hasPractical: true },
    { name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi', color: '#65a30d', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Computer Science', color: '#0f766e', dailyTargetHours: 1.0, hasPractical: true },
    { name: 'Informatics Practices', color: '#10b981', dailyTargetHours: 1.0, hasPractical: true },
  ],
  Commerce: [
    { name: 'Accountancy', color: '#15803d', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Business Studies', color: '#0d9488', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Economics', color: '#047857', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Mathematics', color: '#0f766e', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Informatics Practices', color: '#10b981', dailyTargetHours: 1.0, hasPractical: true },
  ],
  'Foundation (Class 6-10)': [
    { name: 'Mathematics', color: '#15803d', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Science', color: '#0d9488', dailyTargetHours: 1.5, hasPractical: true },
    { name: 'Social Science', color: '#047857', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Sanskrit', color: '#65a30d', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Computer Applications', color: '#0f766e', dailyTargetHours: 1.0, hasPractical: true },
  ],
  Other: [
    { name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'Hindi', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
    { name: 'General Studies', color: '#15803d', dailyTargetHours: 1.5, hasPractical: false },
    { name: 'Computer Science', color: '#0d9488', dailyTargetHours: 1.0, hasPractical: true },
  ],
};

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function createDefaultSubjects() {
  return [
    { id: 'subj_geography', name: 'Geography', color: '#15803d', dailyTargetHours: 1.5, hasPractical: true },
    { id: 'subj_polsci', name: 'Political Science', color: '#0d9488', dailyTargetHours: 1.5, hasPractical: false },
    { id: 'subj_drawing', name: 'Drawing', color: '#65a30d', dailyTargetHours: 1.0, hasPractical: true },
    { id: 'subj_english', name: 'English', color: '#059669', dailyTargetHours: 1.0, hasPractical: false },
    { id: 'subj_hindi', name: 'Hindi', color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false },
  ];
}

export function createStudentWorkspace({
  id = uid('stu'),
  authIdentifier = '', // phone or gmail
  authMethod = 'gmail', // 'phone' | 'gmail' | 'google'
  studentName = '',
  className = '12th',
  board = 'RBSE (Rajasthan Board)',
  medium = 'English',
  stream = 'Arts',
  session = '2026–2027',
  subjects = createDefaultSubjects(),
  onboardingComplete = false,
} = {}) {
  return {
    id,
    schemaVersion: 3,
    updatedAt: new Date().toISOString(),
    auth: {
      identifier: authIdentifier,
      method: authMethod,
      uid: '',
    },
    profile: {
      studentName,
      className,
      board,
      medium,
      stream,
      session,
      targetPercentage: 85,
      examStartDate: '',
      onboardingComplete,
    },
    subjects,
    subjectMeta: {},
    chapters: [],
    studyPlans: [],
    activePlanId: null,
    dailyLogs: {},
    tests: [],
    updates: {
      lastCheckedAt: null,
      autoCheckEnabled: true,
      items: [],
    },
    assistantHistory: [],
    aiConversations: [], // { id, title, mode, subjectId, chapterId, createdAt, updatedAt, messages: [] }
    activeConversationId: null,
    savedAIResponses: [], // { id, title, mode, subjectName, prompt, content, createdAt }
    aiUsage: {
      date: todayISO(),
      count: 0,
      dailyLimit: 40,
    },
    savedPrompts: [],
    savedAIResults: [],
    notebooks: {
      sources: [], // { id, subjectId, title, type, content, fileBase64, mimeType, selected, createdAt }
      outputs: [], // { id, actionType, title, content, flashcards, audioScript, createdAt }
    },
    masterLessons: [], // { id, subjectId, chapterId, topic, data, createdAt }
    knownDevices: [], // { deviceId, deviceLabel, fcmToken, active, firstSeenAt, lastLoginAt, lastLogoutAt }
    loginEvents: [], // { id, title, body, isNewDevice, deviceLabel, loginTime, read }
    dismissedNotificationIds: [],
    settings: {
      defaultDailyHours: 6,
      browserNotifications: false,
      notifications: {
        enabled: true,
        loginAlerts: true,
        studyReminders: true,
        dailyTargets: true,
        revisionReminders: true,
      },
    },
  };
}

export function createInitialRootState() {
  return {
    rootVersion: 3,
    updatedAt: new Date().toISOString(),
    activeStudentId: null, // null -> forces Sign Up / Login screen on first visit
    students: {},
    credentials: {}, // local auth lookup { [normalizedIdentifier]: { studentId, passHash } }
  };
}

function normalizeStudent(raw, fallbackId) {
  const base = createStudentWorkspace({ id: raw?.id || fallbackId });
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    id: raw.id || fallbackId,
    auth: { ...base.auth, ...(raw.auth || {}) },
    profile: { ...base.profile, ...(raw.profile || {}) },
    subjects: Array.isArray(raw.subjects) ? raw.subjects : base.subjects,
    subjectMeta: raw.subjectMeta && typeof raw.subjectMeta === 'object' ? raw.subjectMeta : {},
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    studyPlans: Array.isArray(raw.studyPlans) ? raw.studyPlans : [],
    dailyLogs: raw.dailyLogs && typeof raw.dailyLogs === 'object' ? raw.dailyLogs : {},
    tests: Array.isArray(raw.tests) ? raw.tests : [],
    updates: { ...base.updates, ...(raw.updates || {}) },
    assistantHistory: Array.isArray(raw.assistantHistory) ? raw.assistantHistory : [],
    aiConversations: (() => {
      if (Array.isArray(raw.aiConversations) && raw.aiConversations.length > 0) {
        return raw.aiConversations;
      }
      if (Array.isArray(raw.assistantHistory) && raw.assistantHistory.length > 0) {
        const firstUser = raw.assistantHistory.find((m) => m.role === 'user')?.content || 'Previous Study Chat';
        return [{
          id: uid('conv'),
          title: firstUser.slice(0, 48),
          mode: 'smart_search',
          subjectId: '',
          chapterId: '',
          createdAt: raw.assistantHistory[0]?.createdAt || new Date().toISOString(),
          updatedAt: raw.assistantHistory[raw.assistantHistory.length - 1]?.createdAt || new Date().toISOString(),
          messages: raw.assistantHistory,
        }];
      }
      return [];
    })(),
    activeConversationId: raw.activeConversationId || null,
    savedAIResponses: Array.isArray(raw.savedAIResponses) ? raw.savedAIResponses : [],
    aiUsage: {
      date: raw.aiUsage?.date === todayISO() ? raw.aiUsage.date : todayISO(),
      count: raw.aiUsage?.date === todayISO() ? Number(raw.aiUsage.count || 0) : 0,
      dailyLimit: Number(raw.aiUsage?.dailyLimit || 40),
    },
    savedPrompts: Array.isArray(raw.savedPrompts) ? raw.savedPrompts : [],
    savedAIResults: Array.isArray(raw.savedAIResults) ? raw.savedAIResults : [],
    notebooks: {
      sources: Array.isArray(raw.notebooks?.sources) ? raw.notebooks.sources : [],
      outputs: Array.isArray(raw.notebooks?.outputs) ? raw.notebooks.outputs : [],
    },
    masterLessons: Array.isArray(raw.masterLessons) ? raw.masterLessons : [],
    knownDevices: Array.isArray(raw.knownDevices) ? raw.knownDevices : [],
    loginEvents: Array.isArray(raw.loginEvents) ? raw.loginEvents : [],
    dismissedNotificationIds: Array.isArray(raw.dismissedNotificationIds) ? raw.dismissedNotificationIds : [],
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      notifications: {
        ...base.settings.notifications,
        ...(raw.settings?.notifications || {}),
      },
    },
  };
}

export function normalizeRootState(raw) {
  if (!raw || typeof raw !== 'object') return createInitialRootState();
  const students = {};
  for (const [sid, sdata] of Object.entries(raw.students || {})) {
    students[sid] = normalizeStudent(sdata, sid);
  }
  const activeId = raw.activeStudentId && students[raw.activeStudentId] ? raw.activeStudentId : null;
  return {
    rootVersion: 3,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    activeStudentId: activeId,
    students,
    credentials: raw.credentials && typeof raw.credentials === 'object' ? raw.credentials : {},
  };
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, val) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(val, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function legacyHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

async function hashPassword(password, salt) {
  if (!password) return '';
  if (globalThis.crypto?.subtle) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return legacyHash(`${salt}:${password}`);
}

async function verifyPassword(password, cred) {
  if (!cred?.passHash) return true;
  if (!password) return false;
  if (cred.salt) {
    const computed = await hashPassword(password, cred.salt);
    return computed === cred.passHash;
  }
  return cred.passHash === legacyHash(password);
}

class Store {
  constructor() {
    this.rootState = createInitialRootState();
    this.listeners = new Set();
    this.cloudSyncHandler = null;
    this.saveTimer = null;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bamnstar_sync') : null;

    if (this.channel) {
      this.channel.onmessage = (ev) => {
        if (ev?.data?.type === 'root_updated' && ev.data.payload) {
          this.rootState = normalizeRootState(ev.data.payload);
          this.emit();
        }
      };
    }

    window.addEventListener('storage', (ev) => {
      if (ev.key === LS_KEY && ev.newValue) {
        try {
          this.rootState = normalizeRootState(JSON.parse(ev.newValue));
          this.emit();
        } catch {
          // Ignore malformed event
        }
      }
    });
  }

  async init() {
    let loaded = null;
    try {
      loaded = await idbGet(STATE_KEY);
    } catch {
      // Fallback below
    }
    if (!loaded) {
      try {
        const ls = localStorage.getItem(LS_KEY);
        if (ls) loaded = JSON.parse(ls);
      } catch {
        // Ignore parse error
      }
    }
    if (loaded) {
      this.rootState = normalizeRootState(loaded);
    }
    this.emit();
    return this.getState();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const active = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(active, this.rootState);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    }
  }

  setCloudSyncHandler(handler) {
    this.cloudSyncHandler = handler;
  }

  getState() {
    const id = this.rootState.activeStudentId;
    if (!id) return null;
    return this.rootState.students[id] || null;
  }

  getRootState() {
    return this.rootState;
  }

  isAuthenticated() {
    return Boolean(this.getState());
  }

  async loginOrSignUpLocal({ identifier, password = '', method = 'phone', mode = 'login', uidOverride = '', displayName = '' }) {
    const key = `${method}:${String(identifier || '').trim().toLowerCase()}`;
    if (!identifier || !String(identifier).trim()) {
      throw new Error('Please enter your Mobile Number or Gmail address.');
    }

    const existingCred = this.rootState.credentials[key];
    if (mode === 'signup' && existingCred) {
      throw new Error('An account with this Mobile/Gmail already exists. Please sign in.');
    }

    if (mode === 'login' && existingCred) {
      const ok = await verifyPassword(password, existingCred);
      if (!ok) {
        throw new Error('Incorrect password. Please try again.');
      }
      this.updateRoot((root) => {
        root.activeStudentId = existingCred.studentId;
      });
      return this.getState();
    }

    if (mode === 'login' && !existingCred && !uidOverride) {
      throw new Error('Account not found. Please Sign Up first.');
    }

    // Create new student workspace with salted SHA-256 credential hash
    const student = createStudentWorkspace({
      id: uidOverride || uid('stu'),
      authIdentifier: String(identifier).trim(),
      authMethod: method,
      studentName: displayName,
      onboardingComplete: false,
    });
    student.auth.uid = uidOverride || '';

    const salt = uid('salt');
    const passHash = password ? await hashPassword(password, salt) : '';

    this.updateRoot((root) => {
      root.students[student.id] = student;
      root.credentials[key] = {
        studentId: student.id,
        salt,
        passHash,
      };
      root.activeStudentId = student.id;
    });
    return student;
  }

  /**
   * Merge/restore a student workspace synced directly from Google Cloud Firestore
   */
  hydrateCloudStudent(uidVal, identifier, method, remoteStudentData, displayName = '') {
    const id = `fb_${uidVal}`;
    const stu = remoteStudentData
      ? normalizeStudent({ ...remoteStudentData, id }, id)
      : createStudentWorkspace({
          id,
          authIdentifier: identifier,
          authMethod: method,
          studentName: displayName,
          onboardingComplete: false,
        });
    stu.auth = { identifier, method, uid: uidVal };

    this.updateRoot(
      (root) => {
        root.students[id] = stu;
        root.activeStudentId = id;
      },
      { syncCloud: false }
    );
    return stu;
  }

  logout(currentDeviceId = '') {
    const active = this.getState();
    const now = new Date().toISOString();
    this.updateRoot(
      (root) => {
        if (active && root.students[active.id]) {
          const stu = root.students[active.id];
          if (currentDeviceId && Array.isArray(stu.knownDevices)) {
            const dev = stu.knownDevices.find((d) => d.deviceId === currentDeviceId);
            if (dev) {
              dev.active = false;
              dev.fcmToken = '';
              dev.lastLogoutAt = now;
            }
          }
        }
        root.activeStudentId = null;
      },
      { syncCloud: false }
    );
  }

  update(mutator, { syncCloud = true } = {}) {
    const active = this.getState();
    if (!active) return;
    const draftRoot = structuredClone(this.rootState);
    const student = draftRoot.students[active.id];
    if (!student) return;

    mutator(student, draftRoot);
    const now = new Date().toISOString();
    student.updatedAt = now;
    draftRoot.updatedAt = now;

    this.commitRoot(draftRoot, { syncCloud });
  }

  updateRoot(mutator, { syncCloud = true } = {}) {
    const draftRoot = structuredClone(this.rootState);
    mutator(draftRoot);
    draftRoot.updatedAt = new Date().toISOString();
    this.commitRoot(draftRoot, { syncCloud });
  }

  commitRoot(newRoot, { syncCloud = true } = {}) {
    this.rootState = normalizeRootState(newRoot);
    this.emit();
    this.persistLocal(this.rootState);
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'root_updated', payload: this.rootState });
      } catch {
        // Ignore broadcast error
      }
    }
    if (syncCloud && this.cloudSyncHandler && this.getState()) {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => {
        this.cloudSyncHandler(this.getState());
      }, 600);
    }
  }

  async persistLocal(rootState) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(rootState));
    } catch (e) {
      console.warn('localStorage write failed:', e);
    }
    try {
      await idbSet(STATE_KEY, rootState);
    } catch (e) {
      console.warn('IndexedDB write failed:', e);
    }
  }

  getDailyLog(dateStr = todayISO()) {
    const active = this.getState();
    if (!active) {
      return { date: dateStr, plannedHours: 6, subjectTargets: {}, goals: [], sessions: [], notes: '' };
    }
    const existing = active.dailyLogs[dateStr];
    if (existing) return existing;
    const subjectTargets = {};
    for (const s of active.subjects) {
      subjectTargets[s.id] = Number(s.dailyTargetHours || 1);
    }
    return {
      date: dateStr,
      plannedHours: Number(active.settings.defaultDailyHours || 6),
      subjectTargets,
      goals: [],
      sessions: [],
      notes: '',
    };
  }
}

export const store = new Store();
