import { newId } from '../logic/ids.js';
import { activeWorkout, finishWorkout, setsFor } from '../logic/workouts.js';
import { activeExercises, exerciseName } from '../logic/exercises.js';
import { parseWeight, parseReps } from '../logic/validate.js';
import { lastTime, formatSets } from '../logic/lastTime.js';
import { prSetIds } from '../logic/records.js';
import { el, icon, clear, append, watchKeyboard } from './dom.js';
import { toast, confirmSheet, closeSheet } from './dialogs.js';
import { commit } from './data.js';
import { createRestTimer, clearRestTimer } from './restTimer.js';
import { createMascot } from './mascot.js';

const BACK = 'M15 6l-6 6 6 6';
const PLUS = 'M12 5v14M5 12h14';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const WARN = 'M12 8v5M12 16.5v.5M12 3l10 18H2z';
const CLOCK = 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2';
const TROPHY = 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3';

let busy = false; // one save at a time, across screen visits
let activeDraw = null;

const fmtSet = (s) => (s.weight === 0 ? 'BW' : s.weight + ' kg') + ' × ' + s.reps;
const byTime = (a, b) => a.loggedAt - b.loggedAt;

export function renderWorkout(root, state) {
  const view = { disposed: false, leaving: false, sel: null, picking: false, error: '', errField: null, errFresh: false, prText: '', prFresh: false, w: '', r: '', newSet: null, focus: null, prefillFor: null, lastEx: null };
  const current = () => activeWorkout(state.data.workouts);
  // True when an import or "Delete all data" has replaced (or is replacing) the workout on screen.
  const stale = (w) => state.replacing || current()?.id !== w.id;
  const rest = createRestTimer(state, (record, onSaved) => guarded(async () => {
    await save([{ type: 'put', store: 'settings', record }]);
    onSaved();
  }, ['.rest-input']), () => root.querySelector('.tab-add')?.focus()); // exercise picker
  const mascot = createMascot(rest.mode);

  function selectedId(w) {
    if (!w.exerciseIds.includes(view.sel)) view.sel = w.exerciseIds[0] || null;
    return view.sel;
  }

  // Prefill: last set of this exercise in this workout, else first set of "last time", else empty.
  function prefill(w, exId) {
    const mine = setsFor(state.data.sets, w.id, exId).slice().sort(byTime);
    const src = mine.length ? mine[mine.length - 1]
      : (lastTime(state.data.workouts, state.data.sets, exId, w.id)?.sets[0] || null);
    view.w = src ? String(src.weight) : '';
    view.r = src ? String(src.reps) : '';
    view.prefillFor = w.id + '|' + exId;
  }

  // Only a failed write is reported as "not saved".
  async function save(ops) {
    try {
      await commit(state, ops);
    } catch (err) {
      err.notSaved = true;
      throw err;
    }
  }

  async function guarded(fn, failFocus) {
    if (busy || view.disposed) return;
    busy = true;
    root.querySelectorAll('button, input').forEach((n) => { n.disabled = true; });
    try {
      await fn();
    } catch (err) {
      console.error(err);
      if (err && err.notSaved) toast({ type: 'error', title: 'Could not save', body: 'Your change was not saved. Please try again.' });
      else toast({ type: 'error', title: 'Something went wrong', body: 'Please try again.' });
      view.focus = failFocus || null;
    } finally {
      busy = false;
      if (view.leaving) return;
      (view.disposed ? activeDraw : draw)?.();
    }
  }

  function selectExercise(w, id) {
    view.sel = id; view.picking = false; view.error = ''; view.prText = ''; view.newSet = null;
    prefill(w, id);
    draw();
  }

  const addExercise = (w, id) => guarded(async () => {
    if (stale(w)) return; // guarded redraws
    await save([{ type: 'put', store: 'workouts', record: { ...w, exerciseIds: [...w.exerciseIds, id] } }]);
    view.sel = id; view.picking = false; view.error = ''; view.prText = '';
    prefill(w, id);
    view.focus = ['.add-set'];
  }, ['[data-pick]']);

  const addSet = (w, exId) => guarded(async () => {
    if (stale(w)) return;
    const pw = parseWeight(view.w);
    if (!pw.ok) { view.error = pw.error; view.errField = 'w'; view.errFresh = true; view.prText = ''; view.focus = ['#w']; return; }
    const pr = parseReps(view.r);
    if (!pr.ok) { view.error = pr.error; view.errField = 'r'; view.errFresh = true; view.prText = ''; view.focus = ['#r']; return; }
    const set = { id: newId('st'), workoutId: w.id, exerciseId: exId, weight: pw.value, reps: pr.value, loggedAt: Date.now() };
    await save([{ type: 'put', store: 'sets', record: set }]);
    view.error = ''; view.errField = null; view.newSet = set.id; view.w = String(set.weight); view.r = String(set.reps);
    view.prText = prSetIds(state.data.sets, exId).has(set.id) ? exerciseName(state.data.exercises, exId) + ' · ' + fmtSet(set) : '';
    view.prFresh = !!view.prText;
    if (view.prText) mascot.celebrate();
    view.focus = ['.add-set'];
  }, ['#w']);

  const deleteSet = (w, exId, set, n) => guarded(async () => {
    const trash = '[data-del="' + CSS.escape(set.id) + '"]';
    const yes = await confirmSheet({
      title: 'Delete set ' + n + '?',
      message: fmtSet(set) + ' on ' + exerciseName(state.data.exercises, exId) + ' will be removed from this workout.',
      confirmLabel: 'Delete'
    });
    if (!yes) { view.focus = [trash]; return; }
    if (stale(w)) return;
    await save([{ type: 'remove', store: 'sets', id: set.id }]);
    view.prText = ''; view.newSet = null; view.error = ''; view.errField = null;
    prefill(w, exId);
    view.focus = ['.add-set'];
  }, ['[data-del="' + CSS.escape(set.id) + '"]']);

  const finish = (w) => guarded(async () => {
    if (stale(w)) return;
    await save([{ type: 'put', store: 'workouts', record: finishWorkout(w, Date.now()) }]);
    clearRestTimer();
    view.leaving = true;
    location.hash = '#today';
  }, ['#finish']);

  // ---- pieces ----
  function stepper(id, label, dec, inc, value, onChange, mode) {
    const input = el('input', { id, inputmode: mode, autocomplete: 'off', 'aria-invalid': view.error && view.errField === id ? 'true' : null, 'aria-describedby': view.error && view.errField === id ? 'set-err' : null });
    input.value = value;
    input.addEventListener('input', () => {
      onChange(input.value); view.error = '';
      document.getElementById('set-err')?.remove();
      root.querySelectorAll('#w,#r').forEach((n) => { n.removeAttribute('aria-describedby'); n.removeAttribute('aria-invalid'); });
    });
    const step = (delta) => { const v = onChange(null, delta); input.value = v; view.error = ''; document.getElementById('set-err')?.remove(); };
    return el('div', { class: 'dock-col' }, [
      el('label', { for: id, class: 'dock-label', text: label }),
      el('div', { class: 'field-box' }, [
        el('button', { type: 'button', class: 'step press', 'aria-label': dec, text: '−', onclick: () => step(-1) }),
        input,
        el('button', { type: 'button', class: 'step press', 'aria-label': inc, text: '+', onclick: () => step(1) })
      ])
    ]);
  }

  function dock(w, exId) {
    const weightChange = (v, delta) => {
      if (v !== null) { view.w = v; return v; }
      const n = Number(String(view.w).trim().replace(',', '.'));
      const ok = String(view.w).trim() !== '' && Number.isFinite(n);
      const base = ok ? Math.min(500, Math.max(0, n)) : 0;
      const next = Math.min(500, Math.max(0, Math.round((base + delta * 2.5) * 10) / 10));
      view.w = String(next); return view.w;
    };
    const repsChange = (v, delta) => {
      if (v !== null) { view.r = v; return v; }
      const n = Number(String(view.r).trim().replace(',', '.'));
      const ok = String(view.r).trim() !== '' && Number.isFinite(n);
      const base = ok ? Math.min(100, Math.max(1, Math.round(n))) : 0;
      const next = Math.min(100, Math.max(1, base + delta));
      view.r = String(next); return view.r;
    };
    const form = el('form', { class: 'dock-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); addSet(w, exId); } }, [
      view.error ? el('p', { id: 'set-err', class: 'dock-err' + (view.errFresh ? ' dock-shake' : ''), role: 'alert' }, [icon(WARN, 18, 2.2), view.error]) : null,
      el('div', { class: 'dock-grid' }, [
        stepper('w', 'Weight · kg', 'Decrease weight by 2.5', 'Increase weight by 2.5', view.w, weightChange, 'decimal'),
        stepper('r', 'Reps', 'One rep fewer', 'One rep more', view.r, repsChange, 'numeric')
      ]),
      el('button', { type: 'submit', class: 'add-set press' }, [icon(PLUS, 20, 2.6), 'Add set'])
    ]);
    return el('div', { class: 'dock' }, [rest.row, form]);
  }

  function picker(w) {
    const avail = activeExercises(state.data.exercises).filter((e) => !w.exerciseIds.includes(e.id));
    const empty = w.exerciseIds.length === 0;
    return el('div', { class: 'stack' }, [
      el('h2', { class: 'wk-ex', text: empty ? 'Add your first exercise' : 'Add exercise' }),
      avail.length
        ? el('div', { class: 'list picker' }, avail.map((e) => el('button', {
            type: 'button', class: 'pick', 'data-pick': e.id, 'aria-label': 'Add ' + e.name, onclick: () => addExercise(w, e.id)
          }, [icon(PLUS, 18), e.name])))
        : el('p', { class: 'empty', text: state.data.exercises.some((e) => !e.deleted)
            ? 'All your exercises are already in this workout.' : 'You have no exercises yet.' }),
      state.data.exercises.some((e) => !e.deleted) ? null
        : el('a', { class: 'dashed-btn press', href: '#library' }, [icon(PLUS, 18), 'Create exercises in Library']),
      empty ? null : el('button', { type: 'button', class: 'dashed-btn press', text: 'Cancel', onclick: () => { view.picking = false; draw(); } })
    ]);
  }

  function body(w, exId) {
    const name = exerciseName(state.data.exercises, exId);
    const lt = lastTime(state.data.workouts, state.data.sets, exId, w.id);
    const prs = prSetIds(state.data.sets, exId);
    const sets = setsFor(state.data.sets, w.id, exId).slice().sort(byTime);
    const ltDate = lt ? new Date(lt.startedAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') : '';
    return el('div', { class: 'wk-body' }, [
      el('div', { class: 'wk-group' }, [
        el('h2', { class: 'wk-ex', text: name }),
        el('div', { class: 'last-pill' }, [
          icon(CLOCK, 20, 2),
          el('span', { class: 'last-label', text: lt ? 'Last time · ' + ltDate : 'No previous data' }),
          lt ? el('span', { class: 'last-val', text: formatSets(lt.sets) }) : null
        ])
      ]),
      view.prText ? el('div', { class: 'prrow' + (view.prFresh ? ' fresh' : ''), role: 'status' }, [
        el('span', { class: 'pr' }, [icon(TROPHY, 26, 2.2)]),
        el('span', { class: 'pr-text' }, [el('strong', { text: 'New personal record!' }), el('span', { text: view.prText })])
      ]) : null,
      el('section', { class: 'sets', 'aria-label': 'Sets' }, sets.length
        ? sets.map((s, i) => el('div', { class: 'setrow' + (view.newSet === s.id ? ' row' : ''), 'data-set': s.id }, [
            el('span', { class: 'set-n', text: String(i + 1) }),
            el('span', { class: 'set-label', text: fmtSet(s) }),
            prs.has(s.id) ? el('span', { class: 'pr-badge' + (view.newSet === s.id ? ' pop' : ''), text: 'PR' }) : null,
            el('button', {
              type: 'button', class: 'icon-btn press', 'aria-label': 'Delete set ' + (i + 1), 'data-del': s.id,
              onclick: () => deleteSet(w, exId, s, i + 1)
            }, [icon(TRASH, 20)])
          ]))
        : [el('p', { class: 'empty', text: lt ? 'No sets yet.' : 'No sets yet. Your first one is always a PR.' })])
    ]);
  }

  function applyFocus() {
    const list = view.focus; view.focus = null;
    for (const sel of list || []) {
      const n = root.querySelector(sel);
      if (n && !n.disabled) { n.focus(); return; }
    }
  }

  function draw() {
    if (view.disposed) return;
    const oldMain = root.querySelector('.wk-main');
    const oldTabs = root.querySelector('.tabs');
    const keepTop = oldMain ? oldMain.scrollTop : 0;
    const keepLeft = oldTabs ? oldTabs.scrollLeft : 0;
    clear(root);
    const w = current();
    if (!w) {
      append(root, el('div', { class: 'stack wk-pad' }, [
        el('h1', { text: 'Workout' }),
        el('p', { class: 'hint', text: 'No workout in progress.' }),
        el('a', { class: 'dashed-btn press', href: '#today' }, ['Go to Today'])
      ]));
      return;
    }
    const exId = selectedId(w);
    if (view.prefillFor !== w.id + '|' + exId && !view.picking) prefill(w, exId);
    const total = state.data.sets.filter((s) => s.workoutId === w.id).length;
    const started = new Date(w.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const showPicker = view.picking || !exId;

    append(root,
      el('header', { class: 'wk-head' }, [
        el('a', { class: 'back press', href: '#today', 'aria-label': 'Back to Today', onclick: (e) => { if (busy) e.preventDefault(); } }, [icon(BACK, 22, 2.2)]),
        el('div', { class: 'wk-title' }, [
          el('h1', { text: w.name }),
          el('span', { class: 'wk-sub', text: 'Started ' + started + ' · ' + total + (total === 1 ? ' set logged' : ' sets logged') })
        ]),
        rest.chip,
        el('button', { type: 'button', id: 'finish', class: 'pill pill-neutral press', text: 'Finish', onclick: () => finish(w) })
      ]),
      el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Exercises in this workout' }, [
        ...w.exerciseIds.map((id) => {
          const n = setsFor(state.data.sets, w.id, id).length;
          return el('button', {
            type: 'button', role: 'tab', class: 'tab press', 'aria-selected': !showPicker && id === exId ? 'true' : 'false',
            onclick: () => selectExercise(w, id)
          }, [exerciseName(state.data.exercises, id), n ? el('span', { class: 'tab-n', text: String(n) }) : null]);
        }),
        el('button', {
          type: 'button', class: 'tab tab-add press', 'aria-pressed': showPicker ? 'true' : 'false',
          onclick: () => { view.picking = true; view.error = ''; view.prText = ''; draw(); }
        }, [icon(PLUS, 16, 2.4), 'Add exercise'])
      ]),
      el('main', { class: 'wk-main' }, [showPicker ? picker(w) : body(w, exId)]),
      showPicker ? null : mascot.node, // stands on the dock
      // The picker has no set inputs; keep a running or finished rest in view there.
      showPicker ? (rest.isActive() ? el('div', { class: 'dock dock-bare' }, [rest.row]) : null) : dock(w, exId)
    );
    rest.paint(); // fresh buttons, correct time
    const main = root.querySelector('.wk-main');
    if (main && view.lastEx === exId && !view.picking) main.scrollTop = keepTop;
    view.lastEx = exId;
    const tabs = root.querySelector('.tabs');
    if (tabs) tabs.scrollLeft = keepLeft;
    applyFocus();
    view.prFresh = false; view.errFresh = false;
    if (view.newSet) {
      root.querySelector('[data-set="' + CSS.escape(view.newSet) + '"]')?.scrollIntoView({ block: 'nearest' });
      view.newSet = null;
    }
  }

  const stopKeyboard = watchKeyboard((open) => {
    root.classList.toggle('kb', open);
    rest.setKeyboard(open);
  });

  root.addEventListener('focusin', rest.sync);
  activeDraw = draw;
  draw();
  return () => {
    stopKeyboard();
    view.disposed = true;
    root.removeEventListener('focusin', rest.sync);
    root.classList.remove('kb');
    rest.dispose();
    mascot.dispose();
    if (activeDraw === draw) activeDraw = null;
    closeSheet();
  };
}
