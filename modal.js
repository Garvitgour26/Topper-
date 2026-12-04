import { esc, safeUrl, showToast } from '../utils.js';

export function openModal({ title, bodyHtml, footerHtml = '', width = '560px', onMount }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" data-close="1"></div>
    <div class="modal-dialog" style="max-width:${esc(width)}">
      <div class="modal-header">
        <h3>${esc(title)}</h3>
        <button class="icon-btn" data-close="1" aria-label="Close modal">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;
  root.classList.remove('hidden');

  const close = () => {
    root.classList.add('hidden');
    root.innerHTML = '';
  };

  root.querySelectorAll('[data-close="1"]').forEach((el) => {
    el.addEventListener('click', close);
  });

  if (onMount) onMount(root, close);
  return close;
}

export function openInAppLinkViewer({ url, title = 'In-App Official Resource' }) {
  const safeHref = safeUrl(url);
  const isOfficialPortal = /rajeduboard\.rajasthan\.gov\.in|ncert\.nic\.in|cbseacademic\.nic\.in/i.test(safeHref);

  openModal({
    title: title || 'Topper In-App Viewer',
    width: '620px',
    bodyHtml: `
      <div class="stack-md">
        <div style="padding:10px 12px;border-radius:10px;background:var(--green-50);border:1px solid var(--green-200);font-size:12.5px;">
          <strong>App Mode Active:</strong> Keeping you inside the Topper App (phone browser will not open).
        </div>
        <div class="between" style="gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--bg-canvas);">
          <span class="muted" style="font-size:12px;word-break:break-all;flex:1;">${esc(safeHref)}</span>
          <button type="button" id="inapp-copy-url-btn" class="btn btn-secondary btn-sm">Copy Link</button>
        </div>
        <div id="inapp-viewer-body" style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-surface);max-height:340px;overflow-y:auto;">
          ${isOfficialPortal
            ? '<div class="muted" style="font-size:13px;">Loading official portal highlights directly inside Topper App...</div>'
            : '<div class="muted" style="font-size:13px;">External page preview is kept inside Topper App. You can copy the URL above if needed.</div>'}
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" data-close="1">Close Viewer</button>`,
    onMount: async (root) => {
      root.querySelector('#inapp-copy-url-btn')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(safeHref);
          showToast('Link copied');
        } catch {
          showToast('Copy not supported on this device', 'error');
        }
      });

      if (!isOfficialPortal) return;
      const bodyEl = root.querySelector('#inapp-viewer-body');
      try {
        const res = await fetch('/api/official-check');
        const data = await res.json();
        const items = [];
        for (const src of data?.sources || []) {
          for (const it of src.items || []) {
            items.push({ source: src.source, title: it.title, url: it.url });
          }
        }
        if (!bodyEl) return;
        bodyEl.innerHTML = items.length
          ? `<div style="font-weight:600;font-size:13px;margin-bottom:8px;">Latest Official Portal Announcements (Loaded In-App)</div>
             <ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.5;">
               ${items.slice(0, 12).map((i) => `<li style="margin-bottom:6px;"><strong>[${esc(i.source)}]</strong> ${esc(i.title)}</li>`).join('')}
             </ul>`
          : `<div class="muted" style="font-size:13px;">Connected inside Topper App. Official updates sync automatically under <strong>RBSE &amp; NCERT Updates</strong>.</div>`;
      } catch {
        if (bodyEl) {
          bodyEl.innerHTML = `<div class="muted" style="font-size:13px;">Staying inside Topper App. Check latest synced announcements inside the <strong>RBSE &amp; NCERT Updates</strong> tab.</div>`;
        }
      }
    },
  });
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.innerHTML = '';
}
