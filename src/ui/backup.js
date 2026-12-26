import { buildExport, parseImport, emptyData } from '../logic/backup.js';
import { APP_VERSION } from '../logic/version.js';
import { loadAll, replaceAll, clearAll } from '../storage.js';
import { el, icon, clear, append } from './dom.js';
import { confirmSheet, toast } from './dialogs.js';
import { discardRoutineDraft } from './library.js';
import { clearRestTimer } from './restTimer.js';
import { discardFoodDrafts } from './food.js';

const DOWNLOAD = 'M12 3v12M7 10l5 5 5-5M5 21h14';
const UPLOAD = 'M12 15V3M7 8l5-5 5 5M5 21h14';
const KEY = 'gym-tracker:lastExport';

let busy = false;

function readLast() {
  try { const n = Number(localStorage.getItem(KEY)); return Number.isFinite(n) && n > 0 ? n : null; } catch (_) { return null; }
}
function saveLast(t) {
  try { localStorage.setItem(KEY, String(t)); } catch (_) { /* convenience only */ }
}
const two = (n) => String(n).padStart(2, '0');
const isoDay = (t) => { const d = new Date(t); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
function stamp(t) {
  const d = new Date(t);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return day + ', ' + two(d.getHours()) + ':' + two(d.getMinutes());
}
const lastText = (t) => (t ? stamp(t) : 'never');

export function renderBackup(root, state) {
  let disposed = false;
  const lastEl = el('span', { class: 'bk-last', text: 'Last export: ' + lastText(readLast()) });
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const exportBtn = el('button', { type: 'button', class: 'btn bk-primary press', text: 'Export backup' });
  const importBtn = el('button', { type: 'button', class: 'btn btn-neutral bk-secondary press', text: 'Choose file…' });
  const wipeBtn = el('button', { type: 'button', class: 'btn btn-neutral bk-wipe press', text: 'Delete all data' });

  const setDisabled = (v) => { for (const b of [exportBtn, importBtn, wipeBtn]) b.disabled = v; };
  async function guarded(fn) {
    if (busy || disposed) return;
    busy = true;
    try { await fn(); } finally {
      busy = false;
      if (!disposed) setDisabled(false);
    }
  }

  const doExport = () => guarded(async () => {
    try {
      const now = Date.now();
      const text = JSON.stringify(buildExport(state.data, now));
      const check = parseImport(text);
      if (!check.ok) {
        toast({ type: 'error', title: 'Export failed', body: check.error + ' Nothing was downloaded.' });
        return;
      }
      const name = 'gym-tracker-' + isoDay(now) + '.json';
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = el('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      saveLast(now);
      if (!disposed) lastEl.textContent = 'Last export: ' + lastText(now);
      toast({ type: 'success', title: 'Backup saved', body: name });
    } catch (err) {
      console.error(err);
      toast({ type: 'error', title: 'Export failed', body: 'Nothing was downloaded. Please try again.' });
    }
  });

  // The screen the user moved to still shows the old data.
  const redrawIfLeft = () => { if (disposed) window.dispatchEvent(new Event('data-replaced')); };

  const badFile = (why) => toast({ type: 'error', title: 'Can’t read that file', body: (why ? why + ' ' : 'It isn’t a valid Gym Tracker backup. ') + 'Your current data was not changed.' });

  const doImport = (file) => guarded(async () => {
    try {
      let text;
      try { text = await file.text(); } catch (err) { console.error(err); badFile(); return; }
      const res = parseImport(text);
      if (!res.ok) { badFile(res.error); return; }
      let when = 'an earlier date';
      try {
        const t = JSON.parse(text).exportedAt;
        if (Number.isFinite(t)) when = new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      } catch (_) { /* keep default */ }
      const ok = await confirmSheet({
        title: 'Replace all data?',
        message: 'This replaces all current data, including water, meals and goals, with the backup from ' + when + '.'
          + (res.fromVersion === 1 ? ' That file has no water or meals, so those on this phone will be deleted, and your goals will be reset.' : ''),
        confirmLabel: 'Replace'
      });
      if (!ok || disposed) return;
      setDisabled(true);
      state.replacing = true; // the workout screen saves nothing meanwhile
      await replaceAll(res.value);
      clearRestTimer();
      discardRoutineDraft();
      try { state.data = await loadAll(); } catch (err) { console.error(err); state.data = res.value; }
      state.replacing = false;
      discardFoodDrafts(); // after the reload, so nothing typed during it survives
      redrawIfLeft();
      toast({ type: 'success', title: 'Backup restored', body: res.fromVersion === 1
        ? 'Workouts, sets, exercises and routines are back. Water and meals are empty.'
        : 'Workouts, sets, exercises, routines, water, meals and goals are back.' });
    } catch (err) {
      state.replacing = false;
      console.error(err);
      toast({ type: 'error', title: 'Could not restore', body: 'Your current data was not changed. Please try again.' });
    }
  });

  const doWipe = () => guarded(async () => {
    try {
      const first = await confirmSheet({ title: 'Delete all data?', message: 'Every workout, set, exercise, routine, water entry and meal on this phone will be deleted, and your goals will be reset.', confirmLabel: 'Continue' });
      if (!first || disposed) return;
      const second = await confirmSheet({ title: 'Are you sure?', message: 'This can’t be undone.', confirmLabel: 'Delete everything' });
      if (!second || disposed) return;
      setDisabled(true);
      state.replacing = true;
      await clearAll();
      clearRestTimer();
      discardFoodDrafts();
      discardRoutineDraft();
      state.data = emptyData();
      state.replacing = false;
      redrawIfLeft();
      toast({ type: 'success', title: 'All data deleted', body: 'The app is now empty.' });
    } catch (err) {
      state.replacing = false;
      console.error(err);
      toast({ type: 'error', title: 'Could not delete', body: 'Nothing was changed. Please try again.' });
    }
  });

  exportBtn.addEventListener('click', doExport);
  importBtn.addEventListener('click', () => { if (!busy) fileInput.click(); });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = ''; // so the same file can be chosen again
    if (file) doImport(file);
  });
  wipeBtn.addEventListener('click', doWipe);

  const head = (path, cls, title, text) => el('div', { class: 'bk-head' }, [
    el('span', { class: 'bk-icon ' + cls }, [icon(path, 24, 2)]),
    el('div', { class: 'bk-text' }, [el('h2', { text: title }), el('p', { text })])
  ]);

  clear(root);
  append(root, el('div', { class: 'bk' }, [
    el('h1', { class: 'lift', text: 'Backup' }),
    el('div', { class: 'bk-status lift' }, [
      el('span', { class: 'live', 'aria-hidden': 'true' }),
      el('span', { text: 'Everything is saved on this phone and works without internet.' })
    ]),
    el('section', { class: 'bk-card lift d1' }, [
      head(DOWNLOAD, 'bk-icon-accent', 'Export your data', 'Saves your workouts, sets, exercises, routines, water, meals and goals to one JSON file. Keep it somewhere safe.'),
      exportBtn, lastEl
    ]),
    el('section', { class: 'bk-card lift d2' }, [
      head(UPLOAD, '', 'Import a backup', 'Restores workouts, water, meals, goals and the rest of your data from an exported file. If the file is damaged, nothing is changed.'),
      importBtn, fileInput
    ]),
    el('section', { class: 'bk-card lift d3' }, [
      el('div', { class: 'bk-text' }, [el('h2', { text: 'Delete all data' }), el('p', { text: 'Removes everything from this phone, including water, meals and goals. Export a backup first if you might want it back.' })]),
      wipeBtn
    ]),
    el('p', { class: 'bk-version lift d3', text: 'Version ' + APP_VERSION })
  ]));
  return () => { disposed = true; };
}
