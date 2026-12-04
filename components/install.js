import { openModal } from './modal.js';
import { esc, showToast } from '../utils.js';

let deferredPrompt = null;

export function initInstallListener() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    showToast('Topper app installed on your device!');
  });
}

export async function triggerInstallOrGuide() {
  if (deferredPrompt) {
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === 'accepted') {
        showToast('Topper app installed on your device!');
        return;
      }
    } catch {
      // Fall through to install guide modal
    }
  }

  const origin = window.location.origin;
  const isLocal = /localhost|127\.0\.0\.1/.test(origin);

  openModal({
    title: 'Install Topper App on Phone / Desktop',
    width: '540px',
    bodyHtml: `
      <div class="stack-md">
        <div style="padding:12px 14px;border-radius:10px;background:var(--green-50);border:1px solid var(--green-200);">
          <strong style="color:var(--green-800);">Install Directly from Browser (Recommended — Works on Android & iPhone)</strong>
          <p class="muted" style="margin:4px 0 0;">
            ${isLocal
              ? 'Open your live Vercel HTTPS link on your phone browser to install Topper directly onto your Home Screen like a native app.'
              : 'Topper is a Progressive Web App (PWA) ready to install directly from your browser onto your phone.'}
          </p>
        </div>

        <div class="card" style="padding:14px;">
          <h4 style="margin:0 0 6px;">Android (Google Chrome)</h4>
          <ol style="margin:0;padding-left:18px;font-size:13px;color:var(--text-secondary);">
            <li>Open <strong>${esc(isLocal ? 'your Vercel HTTPS URL' : origin)}</strong> in Chrome.</li>
            <li>Tap the <strong>3 dots (⋮)</strong> at the top-right corner.</li>
            <li>Tap <strong>Add to Home screen</strong> → <strong>Install</strong> (or <strong>Install app</strong>).</li>
          </ol>
        </div>

        <div class="card" style="padding:14px;">
          <h4 style="margin:0 0 6px;">iPhone (Safari)</h4>
          <ol style="margin:0;padding-left:18px;font-size:13px;color:var(--text-secondary);">
            <li>Open <strong>${esc(isLocal ? 'your Vercel HTTPS URL' : origin)}</strong> in Safari.</li>
            <li>Tap the <strong>Share (↑)</strong> button at the bottom.</li>
            <li>Select <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
          </ol>
        </div>

        <div class="card" style="padding:14px;background:var(--bg-canvas);">
          <h4 style="margin:0 0 6px;">Need a Standalone Android <code>.apk</code> File?</h4>
          <p class="muted" style="margin:0 0 8px;">
            To package your live HTTPS Vercel site into a downloadable Android <code>.apk</code>, paste your Vercel URL into Microsoft's free PWABuilder tool:
          </p>
          <a href="https://www.pwabuilder.com/" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open PWABuilder (APK Generator)</a>
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" data-close="1">Got It</button>`,
  });
}
