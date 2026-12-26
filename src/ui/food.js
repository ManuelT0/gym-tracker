// The Food screen: a day bar shared by the water card and the calorie card (calories.js).
import { newId } from '../logic/ids.js';
import { localDate, addDays } from '../logic/days.js';
import { waterTotal, lastWater } from '../logic/water.js';
import { getSettings, parseWaterGoal } from '../logic/settings.js';
import { el, icon, clear, append, watchKeyboard } from './dom.js';
import { createCalories } from './calories.js';
import { toast, confirmSheet } from './dialogs.js';
import { commit } from './data.js';

const BACK = 'M15 6l-6 6 6 6';
const NEXT = 'M9 6l6 6-6 6';
const UNDO = 'M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const CLOSE = 'M6 6l12 12M18 6L6 18';
const WARN = 'M12 8v5M12 16.5v.5M12 3l10 18H2z';

// Writes run one after another, also across screen visits, so that quick taps
// each see the result of the one before (two Undos never pick the same entry).
let queue = Promise.resolve();
let pending = null; // success (true/false) of the newest write still in the queue
let activeUpdate = null; // the Food screen showing now
let activeDrop = null; // closes the forms of the Food screen showing now
// Typed forms kept when the screen is left, also by the browser's Back, until the next visit.
let drafts = null;

// For import and "Delete all data": what was typed belongs to the old data.
export function discardFoodDrafts() {
  drafts = null;
  activeDrop?.();
}

// op(before): `before` is the success of the write that was still queued ahead, or null.
function enqueue(op) {
  const before = pending;
  const done = queue.then(() => op(before)).then(
    () => true,
    (err) => {
      console.error(err);
      toast({ type: 'error', title: 'Could not save', body: 'Your change was not saved. Please try again.' });
      return false;
    }
  );
  pending = done;
  queue = done.then((ok) => {
    if (pending === done) pending = null;
    // A redraw error must never break the queue and drop the next tap.
    try { activeUpdate?.(ok); } catch (err) { console.error(err); }
  });
}

const shortDate = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', opts).replace(',', '');
};

export function renderFood(root, state) {
  const start = localDate(Date.now());
  // `today` is the day the screen last saw; `date` is the day shown.
  const view = { today: start, date: start, editing: false, draft: '', error: '', disposed: false, announce: null, orig: '' };
  const kept = drafts;
  drafts = null;
  if (kept?.water) Object.assign(view, { editing: true, draft: kept.water.draft, orig: kept.water.orig });
  let nodes = {}; // parts of the water card that change without a rebuild

  // Outside the screen, so rebuilding it keeps the polite announcements working.
  const live = el('span', { class: 'sr-only', role: 'status' });
  document.getElementById('app').append(live);

  const settings = () => getSettings(state.data.settings);
  const isToday = () => view.date === view.today;
  const dayName = () => (isToday() ? 'Today' : view.date === addDays(view.today, -1) ? 'Yesterday' : shortDate(view.date));

  // Notices that midnight has passed. A screen showing today moves to the new one.
  function refresh(now = Date.now()) {
    const today = localDate(now);
    if (today === view.today) return;
    if (view.date === view.today || view.date > today) view.date = today;
    const moved = view.date === today;
    view.today = today;
    draw();
    live.textContent = moved ? dayName() : '';
  }

  const waterText = () => waterTotal(state.data.water, view.date) + ' of ' + settings().waterGoalMl + ' ml';
  const calories = createCalories({
    state, view, enqueue, dayName, isToday,
    refresh: (now) => refresh(now),
    draw: (focus) => draw(focus)
  }, kept?.calories);
  // A kept meal brings its day back; one opened on today belongs to the current day.
  const draftMeal = calories.draftMeal();
  if (draftMeal && !draftMeal.followsToday && draftMeal.day < view.today) view.date = draftMeal.day;
  const waterDirty = () => view.editing && view.draft !== view.orig;

  // ---- saving ----
  function addWater(ml) {
    const now = Date.now();
    refresh(now);
    const record = { id: newId('wa'), date: localDate(now), ml, loggedAt: now };
    enqueue(async () => {
      await commit(state, [{ type: 'put', store: 'water', record }]);
      view.announce = waterText;
    });
  }

  function undo() {
    const now = Date.now();
    refresh(now);
    const date = localDate(now);
    enqueue(async (before) => {
      // That write failed: the Undo was meant for it, not for an older entry.
      if (before && !(await before)) return;
      const last = lastWater(state.data.water, date);
      if (last) await commit(state, [{ type: 'remove', store: 'water', id: last.id }]);
      view.announce = waterText;
    });
  }

  let saving = false;
  function saveGoal() {
    if (saving) return;
    refresh();
    const res = parseWaterGoal(view.draft);
    if (!res.ok) { showError(res.error, true); nodes.input.focus(); showForm(); return; }
    saving = true;
    enqueue(async () => {
      try {
        await commit(state, [{ type: 'put', store: 'settings', record: { ...settings(), waterGoalMl: res.value } }]);
      } finally {
        saving = false;
      }
      view.editing = false;
      view.error = '';
      if (drafts?.water) drafts.water = null; // saved after the screen was left
      if (!view.disposed) draw('goal-edit');
    });
  }

  function showError(message, shake) {
    view.error = message;
    nodes.error.replaceChildren(icon(WARN, 18, 2.2), message);
    nodes.error.hidden = false;
    if (shake) {
      nodes.error.classList.remove('dock-shake');
      void nodes.error.offsetWidth; // restarts the animation on a repeated mistake
      nodes.error.classList.add('dock-shake');
    }
    nodes.input.setAttribute('aria-invalid', 'true');
    nodes.input.setAttribute('aria-describedby', 'goal-err');
  }

  // Label, error and field together, also on a small screen.
  const showForm = () => nodes.input.closest('form').scrollIntoView({ block: 'nearest' });

  // ---- pieces ----
  function dayBar() {
    const go = async (date, focus) => {
      refresh();
      if (calories.mealDirty() && !(await calories.askDiscard())) return;
      if (view.disposed) return;
      calories.dropMeal();
      view.date = date > view.today ? view.today : date;
      draw(focus);
      live.textContent = dayName();
    };
    return el('div', { class: 'day' }, [
      el('div', { class: 'day-bar' }, [
        el('button', {
          type: 'button', class: 'day-btn day-prev press', 'data-k': 'prev', 'aria-label': 'Previous day',
          onclick: () => go(addDays(view.date, -1), 'prev')
        }, [icon(BACK, 22, 2.2)]),
        el('h2', { class: 'day-name', text: dayName() }),
        el('button', {
          type: 'button', class: 'day-btn day-next press', 'data-k': 'next', 'aria-label': 'Next day',
          disabled: isToday(), onclick: () => go(addDays(view.date, 1), 'next')
        }, [icon(NEXT, 22, 2.2)])
      ]),
      isToday() ? null : el('button', {
        type: 'button', class: 'dashed-btn day-today press', text: 'Back to today', onclick: () => go(view.today, 'prev')
      })
    ]);
  }

  function goalButton() {
    return el('button', {
      type: 'button', class: 'icon-btn goal-edit press', 'data-k': 'goal-edit', 'aria-label': 'Change daily water goal',
      onclick: () => { view.editing = true; view.orig = view.draft = String(settings().waterGoalMl); view.error = ''; draw('goal-input'); showForm(); }
    }, [icon(PENCIL, 19)]);
  }

  function goalForm() {
    const input = el('input', {
      id: 'water-goal', class: 'field-sm goal-input', 'data-k': 'goal-input',
      inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done'
    });
    input.value = view.draft;
    const error = el('p', { id: 'goal-err', class: 'dock-err goal-err', role: 'alert', hidden: true });
    input.addEventListener('input', () => {
      view.draft = input.value;
      view.error = '';
      error.hidden = true;
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
    nodes.input = input;
    nodes.error = error;
    return el('form', { class: 'goal-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); saveGoal(); } }, [
      el('label', { for: 'water-goal', class: 'dock-label', text: 'Daily water goal · ml' }),
      error, // above the field, so the keyboard cannot cover it
      el('div', { class: 'goal-line' }, [
        input,
        el('button', { type: 'submit', class: 'save-btn goal-save press', text: 'Save' }),
        el('button', {
          type: 'button', class: 'icon-btn goal-cancel press', 'aria-label': 'Cancel',
          onclick: () => { view.editing = false; view.error = ''; draw('goal-edit'); }
        }, [icon(CLOSE, 19)])
      ])
    ]);
  }

  function waterCard() {
    nodes = {
      total: el('span', { class: 'water-num' }),
      goal: el('span', { class: 'water-of' }),
      fill: el('span', { class: 'bar-fill' })
    };
    nodes.bar = el('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Water, ' + dayName(), 'aria-valuemin': '0' }, [nodes.fill]);
    let actions;
    if (isToday()) {
      const add = (ml) => el('button', {
        type: 'button', class: 'btn water-add press', 'data-k': 'add-' + ml, 'data-ml': String(ml), onclick: () => addWater(ml)
      }, ['+' + ml + ' ml']);
      nodes.undo = el('button', { type: 'button', class: 'btn btn-neutral water-undo press', 'data-k': 'undo', onclick: undo }, [icon(UNDO, 20), 'Undo']);
      actions = el('div', { class: 'water-actions' }, [add(250), add(500), nodes.undo]);
    } else {
      actions = el('p', { class: 'hint water-past', text: 'Water on past days is view only.' });
    }
    const form = view.editing ? goalForm() : null;
    const card = el('section', { class: 'food-card water', 'aria-label': 'Water' }, [
      el('h3', { text: 'Water' }),
      el('div', { class: 'pair' }, [
        el('div', { class: 'water-line' }, [
          el('p', { class: 'water-total' }, [nodes.total, ' ', nodes.goal]),
          view.editing ? null : goalButton()
        ]),
        form,
        nodes.bar
      ]),
      actions
    ]);
    if (view.editing && view.error) showError(view.error);
    return card;
  }

  // Refreshes the numbers in place, so a button is never replaced under a finger.
  function update() {
    calories.update();
    const total = waterTotal(state.data.water, view.date);
    const goal = settings().waterGoalMl;
    nodes.total.textContent = String(total);
    nodes.goal.textContent = '/ ' + goal + ' ml';
    nodes.fill.style.transform = 'scaleX(' + Math.min(1, total / goal) + ')';
    nodes.bar.setAttribute('aria-valuemax', String(goal));
    nodes.bar.setAttribute('aria-valuenow', String(Math.min(total, goal)));
    nodes.bar.setAttribute('aria-valuetext', total + ' of ' + goal + ' ml');
    if (nodes.undo && isToday()) {
      const none = !lastWater(state.data.water, view.date);
      const hadFocus = document.activeElement === nodes.undo;
      nodes.undo.disabled = none;
      if (none && hadFocus) root.querySelector('.water-add')?.focus();
    }
  }

  // Rebuilds the screen: on entry, a change of day, and opening or closing the goal field.
  function draw(focus) {
    if (view.disposed) return;
    const key = focus || (root.contains(document.activeElement) ? document.activeElement.dataset.k : null);
    const scroll = root.scrollTop;
    const enter = !view.drawn; // the entrance animation plays once, on arrival
    view.drawn = true;
    const title = el('h1', { text: 'Food' });
    const day = dayBar();
    const water = waterCard();
    const food = calories.card();
    if (enter) {
      title.classList.add('lift');
      day.classList.add('lift', 'd1');
      water.classList.add('lift', 'd2');
      food.classList.add('lift', 'd3');
    }
    clear(root);
    append(root, title, day, el('div', { class: 'food-cards' }, [water, food]));
    update();
    root.scrollTop = scroll;
    if (key) {
      const node = root.querySelector('[data-k="' + CSS.escape(key) + '"]');
      const target = node && !node.disabled ? node : root.querySelector('.day-prev');
      target?.focus();
      // A rebuilt field keeps the cursor after what was typed.
      if (target?.tagName === 'INPUT') target.setSelectionRange(target.value.length, target.value.length);
    }
  }

  const onWrite = (ok) => {
    if (view.disposed) return;
    update();
    if (ok && view.announce) live.textContent = view.announce();
    view.announce = null;
  };
  const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  activeUpdate = onWrite;
  const drop = () => { calories.dropAll(); view.editing = false; view.error = ''; };
  activeDrop = drop;
  draw();
  // Show a restored form where the user can see it, without opening the keyboard.
  if (kept?.calories.meal || kept?.calories.goals) root.querySelector('.meal-form')?.scrollIntoView({ block: 'nearest' });

  // With the keyboard open the tabs make room, so a form and its Save button can be reached.
  const app = document.getElementById('app');
  const stopKeyboard = watchKeyboard((open) => {
    app.classList.toggle('kb', open);
    if (open && root.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
  });

  const dispose = () => {
    const forms = calories.keep();
    const water = waterDirty() ? { draft: view.draft, orig: view.orig } : null;
    if (forms.meal || forms.goals || water) drafts = { calories: forms, water };
    if (activeDrop === drop) activeDrop = null;
    view.disposed = true;
    if (activeUpdate === onWrite) activeUpdate = null;
    document.removeEventListener('visibilitychange', onVisible);
    live.remove();
    stopKeyboard();
    app.classList.remove('kb');
  };
  // For leaving by the tab bar: what the user agrees to discard is not kept as a draft.
  dispose.confirmLeave = async () => {
    if (!calories.dirty() && !waterDirty()) return true;
    const yes = await confirmSheet({ title: 'Discard changes?', message: 'What you typed has not been saved.', confirmLabel: 'Discard' });
    if (yes) drop();
    return yes;
  };
  return dispose;
}
