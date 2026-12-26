import { el, icon } from './dom.js';

const host = () => document.getElementById('app');

let closeCurrent = null;

// Closes the open confirm sheet (if any); its promise resolves false.
export function closeSheet() {
  if (closeCurrent) closeCurrent(false);
}

// Bottom-sheet confirm. Resolves true on confirm, false on cancel/scrim/Escape/close.
// Only one sheet can be open: opening a new one cancels the old one.
export function confirmSheet({ title, message, confirmLabel = 'Delete', cancelLabel = 'Cancel' }) {
  closeSheet();
  return new Promise((resolve) => {
    const previous = document.activeElement;
    let scrim;
    const done = (value) => {
      document.removeEventListener('keydown', onKey);
      closeCurrent = null;
      scrim.remove();
      if (previous && previous.isConnected) previous.focus();
      resolve(value);
    };
    const cancelBtn = el('button', { type: 'button', class: 'btn btn-neutral press', text: cancelLabel, onclick: () => done(false) });
    const okBtn = el('button', { type: 'button', class: 'btn btn-danger press', text: confirmLabel, onclick: () => done(true) });
    const onKey = (e) => {
      if (e.key === 'Escape') { done(false); return; }
      if (e.key !== 'Tab') return;
      // Keep Tab inside the sheet.
      const first = cancelBtn, last = okBtn;
      if (!scrim.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    scrim = el('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) done(false); } }, [
      el('div', { class: 'sheet', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title', 'aria-describedby': 'sheet-msg' }, [
        el('div', {}, [
          el('h3', { id: 'sheet-title', text: title }),
          el('p', { id: 'sheet-msg', text: message })
        ]),
        el('div', { class: 'sheet-actions' }, [cancelBtn, okBtn])
      ])
    ]);
    closeCurrent = done;
    document.addEventListener('keydown', onKey);
    host().append(scrim);
    cancelBtn.focus();
  });
}

const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const WARN = 'M12 8v5M12 16.5v.5M12 3l10 18H2z';
const INFO = 'M12 11v5M12 7.5v.5M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0';
const CLOSE = 'M6 6l12 12M18 6L6 18';

let toastTimer = null;
// toast({ type: 'error' | 'success' | 'info', title, body })
export function toast({ type = 'error', title, body = '' }, ms = 4000) {
  host().querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const t = el('div', { class: 'toast toast-' + type, role: 'status' }, [
    type === 'success' ? icon(CHECK, 22, 2.4) : type === 'info' ? icon(INFO, 22, 2.2) : icon(WARN, 22, 2.2),
    el('span', { class: 'toast-text' }, [
      el('span', { class: 'toast-title', text: title }),
      body ? el('span', { class: 'toast-body', text: body }) : null
    ]),
    el('button', { type: 'button', class: 'toast-x', 'aria-label': 'Dismiss', onclick: () => t.remove() }, [icon(CLOSE, 18, 2.2)])
  ]);
  host().append(t);
  toastTimer = setTimeout(() => t.remove(), ms);
}
