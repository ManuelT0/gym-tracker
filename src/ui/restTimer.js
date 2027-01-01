// Rest timer on the workout screen. The running rest is only its end time, kept
// on this device (localStorage, never in backups); the time left is always
// computed from it. A tick changes the countdown text and nothing else, so it
// can never close the keyboard.
import { startTimer, remainingSeconds, adjustTimer, formatTime } from '../logic/timer.js';
import { getSettings, parseRestSeconds } from '../logic/settings.js';
import { el, icon, append } from './dom.js';

const KEY = 'gym-tracker:restTimer';
const STOPWATCH = 'M12 9v4l2.5 2M9 2h6M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16z';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const CLOSE = 'M6 6l12 12M18 6L6 18';
const WARN = 'M12 8v5M12 16.5v.5M12 3l10 18H2z';

function readStored() {
  try {
    const t = JSON.parse(localStorage.getItem(KEY));
    if (t && Number.isFinite(t.endAt) && t.endAt - Date.now() <= 600000) return { endAt: t.endAt };
  } catch (_) { /* no storage, or a bad value */ }
  return null;
}

let timer = readStored(); // { endAt } or null; also works if storage is blocked
let announced = null; // endAt of the rest already announced as over

function setTimer(next) {
  timer = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch (_) { /* convenience only */ }
}

// For Finish, import and "Delete all data".
export function clearRestTimer() {
  setTimer(null);
}

// saveSeconds(record, onSaved) writes the settings record and then redraws.
// onRowGone() is called when Skip or Dismiss leaves no row to hold the focus.
export function createRestTimer(state, saveSeconds, onRowGone) {
  const row = el('div', { class: 'rest' });
  const chip = el('span', { class: 'rest-chip', role: 'timer', 'aria-label': 'Rest timer', hidden: true });
  const live = el('span', { class: 'sr-only', role: 'status' });
  document.getElementById('app').append(live); // outside the screen, so redraws keep it

  let shown = null; // mode the row was last built for
  let time = null; // countdown element of the row
  let interval = null;
  let keyboard = false;
  let editing = false;
  let nextFocus = null; // where the redraw after a save puts the focus
  let draft = '';
  let error = '';
  let errorFresh = false; // shake once, not on every rebuild
  let disposed = false;

  // ---- keep the screen on (best effort) ----
  let lock = null;
  let wanted = false;
  let pending = false;

  function keepAwake() {
    wanted = true;
    if (lock || pending || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    pending = true;
    try {
      navigator.wakeLock.request('screen').then((l) => {
        pending = false;
        if (!wanted) { l.release().catch(() => {}); return; } // no longer needed
        lock = l;
        l.addEventListener('release', () => { if (lock === l) lock = null; });
      }).catch(() => { pending = false; });
    } catch (_) {
      pending = false;
    }
  }

  function letSleep() {
    wanted = false;
    const l = lock;
    lock = null;
    if (l) l.release().catch(() => {});
  }

  // ---- state ----
  const mode = () => {
    if (timer) return remainingSeconds(timer, Date.now()) > 0 ? 'run' : 'over';
    return editing ? 'edit' : 'idle';
  };
  const defaultSeconds = () => getSettings(state.data.settings).restSeconds;

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function sync() {
    const m = mode();
    const inRow = row.contains(document.activeElement); // typing the default keeps the row
    row.hidden = keyboard && !inRow && m !== 'edit';
    chip.hidden = !(row.hidden && (m === 'run' || m === 'over'));
    chip.classList.toggle('over', m === 'over');
    setText(chip, m === 'run' ? formatTime(remainingSeconds(timer, Date.now())) : m === 'over' ? 'Rest over' : '');
  }

  // Timer side effects for the current mode: interval, screen lock, announcement.
  function effects(m) {
    if (m === 'run') {
      if (!interval) interval = setInterval(tick, 250);
      keepAwake();
      live.textContent = '';
    } else {
      clearInterval(interval);
      interval = null;
      letSleep();
      if (m === 'over' && announced !== timer.endAt) {
        announced = timer.endAt;
        setTimeout(() => { if (!disposed && mode() === 'over') live.textContent = 'Rest over'; }, 100);
      } else if (m !== 'over') live.textContent = '';
    }
  }

  function tick() {
    if (mode() !== shown) { paint(); return; }
    const left = formatTime(remainingSeconds(timer, Date.now()));
    setText(time, left);
    if (!chip.hidden) setText(chip, left);
  }

  // Rebuilds the row. `focus` is a selector to move to; otherwise focus stays in the row if it was there.
  function paint(focus) {
    if (disposed) return;
    const m = mode();
    const fresh = m === 'over' && shown === 'run';
    const hadFocus = row.contains(document.activeElement);
    const target = focus || nextFocus;
    nextFocus = null;
    shown = m;
    time = null;
    row.dataset.mode = m;
    row.replaceChildren();

    if (m === 'idle') {
      append(row,
        startButton(),
        el('button', {
          type: 'button', class: 'rest-btn rest-edit press', 'aria-label': 'Change default rest time',
          onclick: () => { editing = true; draft = String(defaultSeconds()); error = ''; paint('.rest-input'); }
        }, [icon(PENCIL, 19)]));
    } else if (m === 'edit') {
      append(row, el('label', { for: 'rest-seconds', class: 'dock-label', text: 'Default rest · seconds' }), editForm(), editError());
    } else if (m === 'run') {
      time = el('span', { class: 'rest-time', role: 'timer', 'aria-label': 'Rest time left', text: formatTime(remainingSeconds(timer, Date.now())) });
      append(row,
        time,
        el('button', { type: 'button', class: 'rest-btn rest-minus press', 'aria-label': '15 seconds less', text: '−15', onclick: () => adjust(-15) }),
        el('button', { type: 'button', class: 'rest-btn rest-plus press', 'aria-label': '15 seconds more', text: '+15', onclick: () => adjust(15) }),
        el('button', { type: 'button', class: 'rest-btn rest-skip press', text: 'Skip', onclick: () => stop() }));
    } else {
      append(row,
        el('span', { class: 'rest-over' + (fresh ? ' fresh' : ''), text: 'Rest over' }),
        startButton(),
        el('button', { type: 'button', class: 'rest-btn rest-dismiss press', 'aria-label': 'Dismiss rest over', onclick: () => stop() }, [icon(CLOSE, 18, 2.4)]));
    }

    effects(m);
    if (target || hadFocus) {
      row.hidden = false; // a hidden row cannot take the focus
      row.querySelector(target || (m === 'run' ? '.rest-skip' : '.rest-start'))?.focus({ preventScroll: true });
    }
    sync();
  }

  function startButton() {
    return el('button', {
      type: 'button', class: 'rest-btn rest-start press',
      onclick: () => {
        setTimer(startTimer(defaultSeconds(), Date.now()));
        keepAwake(); // asked for directly from the tap
        paint();
      }
    }, [icon(STOPWATCH, 18), 'Rest ' + formatTime(defaultSeconds())]);
  }

  function adjust(delta) {
    if (mode() !== 'run') { paint(); return; } // it ended just before the tap
    setTimer(adjustTimer(timer, delta, Date.now()));
    if (timer) tick();
    else stop(); // moves the focus as Skip does
  }

  function stop() {
    setTimer(null);
    paint();
    if (!row.getClientRects().length) onRowGone();
  }

  function editError() {
    const shake = errorFresh;
    errorFresh = false;
    return error ? el('p', { id: 'rest-err', class: 'dock-err' + (shake ? ' dock-shake' : ''), role: 'alert' }, [icon(WARN, 18, 2.2), error]) : null;
  }

  function editForm() {
    const input = el('input', {
      id: 'rest-seconds', class: 'rest-input', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done',
      'aria-invalid': error ? 'true' : null, 'aria-describedby': error ? 'rest-err' : null
    });
    input.value = draft;
    input.addEventListener('input', () => {
      draft = input.value;
      error = '';
      row.querySelector('#rest-err')?.remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
    const submit = (e) => {
      e.preventDefault();
      const res = parseRestSeconds(draft);
      if (!res.ok) { error = res.error; errorFresh = true; paint('.rest-input'); return; }
      saveSeconds({ ...getSettings(state.data.settings), restSeconds: res.value }, () => { editing = false; error = ''; nextFocus = '.rest-edit'; });
    };
    return el('form', { class: 'rest-form', novalidate: true, onsubmit: submit }, [
      el('div', { class: 'rest-field' }, [input]),
      el('button', { type: 'submit', class: 'save-btn rest-save press', text: 'Save' }),
      el('button', {
        type: 'button', class: 'rest-btn rest-cancel press', 'aria-label': 'Cancel',
        onclick: () => { editing = false; error = ''; paint('.rest-edit'); }
      }, [icon(CLOSE, 18, 2.4)])
    ]);
  }

  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    if (mode() !== shown) paint();
    else if (shown === 'run') { tick(); keepAwake(); }
  };
  document.addEventListener('visibilitychange', onVisible);

  return {
    row,
    chip,
    paint: () => paint(),
    sync,
    isActive: () => !!timer,
    mode,
    setKeyboard(open) { keyboard = open; sync(); },
    dispose() {
      disposed = true;
      clearInterval(interval);
      letSleep();
      document.removeEventListener('visibilitychange', onVisible);
      live.remove();
    }
  };
}
