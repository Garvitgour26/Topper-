// Automatic Google Cloud / Firebase Auth & Firestore Real-Time Sync
// Reads public Firebase Web Config automatically from /api/config (zero manual JSON for students).

const FB_VERSION = '10.14.1';

class FirebaseSyncService {
  constructor() {
    this.app = null;
    this.auth = null;
    this.db = null;
    this.user = null;
    this.sdk = null;
    this.configured = false;
    this.hasServerAI = false;
    this.status = 'local'; // 'local' | 'connecting' | 'signed-out' | 'synced' | 'error'
    this.statusMessage = 'Auto-Save Active';
    this.onStatusChange = null;
    this.onAuthUser = null;
    this.onRemoteStudent = null;
    this.unsubSnap = null;
  }

  setCallbacks({ onStatusChange, onAuthUser, onRemoteStudent }) {
    this.onStatusChange = onStatusChange;
    this.onAuthUser = onAuthUser;
    this.onRemoteStudent = onRemoteStudent;
  }

  setStatus(status, message) {
    this.status = status;
    this.statusMessage = message;
    if (this.onStatusChange) {
      this.onStatusChange({ status, message, user: this.user, configured: this.configured });
    }
  }

  async loadSDK() {
    if (this.sdk) return this.sdk;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-firestore.js`),
    ]);
    this.sdk = { appMod, authMod, fsMod };
    return this.sdk;
  }

  async initFromServer() {
    try {
      const resp = await fetch('/api/config');
      if (!resp.ok) throw new Error('Config endpoint unavailable');
      const cfg = await resp.json();
      this.hasServerAI = Boolean(cfg.hasServerAI);

      if (!cfg?.firebaseConfig?.apiKey || !cfg?.firebaseConfig?.projectId) {
        this.configured = false;
        this.setStatus('local', 'Auto-Save Active (Device)');
        return false;
      }

      this.configured = true;
      this.setStatus('connecting', 'Connecting Google Cloud...');
      const { appMod, authMod, fsMod } = await this.loadSDK();
      const existing = appMod.getApps().find((a) => a.name === 'bamnstarApp');
      this.app = existing || appMod.initializeApp(cfg.firebaseConfig, 'bamnstarApp');
      this.auth = authMod.getAuth(this.app);
      this.db = fsMod.getFirestore(this.app);

      authMod.onAuthStateChanged(this.auth, async (user) => {
        this.user = user || null;
        if (user) {
          this.setStatus('synced', 'Google Cloud Synced');
          if (this.onAuthUser) await this.onAuthUser(user);
          this.subscribeStudentDoc(user.uid);
        } else {
          if (this.unsubSnap) {
            this.unsubSnap();
            this.unsubSnap = null;
          }
          this.setStatus('signed-out', 'Cloud Ready (Sign in)');
        }
      });
      return true;
    } catch {
      this.configured = false;
      this.setStatus('local', 'Auto-Save Active (Device)');
      return false;
    }
  }

  subscribeStudentDoc(uid) {
    if (!this.db || !this.sdk || !uid) return;
    if (this.unsubSnap) this.unsubSnap();
    const { fsMod } = this.sdk;
    const ref = fsMod.doc(this.db, 'users', uid, 'plannerData', 'main');
    this.unsubSnap = fsMod.onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (data?.payload && this.onRemoteStudent) {
          try {
            const remote = JSON.parse(data.payload);
            this.onRemoteStudent(uid, remote);
          } catch {
            // Ignore malformed cloud payload
          }
        }
      },
      (err) => console.warn('Cloud listener notice:', err)
    );
  }

  async signInWithGoogle() {
    if (!this.auth || !this.sdk) {
      throw new Error('Google Cloud Sign-In activates once FIREBASE_WEB_CONFIG is set on the server.');
    }
    const { authMod } = this.sdk;
    const provider = new authMod.GoogleAuthProvider();
    const cred = await authMod.signInWithPopup(this.auth, provider);
    return cred.user;
  }

  async signInWithEmail(email, password) {
    if (!this.auth || !this.sdk) return null;
    const { authMod } = this.sdk;
    const cred = await authMod.signInWithEmailAndPassword(this.auth, email, password);
    return cred.user;
  }

  async signUpWithEmail(email, password) {
    if (!this.auth || !this.sdk) return null;
    const { authMod } = this.sdk;
    const cred = await authMod.createUserWithEmailAndPassword(this.auth, email, password);
    return cred.user;
  }

  async signOut() {
    if (this.unsubSnap) {
      this.unsubSnap();
      this.unsubSnap = null;
    }
    if (this.auth && this.sdk) {
      await this.sdk.authMod.signOut(this.auth);
    }
    this.user = null;
  }

  async pushStudentToCloud(studentState) {
    if (!this.db || !this.user || !this.sdk || !studentState) return;
    try {
      const { fsMod } = this.sdk;
      const ref = fsMod.doc(this.db, 'users', this.user.uid, 'plannerData', 'main');
      await fsMod.setDoc(ref, {
        payload: JSON.stringify(studentState),
        updatedAt: studentState.updatedAt || new Date().toISOString(),
      });
      this.setStatus('synced', 'Google Cloud Synced');
    } catch (err) {
      console.error('Firestore push failed:', err);
      this.setStatus('error', 'Cloud Sync Retrying...');
    }
  }
}

export const firebaseSync = new FirebaseSyncService();
