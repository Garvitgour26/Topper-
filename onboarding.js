import { store, STREAM_SUBJECT_CATALOG, uid } from '../store.js';
import { fetchOfficialSubjectSyllabusAI } from '../ai.js';
import { icon } from '../components/icons.js';
import { esc, safeUrl, showToast } from '../utils.js';

let draftProfile = null;
let selectedSubjectsSet = null;
let customSubjectInput = '';
let fetchProgressLog = [];
let isFetching = false;

function initDraftFromCurrent(state) {
  draftProfile = {
    studentName: state.profile.studentName || '',
    session: state.profile.session || '2026–2027',
    className: state.profile.className || '12th',
    board: state.profile.board || 'RBSE (Rajasthan Board)',
    medium: state.profile.medium || 'English',
    stream: state.profile.stream || 'Arts',
  };
  selectedSubjectsSet = new Set((state.subjects || []).map((s) => s.name));
}

export function renderOnboarding(container, { navigate }) {
  const state = store.getState();
  if (!draftProfile) initDraftFromCurrent(state);

  const catalog = STREAM_SUBJECT_CATALOG[draftProfile.stream] || STREAM_SUBJECT_CATALOG.Arts;
  const allOptions = [...catalog];
  for (const name of selectedSubjectsSet) {
    if (!allOptions.some((o) => o.name.toLowerCase() === name.toLowerCase())) {
      allOptions.push({ name, color: '#16a34a', dailyTargetHours: 1.0, hasPractical: false });
    }
  }

  container.innerHTML = `
    <div class="stack-lg">
      <div class="card">
        <div class="between mb-2">
          <div>
            <span class="badge badge-green">Topper · My Study. My Rules.</span>
            <h2 class="card-title" style="font-size:19px;margin-top:8px;">Complete Your Academic Profile & Fetch Official RBSE Syllabus</h2>
            <p class="card-sub">Select your Class, Board, Medium, Stream, and Subjects. Topper automatically fetches & verifies your RBSE syllabus and builds your personal dashboard.</p>
          </div>
        </div>

        <form id="ob-form" class="stack-lg">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Student Name</label>
              <input id="ob-name" class="input" placeholder="e.g. Garvit Sharma" value="${esc(draftProfile.studentName)}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Academic Session</label>
              <select id="ob-session" class="select">
                ${['2026–2027', '2025–2026', '2027–2028'].map((s) => `<option value="${s}" ${draftProfile.session === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Class</label>
              <select id="ob-class" class="select">
                ${['12th', '11th', '10th', '9th', '8th', '7th', '6th', 'Other'].map((c) => `<option value="${c}" ${draftProfile.className === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Board</label>
              <select id="ob-board" class="select">
                ${['RBSE (Rajasthan Board)', 'CBSE (NCERT)', 'ICSE / ISC', 'State Board / Other'].map((b) => `<option value="${b}" ${draftProfile.board === b ? 'selected' : ''}>${b}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Medium</label>
              <select id="ob-medium" class="select">
                ${['English', 'Hindi', 'Hinglish'].map((m) => `<option value="${m}" ${draftProfile.medium === m ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Stream</label>
              <select id="ob-stream" class="select">
                ${['Arts', 'Science', 'Commerce', 'Foundation (Class 6-10)', 'Other'].map((st) => `<option value="${st}" ${draftProfile.stream === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Subject Selection -->
          <div>
            <div class="between mb-2">
              <div>
                <h3 class="card-title">Select Your ${esc(draftProfile.stream)} Subjects</h3>
                <p class="card-sub">Selected: ${selectedSubjectsSet.size} subject(s)</p>
              </div>
              <div class="row">
                <input id="ob-custom-subj" class="input" style="width:200px;" placeholder="Add another subject..." value="${esc(customSubjectInput)}" />
                <button type="button" id="ob-add-custom-btn" class="btn btn-secondary btn-sm">+ Add</button>
              </div>
            </div>

            <div class="row" style="gap:10px;">
              ${allOptions.map((opt) => {
                const checked = selectedSubjectsSet.has(opt.name);
                return `
                  <label style="display:flex;align-items:center;gap:8px;padding:9px 14px;border:1.5px solid ${checked ? 'var(--green-600)' : 'var(--border)'};border-radius:10px;background:${checked ? 'var(--green-50)' : 'var(--bg-surface)'};cursor:pointer;font-weight:600;">
                    <input type="checkbox" class="ob-subj-cb" value="${esc(opt.name)}" ${checked ? 'checked' : ''} />
                    <span>${esc(opt.name)}</span>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <div class="between" style="padding:14px;background:var(--bg-subtle);border-radius:12px;">
            <div style="max-width:640px;">
              <strong>Automatic Official RBSE Syllabus Detection</strong>
              <p class="muted" style="margin:3px 0 0;">
                Prioritizes official RBSE (<strong>rajeduboard.rajasthan.gov.in</strong>) and NCERT (<strong>ncert.nic.in</strong>) sources with academic session & source link verification. Never invents fake chapters.
              </p>
            </div>
            <button type="submit" class="btn btn-primary" ${isFetching ? 'disabled' : ''}>
              ${icon('sparkles', 16)} ${isFetching ? 'Fetching Official Syllabus...' : 'Save & Build My Dashboard'}
            </button>
          </div>
        </form>

        ${fetchProgressLog.length ? `
          <div class="card mt-3" style="background:var(--bg-canvas);">
            <h4 style="margin:0 0 8px;">Official Syllabus Detection Log</h4>
            <div class="stack-sm">
              ${fetchProgressLog.map((line) => `<div style="font-size:12.5px;">${line}</div>`).join('')}
            </div>
            ${!isFetching ? `<div class="mt-2"><button id="ob-open-dash-btn" class="btn btn-primary btn-sm">Open My Personal Dashboard</button></div>` : ''}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const syncFields = () => {
    draftProfile.studentName = container.querySelector('#ob-name').value;
    draftProfile.session = container.querySelector('#ob-session').value;
    draftProfile.className = container.querySelector('#ob-class').value;
    draftProfile.board = container.querySelector('#ob-board').value;
    draftProfile.medium = container.querySelector('#ob-medium').value;
  };

  container.querySelector('#ob-stream').addEventListener('change', (e) => {
    syncFields();
    draftProfile.stream = e.target.value;
    const defaults = (STREAM_SUBJECT_CATALOG[draftProfile.stream] || []).slice(0, 5).map((s) => s.name);
    selectedSubjectsSet = new Set(defaults);
    renderOnboarding(container, { navigate });
  });

  container.querySelectorAll('.ob-subj-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      syncFields();
      if (cb.checked) selectedSubjectsSet.add(cb.value);
      else selectedSubjectsSet.delete(cb.value);
      renderOnboarding(container, { navigate });
    });
  });

  container.querySelector('#ob-add-custom-btn').addEventListener('click', () => {
    syncFields();
    const val = container.querySelector('#ob-custom-subj').value.trim();
    if (!val) return;
    selectedSubjectsSet.add(val);
    customSubjectInput = '';
    renderOnboarding(container, { navigate });
  });

  container.querySelector('#ob-open-dash-btn')?.addEventListener('click', () => navigate('dashboard'));

  container.querySelector('#ob-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    syncFields();
    if (selectedSubjectsSet.size === 0) {
      showToast('Select at least one subject', 'error');
      return;
    }

    const chosenNames = Array.from(selectedSubjectsSet);
    const streamCatalog = STREAM_SUBJECT_CATALOG[draftProfile.stream] || [];

    const builtSubjects = chosenNames.map((name, idx) => {
      const existingSubj = store.getState().subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
      const cat = streamCatalog.find((c) => c.name.toLowerCase() === name.toLowerCase());
      return existingSubj || {
        id: uid(`subj_${idx}`),
        name,
        color: cat?.color || '#16a34a',
        dailyTargetHours: cat?.dailyTargetHours || 1,
        hasPractical: Boolean(cat?.hasPractical),
      };
    });

    store.update((draft) => {
      draft.profile.studentName = draftProfile.studentName.trim();
      draft.profile.session = draftProfile.session;
      draft.profile.className = draftProfile.className;
      draft.profile.board = draftProfile.board;
      draft.profile.medium = draftProfile.medium;
      draft.profile.stream = draftProfile.stream;
      draft.profile.onboardingComplete = true;
      draft.subjects = builtSubjects;
    });

    isFetching = true;
    fetchProgressLog = [`Checking official RBSE & NCERT portals for ${builtSubjects.length} subject(s)...`];
    renderOnboarding(container, { navigate });

    const activeState = store.getState();

    for (const subj of builtSubjects) {
      fetchProgressLog.push(`• Checking official RBSE syllabus for <strong>${esc(subj.name)}</strong>...`);
      renderOnboarding(container, { navigate });

      try {
        const result = await fetchOfficialSubjectSyllabusAI(activeState, {
          subjectName: subj.name,
          className: draftProfile.className,
          board: draftProfile.board,
          medium: draftProfile.medium,
          stream: draftProfile.stream,
          session: draftProfile.session,
        });
        const addedCount = applyFetchedSyllabusToSubject(subj.id, result);
        fetchProgressLog.push(
          `✓ <strong>${esc(subj.name)}</strong>: ${esc(result.verificationStatus)} (${addedCount} chapter(s) synced) — <a href="${esc(safeUrl(result.officialSourceUrl))}" target="_blank" rel="noopener noreferrer">Official Link</a>`
        );
      } catch (err) {
        store.update((draft) => {
          draft.subjectMeta[subj.id] = {
            ...(draft.subjectMeta[subj.id] || {}),
            verificationStatus: 'Verification Pending',
            officialSourceUrl: 'https://rajeduboard.rajasthan.gov.in/',
            ncertReferenceUrl: 'https://ncert.nic.in/syllabus.php',
            lastVerifiedAt: new Date().toISOString(),
          };
        });
        fetchProgressLog.push(`• <strong>${esc(subj.name)}</strong>: Marked Verification Pending (${esc(err.message)})`);
      }
    }

    isFetching = false;
    showToast('Personal dashboard & official syllabus ready!');
    renderOnboarding(container, { navigate });
  });
}

export function applyFetchedSyllabusToSubject(subjectId, result) {
  const now = new Date().toISOString();
  let totalImported = 0;

  store.update((draft) => {
    const prevChapters = draft.chapters.filter((c) => c.subjectId === subjectId);
    const prevKeySet = new Set(prevChapters.map((c) => `${c.bookName}::${c.chapterNumber}::${c.chapterName}`.toLowerCase()));

    const incomingChapters = [];
    for (const book of result.books || []) {
      const bookName = (book.bookName || 'Main Textbook').trim();
      for (const ch of book.chapters || []) {
        if (!ch.chapterName) continue;
        incomingChapters.push({
          bookName,
          chapterNumber: String(ch.chapterNumber || incomingChapters.length + 1),
          chapterName: String(ch.chapterName).trim(),
          totalTopics: Number(ch.totalTopics || 5),
          importantQuestions: String(ch.importantTopics || '').trim(),
        });
      }
    }

    const incomingKeySet = new Set(
      incomingChapters.map((c) => `${c.bookName}::${c.chapterNumber}::${c.chapterName}`.toLowerCase())
    );

    const added = incomingChapters.filter(
      (c) => !prevKeySet.has(`${c.bookName}::${c.chapterNumber}::${c.chapterName}`.toLowerCase())
    );
    const removed = prevChapters.filter(
      (c) => !incomingKeySet.has(`${c.bookName}::${c.chapterNumber}::${c.chapterName}`.toLowerCase())
    );

    for (const item of added) {
      draft.chapters.push({
        id: uid('ch'),
        subjectId,
        bookName: item.bookName,
        chapterNumber: item.chapterNumber,
        chapterName: item.chapterName,
        totalTopics: item.totalTopics,
        completedTopics: 0,
        importantQuestions: item.importantQuestions,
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
      totalImported++;
    }

    const prevMeta = draft.subjectMeta[subjectId] || {};
    const history = Array.isArray(prevMeta.versionHistory) ? [...prevMeta.versionHistory] : [];
    if (added.length > 0 || removed.length > 0 || incomingChapters.length > 0) {
      history.unshift({
        id: uid('ver'),
        checkedAt: now,
        status: result.verificationStatus,
        sourceUrl: result.officialSourceUrl,
        totalChapters: incomingChapters.length || prevChapters.length,
        addedCount: added.length,
        removedCount: removed.length,
        deletedChapters: result.deletedChapters || [],
        summary: `Added ${added.length}, Removed ${removed.length} compared to previous snapshot.`,
      });
    }

    draft.subjectMeta[subjectId] = {
      verificationStatus: incomingChapters.length > 0 ? (result.verificationStatus || 'Verified') : (result.verificationStatus || 'Verification Pending'),
      officialSourceUrl: result.officialSourceUrl || 'https://rajeduboard.rajasthan.gov.in/',
      ncertReferenceUrl: result.ncertReferenceUrl || 'https://ncert.nic.in/',
      lastVerifiedAt: now,
      examPattern: result.examPattern || prevMeta.examPattern || '',
      practicalSyllabus: result.practicalSyllabus || prevMeta.practicalSyllabus || '',
      deletedChapters: result.deletedChapters || prevMeta.deletedChapters || [],
      versionHistory: history.slice(0, 15),
    };
  });

  return totalImported;
}
