import { newId } from '../logic/ids.js';
import { activeExercises } from '../logic/exercises.js';
import { validateRoutineName, moveItem } from '../logic/routines.js';
import { el, icon } from './dom.js';
import { confirmSheet } from './dialogs.js';
import { commit } from './data.js';
import { startWorkout, liveExercises } from './actions.js';

const PLUS = 'M12 5v14M5 12h14';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const UP = 'M6 15l6-6 6 6';
const DOWN = 'M6 9l6 6 6-6';
const BACK = 'M15 6l-6 6 6 6';
const CLOSE = 'M6 6l12 12M18 6L6 18';

const byCreated = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
const q = (attr, id) => '[' + attr + '="' + CSS.escape(id) + '"]';

// ctx = { state, view, guarded(fn, failFocus), draw }
export function routinesPanel(ctx) {
  const { state, view } = ctx;
  const routines = [...state.data.routines].sort(byCreated);

  const open = (r) => {
    view.rt.editing = {
      id: r ? r.id : null, createdAt: r ? r.createdAt : null, name: r ? r.name : '',
      ids: r ? liveExercises(state, r.exerciseIds).map((e) => e.id) : [], error: '', picking: false
    };
    view.rt.editing.orig = view.rt.editing.name + '|' + view.rt.editing.ids.join(',');
    view.focus = ['#rt-name'];
    ctx.draw();
  };

  const card = (r) => {
    const names = liveExercises(state, r.exerciseIds).map((e) => e.name);
    return el('div', { class: 'rt-card' + (view.newRt === r.id ? ' row' : ''), onclick: () => open(r) }, [
      el('div', { class: 'rt-head' }, [
        el('span', { class: 'rt-name', text: r.name }),
        el('button', {
          type: 'button', class: 'icon-btn press', 'aria-label': 'Edit ' + r.name, 'data-edit': r.id,
          onclick: (e) => { e.stopPropagation(); open(r); }
        }, [icon(PENCIL, 19)]),
        el('button', {
          type: 'button', class: 'pill press', 'aria-label': 'Start ' + r.name, text: 'Start', 'data-start': r.id,
          onclick: (e) => { e.stopPropagation(); ctx.guarded(() => startWorkout(state, r), [q('data-start', r.id)]); }
        })
      ]),
      names.length
        ? el('ol', { class: 'rt-list' }, names.map((n) => el('li', { text: n })))
        : el('p', { class: 'rt-none', text: 'No exercises yet. Tap to edit.' })
    ]);
  };

  return el('div', { class: 'stack' }, [
    ...routines.map(card),
    routines.length ? null : el('p', { class: 'empty', text: 'No routines yet. Create your first one below.' }),
    el('button', { type: 'button', id: 'rt-new', class: 'dashed-btn press', onclick: () => open(null) }, [
      icon(PLUS, 18), 'New routine'
    ])
  ]);
}

export function routineEditor(ctx) {
  const { state, view } = ctx;
  const ed = view.rt.editing;
  const isNew = !ed.id;
  const nameOf = new Map(state.data.exercises.map((e) => [e.id, e.name]));

  // Leaves the editor. Inside a guarded action the redraw comes from guarded itself.
  const close = (focus, redraw) => { view.rt.editing = null; view.rt.confirmLeave = null; view.focus = focus; if (redraw) ctx.draw(); };
  const dirty = () => ed.name + '|' + ed.ids.join(',') !== ed.orig;
  const back = async () => {
    if (dirty()) {
      const yes = await confirmSheet({ title: 'Discard changes?', message: 'Your changes to this routine have not been saved.', confirmLabel: 'Discard' });
      if (!yes) return;
    }
    view.discarded = true;
    close([ed.id ? q('data-edit', ed.id) : '#rt-new', '#rt-new'], true);
  };
  view.rt.confirmLeave = async () => !dirty() || confirmSheet({ title: 'Discard changes?', message: 'Your changes to this routine have not been saved.', confirmLabel: 'Discard' });

  const save = () => ctx.guarded(async () => {
    const res = validateRoutineName(ed.name);
    if (!res.ok) { ed.error = res.error; view.focus = ['#rt-name']; return; }
    const record = { id: ed.id || newId('rt'), name: res.value, exerciseIds: liveExercises(state, ed.ids).map((e) => e.id), createdAt: ed.createdAt ?? Date.now() };
    await commit(state, [{ type: 'put', store: 'routines', record }]);
    view.newRt = record.id;
    close([q('data-edit', record.id), '#rt-new']);
  }, ['#rt-name']);

  const del = () => ctx.guarded(async () => {
    const yes = await confirmSheet({
      title: 'Delete ' + (state.data.routines.find((x) => x.id === ed.id)?.name ?? 'routine') + '?',
      message: 'The routine is removed. Workouts you already did stay in your history.',
      confirmLabel: 'Delete'
    });
    if (!yes) { view.focus = ['#rt-del']; return; }
    await commit(state, [{ type: 'remove', store: 'routines', id: ed.id }]);
    close(['#rt-new']);
  }, ['#rt-del']);

  const move = (from, to) => {
    ed.ids = moveItem(ed.ids, from, to);
    view.focus = [to < from ? q('data-up', String(to)) : q('data-down', String(to)), q('data-up', String(to)), q('data-down', String(to))];
    ctx.draw();
  };

  const nameInput = el('input', {
    id: 'rt-name', class: 'field field-text', autocomplete: 'off', placeholder: 'Routine name, e.g. Push day',
    'aria-label': 'Routine name', 'aria-invalid': ed.error ? 'true' : null, 'aria-describedby': ed.error ? 'rt-err' : null
  });
  nameInput.value = ed.name;
  nameInput.addEventListener('input', () => {
    ed.name = nameInput.value; ed.error = '';
    document.getElementById('rt-err')?.remove();
    nameInput.removeAttribute('aria-describedby'); nameInput.removeAttribute('aria-invalid');
  });

  const row = (id, i) => el('li', { class: 'item ed-item' }, [
    el('span', { class: 'item-main' }, [el('span', { class: 'item-name', text: nameOf.get(id) || '' })]),
    el('button', {
      type: 'button', class: 'icon-btn press', 'aria-label': 'Move ' + nameOf.get(id) + ' up', 'data-up': String(i),
      disabled: i === 0, onclick: () => move(i, i - 1)
    }, [icon(UP, 19)]),
    el('button', {
      type: 'button', class: 'icon-btn press', 'aria-label': 'Move ' + nameOf.get(id) + ' down', 'data-down': String(i),
      disabled: i === ed.ids.length - 1, onclick: () => move(i, i + 1)
    }, [icon(DOWN, 19)]),
    el('button', {
      type: 'button', class: 'icon-btn press', 'aria-label': 'Remove ' + nameOf.get(id) + ' from routine',
      onclick: () => {
        ed.ids = ed.ids.filter((x) => x !== id);
        view.focus = ['#rt-add']; ctx.draw();
      }
    }, [icon(CLOSE, 19)])
  ]);

  const available = activeExercises(state.data.exercises).filter((e) => !ed.ids.includes(e.id));
  const picker = ed.picking
    ? (available.length
        ? el('div', { class: 'list picker' }, available.map((e) => el('button', {
            type: 'button', class: 'pick', 'data-pick': e.id, 'aria-label': 'Add ' + e.name,
            onclick: () => { ed.ids = [...ed.ids, e.id]; view.focus = ['[data-pick]', '#rt-add']; ctx.draw(); }
          }, [icon(PLUS, 18), e.name])))
        : el('p', { class: 'empty', text: state.data.exercises.some((e) => !e.deleted)
            ? 'All your exercises are already in this routine.'
            : 'No exercises yet. Add some in the Exercises tab.' }))
    : null;

  return el('div', { class: 'stack' }, [
    el('div', { class: 'ed-head' }, [
      el('button', { type: 'button', class: 'back press', 'aria-label': 'Back to routines', onclick: back }, [icon(BACK, 22, 2.2)]),
      el('h1', { text: isNew ? 'New routine' : 'Edit routine' })
    ]),
    el('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); save(); } }, [
      el('label', { for: 'rt-name', class: 'sr-only', text: 'Routine name' }),
      nameInput,
      ed.error ? el('p', { id: 'rt-err', class: 'err shake', role: 'alert', text: ed.error }) : null
    ]),
    el('p', { class: 'sec-label', text: 'Exercises in order' }),
    ed.ids.length
      ? el('ul', { class: 'list' }, ed.ids.map(row))
      : el('p', { class: 'empty', text: 'No exercises yet. Add some below.' }),
    el('button', {
      type: 'button', id: 'rt-add', class: 'dashed-btn press', 'aria-expanded': ed.picking ? 'true' : 'false',
      onclick: () => { ed.picking = !ed.picking; view.focus = ed.picking ? ['[data-pick]', '#rt-add'] : ['#rt-add']; ctx.draw(); }
    }, [icon(PLUS, 18), ed.picking ? 'Hide exercise list' : 'Add exercise']),
    picker,
    el('button', { type: 'button', class: 'btn btn-accent press', text: 'Save routine', onclick: save }),
    isNew ? null : el('button', { type: 'button', id: 'rt-del', class: 'btn btn-neutral press', text: 'Delete routine', onclick: del })
  ]);
}
