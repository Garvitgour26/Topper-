import { esc } from '../utils.js';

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

export function closeModal() {
  const root = document.getElementById('modal-root');
  root.classList.add('hidden');
  root.innerHTML = '';
}
