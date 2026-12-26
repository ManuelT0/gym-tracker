import { newId } from '../logic/ids.js';
import { validateExerciseName, activeExercises } from '../logic/exercises.js';
import { removeExerciseFromRoutines } from '../logic/routines.js';
import { el, icon, clear, append } from './dom.js';
import { confirmSheet, closeSheet, toast } from './dialogs.js';
import { commit } from './data.js';
import { activeWorkout } from '../logic/workouts.js';
import { routinesPanel, routineEditor } from './routines.js';

const PLUS = 'M12 5v14M5 12h14';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const CLOSE = 'M6 6l12 12M18 6L6 18';

let tab = 'ex'; // remembered while the page is open
let busy = false; // one save at a time, across screen visits
let activeDraw = null; // redraw of the library screen currently shown
let draftEditing = null; // unsaved routine draft kept when leaving (e.g. browser Back)

export function showRoutinesTab() { tab = 'rt'; }
// Drops any kept unsaved routine draft (after import or Delete all data).
export function discardRoutineDraft() { draftEditing = null; }

const setCount = (sets, id) => sets.reduce((n, s) => n + (s.exerciseId === id ? 1 : 0), 0);
const metaText = (n) => (n === 0 ? 'No sets yet' : n + (n === 1 ? ' set logged' : ' sets logged'));
const errorLine = (id, message) => el('p', { id, class: 'err shake', role: 'alert', text: message });

// Clears an error line and its link to the input as soon as the user types.
function clearOnType(input, errId, onClear) {
  input.addEventListener('input', () => {
    onClear(input.value);
    document.getElementById(errId)?.remove();
    input.removeAttribute('aria-describedby');
    input.removeAttribute('aria-invalid');
  });
}

// Returns a dispose function; call it when leaving the screen.
export function renderLibrary(root, state) {
  const view = {
    editId: null, addError: '', renameError: '', draft: '', renameDraft: '',
    newId: null, newRt: null, focus: null, disposed: false, rt: { editing: null }
  };

  // Runs a save-type action once at a time; any error becomes a toast and focus returns to failFocus.
  async function guarded(fn, failFocus) {
    if (busy || view.disposed) return;
    busy = true;
    root.querySelectorAll('button, input').forEach((n) => { n.disabled = true; });
    try {
      await fn();
    } catch (err) {
      console.error(err);
      toast({ type: 'error', title: 'Could not save', body: 'Your change was not saved. Please try again.' });
      view.focus = failFocus || null;
    } finally {
      busy = false;
      // If the user left and came back meanwhile, refresh the screen that is showing now.
      (view.disposed ? activeDraw : draw)?.();
    }
  }

  const add = () => guarded(async () => {
    const res = validateExerciseName(view.draft, state.data.exercises);
    if (!res.ok) { view.addError = res.error; view.focus = ['#new-ex']; return; }
    const ex = { id: newId('ex'), name: res.value, deleted: false, createdAt: Date.now() };
    await commit(state, [{ type: 'put', store: 'exercises', record: ex }]);
    view.addError = ''; view.draft = ''; view.newId = ex.id; view.focus = ['#new-ex'];
  }, ['#new-ex']);

  const rename = (ex) => guarded(async () => {
    const res = validateExerciseName(view.renameDraft, state.data.exercises, ex.id);
    if (!res.ok) { view.renameError = res.error; view.focus = ['.field-sm']; return; }
    await commit(state, [{ type: 'put', store: 'exercises', record: { ...ex, name: res.value } }]);
    view.editId = null; view.renameError = ''; view.focus = ['[data-pencil="' + CSS.escape(ex.id) + '"]'];
  }, ['.field-sm']);

  const askDelete = (ex) => guarded(async () => {
    const trash = '[data-trash="' + CSS.escape(ex.id) + '"]';
    const yes = await confirmSheet({
      title: 'Delete ' + ex.name + '?',
      message: 'It disappears from your library and routines. Sets you already logged stay in your history.' +
        (activeWorkout(state.data.workouts)?.exerciseIds.includes(ex.id) ? ' It stays in the workout in progress.' : ''),
      confirmLabel: 'Delete'
    });
    if (!yes) { view.focus = [trash]; return; }
    // One transaction: the exercise plus every routine that contained it.
    const updated = removeExerciseFromRoutines(state.data.routines, ex.id);
    const ops = [{ type: 'put', store: 'exercises', record: { ...ex, deleted: true } }];
    state.data.routines.forEach((r, i) => {
      if (r.exerciseIds.includes(ex.id)) ops.push({ type: 'put', store: 'routines', record: updated[i] });
    });
    await commit(state, ops);
    if (view.editId === ex.id) view.editId = null;
    view.focus = ['#new-ex'];
  }, ['[data-trash="' + CSS.escape(ex.id) + '"]']);

  function itemRow(ex) {
    const cls = 'item' + (view.newId === ex.id ? ' row' : '');
    if (view.editId === ex.id) {
      const errId = 'rename-err';
      const input = el('input', {
        class: 'field-sm', autocomplete: 'off', 'aria-label': 'Rename exercise',
        'aria-invalid': view.renameError ? 'true' : null, 'aria-describedby': view.renameError ? errId : null
      });
      input.value = view.renameDraft;
      clearOnType(input, errId, (v) => { view.renameDraft = v; view.renameError = ''; });
      const form = el('form', { class: 'rename-form', onsubmit: (e) => { e.preventDefault(); rename(ex); } }, [
        el('div', { class: 'rename-row' }, [
          input,
          el('button', { type: 'submit', class: 'save-btn press', text: 'Save' }),
          el('button', {
            type: 'button', class: 'icon-btn press', 'aria-label': 'Cancel rename',
            onclick: () => { view.editId = null; view.renameError = ''; view.focus = ['[data-pencil="' + CSS.escape(ex.id) + '"]']; draw(); }
          }, [icon(CLOSE, 19)])
        ]),
        view.renameError ? errorLine(errId, view.renameError) : null
      ]);
      return el('li', { class: cls, 'data-id': ex.id }, [form]);
    }
    return el('li', { class: cls, 'data-id': ex.id }, [
      el('span', { class: 'item-main' }, [
        el('span', { class: 'item-name', text: ex.name }),
        el('span', { class: 'item-meta', text: metaText(setCount(state.data.sets, ex.id)) })
      ]),
      el('button', {
        type: 'button', class: 'icon-btn press', 'aria-label': 'Rename ' + ex.name, 'data-pencil': ex.id,
        onclick: () => {
          view.editId = ex.id; view.renameDraft = ex.name; view.renameError = ''; view.addError = '';
          view.focus = ['.field-sm']; draw();
        }
      }, [icon(PENCIL, 19)]),
      el('button', {
        type: 'button', class: 'icon-btn press', 'aria-label': 'Delete ' + ex.name, 'data-trash': ex.id,
        onclick: () => askDelete(ex)
      }, [icon(TRASH, 19)])
    ]);
  }

  function exercisesPanel() {
    const errId = 'add-err';
    const input = el('input', {
      id: 'new-ex', class: 'field', placeholder: 'New exercise, e.g. Deadlift', autocomplete: 'off',
      'aria-invalid': view.addError ? 'true' : null, 'aria-describedby': view.addError ? errId : null
    });
    input.value = view.draft;
    clearOnType(input, errId, (v) => { view.draft = v; view.addError = ''; });
    const form = el('form', { class: 'add-form', onsubmit: (e) => { e.preventDefault(); add(); } }, [
      el('label', { for: 'new-ex', class: 'sr-only', text: 'New exercise name' }),
      input,
      el('button', { type: 'submit', class: 'add-btn press', 'aria-label': 'Add exercise' }, [icon(PLUS, 22, 2.6)])
    ]);
    const items = activeExercises(state.data.exercises);
    const list = items.length
      ? el('ul', { class: 'list' }, items.map(itemRow))
      : el('p', { class: 'empty', text: 'No exercises yet. Add your first one above.' });
    return el('div', { class: 'stack' }, [form, view.addError ? errorLine(errId, view.addError) : null, list]);
  }

  function applyFocus() {
    const list = view.focus; view.focus = null;
    for (const sel of list || []) {
      const n = root.querySelector(sel);
      if (n && !n.disabled) {
        n.focus();
        if (n.tagName === 'INPUT' && n.classList.contains('field-sm')) n.select();
        return;
      }
    }
  }

  function draw() {
    if (view.disposed) return;
    clear(root);
    if (view.rt.editing) {
      root.append(routineEditor(ctx));
    } else {
      const tabBtn = (id, label) => el('button', {
        type: 'button', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', text: label,
        onclick: () => { tab = id; view.editId = null; view.addError = ''; view.renameError = ''; draw(); }
      });
      append(root,
        el('h1', { text: 'Library' }),
        el('div', { class: 'seg', role: 'tablist', 'aria-label': 'Library sections' }, [tabBtn('ex', 'Exercises'), tabBtn('rt', 'Routines')]),
        tab === 'ex' ? exercisesPanel() : routinesPanel(ctx)
      );
    }
    applyFocus();
    view.newRt = null;
    if (view.newId) {
      root.querySelector('[data-id="' + CSS.escape(view.newId) + '"]')?.scrollIntoView({ block: 'nearest' });
      view.newId = null;
    }
  }

  if (draftEditing) { view.rt.editing = draftEditing; draftEditing = null; tab = 'rt'; }
  const ctx = { state, view, guarded, draw };
  activeDraw = draw;
  draw();
  const dispose = () => {
    const ed = view.rt.editing;
    // Keep an unsaved draft so a stray Back never loses it; an explicit Discard clears it.
    if (ed && !view.discarded && ed.name + '|' + ed.ids.join(',') !== ed.orig) draftEditing = ed;
    view.disposed = true;
    if (activeDraw === draw) activeDraw = null;
    closeSheet();
  };
  // Lets the app ask before leaving with an unsaved routine.
  dispose.confirmLeave = async () => {
    if (!(view.rt.editing && view.rt.confirmLeave)) return true;
    const ok = await view.rt.confirmLeave();
    if (ok) view.discarded = true;
    return ok;
  };
  return dispose;
}
