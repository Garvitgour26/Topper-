import { store } from '../store.js';
import { firebaseSync } from '../firebase.js';
import { toggleTheme } from '../app.js';
import { triggerInstallOrGuide } from '../components/install.js';
import { handleLoginNotificationFlow } from '../notifications.js';
import { esc, showToast } from '../utils.js';

let authTab = 'signup'; // 'signup' | 'login'
let authMethod = 'phone'; // 'phone' | 'gmail'

export function renderAuthGate(container, { onAuthenticated }) {
  const cloudReady = firebaseSync.configured;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  container.innerHTML = `
    <div class="auth-card">
      <div class="between" style="align-items:flex-start;">
        <div class="auth-brand">
          <div class="brand-logo" style="width:48px;height:48px;">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z"/>
              <path d="M6 12v5c3 3 9 3 12 0v-5"/>
            </svg>
          </div>
          <div>
            <h1 style="margin:0;font-size:24px;letter-spacing:-0.02em;">Topper</h1>
            <p style="margin:2px 0 0;color:var(--green-700);font-weight:700;font-size:13px;">My Study. My Rules.</p>
          </div>
        </div>
        <div class="row" style="gap:6px;">
          <button id="auth-install-btn" type="button" class="btn btn-secondary btn-sm" title="Install App on Phone">📲 App</button>
          <button id="auth-theme-btn" type="button" class="btn btn-ghost btn-sm" title="Switch Dark / Light Mode">${isDark ? '☀️ Light' : '🌙 Dark'}</button>
        </div>
      </div>

      <p class="muted" style="margin:12px 0 16px;">
        Sign up or sign in with your Mobile Number or Gmail to unlock your automatic RBSE Syllabus, AI Master Lesson, NotebookLM Studio & Study Planner.
      </p>

      <div class="tabs" style="margin-bottom:14px;">
        <button id="auth-tab-signup" class="tab-btn ${authTab === 'signup' ? 'active' : ''}">Create Account</button>
        <button id="auth-tab-login" class="tab-btn ${authTab === 'login' ? 'active' : ''}">Login</button>
      </div>

      ${cloudReady ? `
        <button id="auth-google-btn" type="button" class="btn btn-secondary" style="width:100%;margin-bottom:14px;padding:11px;">
          Continue with Google (Gmail)
        </button>
        <div class="auth-divider"><span>or use Mobile / Gmail</span></div>
      ` : ''}

      <div class="row mb-2" style="gap:8px;">
        <button type="button" id="auth-method-phone" class="btn btn-sm ${authMethod === 'phone' ? 'btn-primary' : 'btn-ghost'}" style="flex:1;">Mobile Number</button>
        <button type="button" id="auth-method-gmail" class="btn btn-sm ${authMethod === 'gmail' ? 'btn-primary' : 'btn-ghost'}" style="flex:1;">Gmail / Email</button>
      </div>

      <form id="auth-form" class="stack-md">
        ${authTab === 'signup' ? `
          <div class="form-group">
            <label class="form-label">Your Full Name</label>
            <input name="fullName" class="input" placeholder="e.g. Garvit Sharma" required />
          </div>
        ` : ''}

        <div class="form-group">
          <label class="form-label">${authMethod === 'phone' ? 'Mobile Number (10 digits)' : 'Gmail / Email Address'}</label>
          <input name="identifier" type="${authMethod === 'phone' ? 'tel' : 'email'}" class="input"
            placeholder="${authMethod === 'phone' ? 'e.g. 9876543210' : 'e.g. student@gmail.com'}" required />
        </div>

        <div class="form-group">
          <label class="form-label">Password</label>
          <input name="password" type="password" minlength="4" class="input" placeholder="Enter password (min 4 chars)" required />
        </div>

        <button type="submit" id="auth-submit-btn" class="btn btn-primary" style="width:100%;padding:11px;">
          ${authTab === 'signup' ? 'Sign Up & Setup My Study Profile' : 'Login to My Dashboard'}
        </button>
      </form>

      <div class="muted mt-2" style="text-align:center;font-size:11.5px;">
        ${cloudReady
          ? 'Google Cloud Auto-Sync is active — your progress syncs across devices automatically.'
          : 'Auto-Save is active on this device. Your study progress is saved automatically.'}
      </div>
    </div>
  `;

  container.querySelector('#auth-install-btn')?.addEventListener('click', triggerInstallOrGuide);

  container.querySelector('#auth-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderAuthGate(container, { onAuthenticated });
  });

  container.querySelector('#auth-tab-signup').addEventListener('click', () => {
    authTab = 'signup';
    renderAuthGate(container, { onAuthenticated });
  });
  container.querySelector('#auth-tab-login').addEventListener('click', () => {
    authTab = 'login';
    renderAuthGate(container, { onAuthenticated });
  });
  container.querySelector('#auth-method-phone').addEventListener('click', () => {
    authMethod = 'phone';
    renderAuthGate(container, { onAuthenticated });
  });
  container.querySelector('#auth-method-gmail').addEventListener('click', () => {
    authMethod = 'gmail';
    renderAuthGate(container, { onAuthenticated });
  });

  container.querySelector('#auth-google-btn')?.addEventListener('click', async () => {
    try {
      const user = await firebaseSync.signInWithGoogle();
      if (!store.getState() || store.getState()?.auth?.uid !== user.uid) {
        store.hydrateCloudStudent(user.uid, user.email || user.phoneNumber || 'Google User', 'google', null, user.displayName || '');
      }
      try {
        await handleLoginNotificationFlow(store.getState(), { isNewSignup: false });
      } catch {
        // Notification errors must never block login
      }
      onAuthenticated(user);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const identifier = String(fd.get('identifier') || '').trim();
    const password = String(fd.get('password') || '');
    const fullName = String(fd.get('fullName') || '').trim();

    if (authMethod === 'phone' && !/^\+?\d{10,13}$/.test(identifier.replace(/[\s-]/g, ''))) {
      showToast('Please enter a valid 10-digit mobile number', 'error');
      return;
    }

    const btn = container.querySelector('#auth-submit-btn');
    btn.disabled = true;
    btn.textContent = authTab === 'signup' ? 'Creating account...' : 'Logging in...';

    try {
      // If Firebase Cloud is configured, sync via Firebase Auth automatically
      if (cloudReady) {
        const emailForAuth = authMethod === 'phone'
          ? `${identifier.replace(/\D/g, '')}@phone.bamnstar.app`
          : identifier;
        const user = authTab === 'signup'
          ? await firebaseSync.signUpWithEmail(emailForAuth, password)
          : await firebaseSync.signInWithEmail(emailForAuth, password);
        const stu = store.hydrateCloudStudent(user.uid, identifier, authMethod, null, fullName);
        try {
          await handleLoginNotificationFlow(stu || store.getState(), { isNewSignup: authTab === 'signup' });
        } catch {
          // Notification errors must never block login
        }
        onAuthenticated(user);
        return;
      }

      const stu = await store.loginOrSignUpLocal({
        identifier,
        password,
        method: authMethod,
        mode: authTab,
        displayName: fullName,
      });
      try {
        await handleLoginNotificationFlow(stu, { isNewSignup: authTab === 'signup' });
      } catch {
        // Notification errors must never block login
      }
      showToast(authTab === 'signup' ? 'Welcome to Topper!' : 'Welcome back!');
      onAuthenticated(stu);
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = authTab === 'signup' ? 'Sign Up & Setup My Study Profile' : 'Login to My Dashboard';
    }
  });
}
