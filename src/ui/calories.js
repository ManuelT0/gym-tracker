// The calorie card on the Food screen: day totals, goals, the meal form and the list.
import { newId } from '../logic/ids.js';
import { localDate } from '../logic/days.js';
import { validateMealName, parseKcal, parseProtein, mealsFor, dayTotals } from '../logic/meals.js';
import { getSettings, parseKcalGoal, parseProteinGoal } from '../logic/settings.js';
import { el, icon, append } from './dom.js';
import { confirmSheet, toast } from './dialogs.js';
import { commit } from './data.js';

const PLUS = 'M12 5v14M5 12h14';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const WARN = 'M12 8v5M12 16.5v.5M12 3l10 18H2z';

const MEAL_FIELDS = [
  { key: 'name', label: 'Meal name', mode: 'text', hint: 'next', check: validateMealName },
  { key: 'kcal', label: 'Calories · kcal', mode: 'numeric', hint: 'next', check: parseKcal },
  { key: 'protein', label: 'Protein · g (optional)', mode: 'decimal', hint: 'done', check: parseProtein }
];
const GOAL_FIELDS = [
  { key: 'kcalGoal', label: 'Calorie goal · kcal', mode: 'numeric', hint: 'next', check: parseKcalGoal },
  { key: 'proteinGoal', label: 'Protein goal · g', mode: 'decimal', hint: 'done', check: parseProteinGoal }
];

// ctx: { state, view, enqueue, refresh, draw, dayName, isToday }
// kept: the typed forms from the last visit, as returned by keep().
export function createCalories(ctx, kept = {}) {
  const { state, view } = ctx;
  // A form that was saved after the screen was left is finished, not a draft.
  let meal = kept.meal && !kept.meal.done ? kept.meal : null; // open meal form, or null
  let goals = kept.goals && !kept.goals.done ? kept.goals : null; // open goals form, or null
  let nodes = {};

  const settings = () => getSettings(state.data.settings);
  const typed = (form, fields) => fields.map((f) => form.values[f.key]).join('\n');
  const changed = (form, fields) => !!form && typed(form, fields) !== form.orig;
  const mealDirty = () => changed(meal, MEAL_FIELDS);

  function newForm(fields, values, extra) {
    const form = { values, errors: {}, saving: false, ...extra };
    form.orig = typed(form, fields);
    return form;
  }

  // Asks before typed text is thrown away.
  const askDiscard = (what) => confirmSheet({ title: 'Discard changes?', message: what + ' not been saved.', confirmLabel: 'Discard' });

  // ---- a form with one labelled input and its own message per field ----
  function buildForm(form, fields, prefix, onSubmit, children) {
    form.nodes = {};
    const blocks = fields.map((f) => {
      const id = prefix + '-' + f.key;
      const input = el('input', {
        id, class: 'field-sm', 'data-k': id, inputmode: f.mode, autocomplete: 'off', enterkeyhint: f.hint
      });
      input.value = form.values[f.key];
      const error = el('p', { id: id + '-err', class: 'dock-err goal-err', role: 'alert', hidden: true });
      input.addEventListener('input', () => {
        form.values[f.key] = input.value;
        form.errors[f.key] = '';
        showError(form, f.key);
      });
      form.nodes[f.key] = { input, error };
      showError(form, f.key);
      // The message sits above its field, so the keyboard cannot cover it.
      // iOS only relabels the key for enterkeyhint "next": move on by hand. The last field submits.
      input.addEventListener('keydown', (e) => {
        const next = fields[fields.indexOf(f) + 1];
        if (e.key !== 'Enter' || e.isComposing || !next) return;
        e.preventDefault();
        form.nodes[next.key].input.focus();
      });
      return el('div', { class: 'meal-field' }, [el('label', { for: id, class: 'dock-label', text: f.label }), error, input]);
    });
    return el('form', { class: 'meal-form ' + prefix + '-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); onSubmit(); } },
      [...blocks, ...children]);
  }

  function showError(form, key, shake) {
    const { input, error } = form.nodes[key];
    const message = form.errors[key];
    error.hidden = !message;
    if (!message) {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      return;
    }
    error.replaceChildren(icon(WARN, 18, 2.2), message);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', error.id);
    if (shake) {
      error.classList.remove('dock-shake');
      void error.offsetWidth; // restarts the animation on a repeated mistake
      error.classList.add('dock-shake');
    }
  }

  // Returns the cleaned values, or null after showing what is wrong.
  function validate(form, fields) {
    const values = {};
    let first = null;
    for (const f of fields) {
      const res = f.check(form.values[f.key]);
      form.errors[f.key] = res.ok ? '' : res.error;
      if (res.ok) values[f.key] = res.value;
      else first = first || f.key;
      showError(form, f.key, true);
    }
    if (!first) return values;
    const { input } = form.nodes[first];
    input.focus();
    input.parentNode.scrollIntoView({ block: 'nearest' });
    return null;
  }

  const formActions = (saveClass, onCancel) => el('div', { class: 'sheet-actions' }, [
    el('button', { type: 'button', class: 'btn btn-neutral press meal-cancel', text: 'Cancel', onclick: onCancel }),
    el('button', { type: 'submit', class: 'btn btn-accent press ' + saveClass, text: 'Save' })
  ]);

  // ---- meals ----
  async function openMeal(record) {
    ctx.refresh();
    if (mealDirty() && !(await askDiscard('Your meal has'))) return;
    const values = record
      ? { name: record.name, kcal: String(record.kcal), protein: String(record.protein) }
      : { name: '', kcal: '', protein: '' };
    meal = newForm(MEAL_FIELDS, values, {
      editId: record ? record.id : null,
      title: record ? 'Edit meal' : 'Add meal',
      newId: newId('ml'), // one id per form, so a double tap can only write one meal
      day: view.date,
      followsToday: ctx.isToday()
    });
    ctx.draw('meal-name');
    meal.nodes.name.input.closest('form').scrollIntoView({ block: 'nearest' });
  }

  function closeMeal(focus) {
    meal = null;
    ctx.draw(focus);
  }

  function saveMeal() {
    const form = meal;
    if (!form || form.saving) return;
    const now = Date.now();
    ctx.refresh(now); // past midnight, a form opened on today moves on with it
    const values = validate(form, MEAL_FIELDS);
    if (!values) return;
    form.saving = true;
    const date = form.followsToday ? localDate(now) : form.day;
    ctx.enqueue(async () => {
      try {
        if (form.editId) {
          const current = state.data.meals.find((m) => m.id === form.editId);
          if (!current) {
            form.done = true;
            form.close();
            toast({ type: 'info', title: 'That meal was deleted' });
            return;
          }
          await commit(state, [{ type: 'put', store: 'meals', record: { ...current, ...values } }]);
        } else {
          await commit(state, [{ type: 'put', store: 'meals', record: { id: form.newId, date, ...values, loggedAt: now } }]);
        }
      } finally {
        form.saving = false;
      }
      view.announce = totalsText;
      form.done = true;
      form.close();
    });
  }

  async function deleteMeal(record) {
    const yes = await confirmSheet({
      title: 'Delete ' + record.name + '?',
      message: record.kcal + ' kcal and ' + record.protein + ' g protein will be removed from that day.',
      confirmLabel: 'Delete'
    });
    if (!yes) return;
    ctx.enqueue(async () => {
      if (!state.data.meals.some((m) => m.id === record.id)) return;
      await commit(state, [{ type: 'remove', store: 'meals', id: record.id }]);
      view.announce = totalsText;
      if (meal && meal.editId === record.id) closeMeal('meal-add');
      else nodes.add?.focus();
    });
  }

  function mealForm() {
    return buildForm(meal, MEAL_FIELDS, 'meal', saveMeal, [
      formActions('meal-save', () => closeMeal(meal.editId ? 'edit-' + meal.editId : 'meal-add'))
    ]);
  }

  function row(record) {
    return el('li', { class: 'item meal' }, [
      el('div', { class: 'item-main', onclick: () => openMeal(record) }, [
        el('span', { class: 'item-name', text: record.name }),
        el('span', { class: 'item-meta', text: record.kcal + ' kcal · ' + record.protein + ' g protein' })
      ]),
      el('button', {
        type: 'button', class: 'icon-btn press meal-edit', 'data-k': 'edit-' + record.id,
        'aria-label': 'Edit ' + record.name, onclick: () => openMeal(record)
      }, [icon(PENCIL, 19)]),
      el('button', {
        type: 'button', class: 'icon-btn press meal-delete', 'data-k': 'del-' + record.id,
        'aria-label': 'Delete ' + record.name, onclick: () => deleteMeal(record)
      }, [icon(TRASH, 19)])
    ]);
  }

  // ---- goals ----
  async function openGoals() {
    const s = settings();
    goals = newForm(GOAL_FIELDS, {
      kcalGoal: s.kcalGoal === null ? '' : String(s.kcalGoal),
      proteinGoal: s.proteinGoal === null ? '' : String(s.proteinGoal)
    });
    ctx.draw('goals-kcalGoal');
    goals.nodes.kcalGoal.input.closest('form').scrollIntoView({ block: 'nearest' });
  }

  function closeGoals() {
    goals = null;
    ctx.draw('cal-goal-edit');
  }

  function saveGoals() {
    const form = goals;
    if (!form || form.saving) return;
    ctx.refresh();
    const values = validate(form, GOAL_FIELDS);
    if (!values) return;
    form.saving = true;
    ctx.enqueue(async () => {
      try {
        // Only these two fields; the rest of the settings record stays as it is.
        await commit(state, [{ type: 'put', store: 'settings', record: { ...settings(), ...values } }]);
      } finally {
        form.saving = false;
      }
      form.done = true;
      form.close();
    });
  }

  function goalsForm() {
    return buildForm(goals, GOAL_FIELDS, 'goals', saveGoals, [
      el('p', { class: 'meal-hint', text: 'Leave a field empty for no goal.' }),
      formActions('goals-save', closeGoals)
    ]);
  }

  // ---- card ----
  const bar = (label) => {
    const fill = el('span', { class: 'bar-fill' });
    return { fill, box: el('div', { class: 'bar', role: 'progressbar', 'aria-label': label + ', ' + ctx.dayName(), 'aria-valuemin': '0' }, [fill]) };
  };

  function card() {
    // The screen showing a form is the one that closes it once it is saved.
    const openedMeal = meal;
    const openedGoals = goals;
    if (meal) meal.close = () => { if (meal === openedMeal) closeMeal(openedMeal.editId ? 'edit-' + openedMeal.editId : 'meal-add'); };
    if (goals) goals.close = () => { if (goals === openedGoals) closeGoals(); };
    nodes = {
      kcal: el('span', { class: 'water-num' }),
      kcalOf: el('span', { class: 'water-of' }),
      protein: el('span'),
      proteinOf: el('span', { class: 'protein-of' }),
      kcalBar: bar('Calories'),
      proteinBar: bar('Protein'),
      list: el('div', { class: 'meal-list' }),
      add: meal ? null : el('button', {
        type: 'button', class: 'btn btn-accent press meal-add', 'data-k': 'meal-add', onclick: () => openMeal(null)
      }, [icon(PLUS, 20, 2.6), 'Add meal']),
      signature: null
    };
    const node = el('section', { class: 'food-card calories', 'aria-label': 'Calories' });
    append(node,
      el('h3', { text: 'Calories' }),
      // Each total sits close to its own bar.
      el('div', { class: 'pair' }, [
        el('div', { class: 'water-line' }, [
          el('p', { class: 'water-total' }, [nodes.kcal, ' ', nodes.kcalOf]),
          goals ? null : el('button', {
            type: 'button', class: 'icon-btn press cal-goal-edit', 'data-k': 'cal-goal-edit',
            'aria-label': 'Change daily calorie and protein goals', onclick: openGoals
          }, [icon(PENCIL, 19)])
        ]),
        nodes.kcalBar.box
      ]),
      el('div', { class: 'pair' }, [
        el('p', { class: 'protein-total' }, [nodes.protein, ' ', nodes.proteinOf]),
        nodes.proteinBar.box
      ]),
      goals ? goalsForm() : null,
      meal ? el('h4', { class: 'meal-title', text: meal.title + (meal.editId ? '' : ' · ' + ctx.dayName()) }) : null,
      meal ? mealForm() : nodes.add,
      nodes.list);
    return node;
  }

  function setBar({ box, fill }, total, goal, unit) {
    box.hidden = goal === null; // no goal: only the total
    if (goal === null) return;
    fill.style.transform = 'scaleX(' + Math.min(1, total / goal) + ')';
    box.setAttribute('aria-valuemax', String(goal));
    box.setAttribute('aria-valuenow', String(Math.min(total, goal)));
    box.setAttribute('aria-valuetext', total + ' of ' + goal + ' ' + unit);
  }

  function totalsText() {
    const t = dayTotals(state.data.meals, view.date);
    return ctx.dayName() + ': ' + t.kcal + ' kcal, ' + t.protein + ' g protein';
  }

  // Refreshes totals and the list; open forms are left alone.
  function update() {
    const totals = dayTotals(state.data.meals, view.date);
    const { kcalGoal, proteinGoal } = settings();
    nodes.kcal.textContent = String(totals.kcal);
    nodes.kcalOf.textContent = kcalGoal === null ? 'kcal' : '/ ' + kcalGoal + ' kcal';
    nodes.protein.textContent = 'Protein ' + totals.protein;
    nodes.proteinOf.textContent = proteinGoal === null ? 'g' : '/ ' + proteinGoal + ' g';
    nodes.proteinOf.classList.toggle('muted', proteinGoal !== null); // the unit alone is part of the total
    setBar(nodes.kcalBar, totals.kcal, kcalGoal, 'kcal');
    setBar(nodes.proteinBar, totals.protein, proteinGoal, 'grams');

    const meals = mealsFor(state.data.meals, view.date);
    const signature = JSON.stringify(meals);
    if (signature === nodes.signature) return;
    nodes.signature = signature;
    const key = nodes.list.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    nodes.list.replaceChildren(meals.length
      ? el('ul', { class: 'list' }, meals.map(row))
      : el('p', { class: 'empty', text: ctx.isToday() ? 'No meals logged today yet.' : 'No meals logged on this day.' }));
    if (key) nodes.list.querySelector('[data-k="' + CSS.escape(key) + '"]')?.focus();
  }

  return {
    card,
    update,
    mealDirty,
    dirty: () => mealDirty() || changed(goals, GOAL_FIELDS),
    // What to bring back on the next visit: only forms with typed text.
    keep: () => ({ meal: mealDirty() ? meal : null, goals: changed(goals, GOAL_FIELDS) ? goals : null }),
    draftMeal: () => meal,
    dropAll() { meal = null; goals = null; },
    // A change of day closes the meal form (after the caller has asked, if it was typed in).
    dropMeal() { meal = null; },
    askDiscard: () => askDiscard('Your meal has')
  };
}
