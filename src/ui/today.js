import { activeWorkout } from '../logic/workouts.js';
import { el, icon, clear, append } from './dom.js';
import { toast } from './dialogs.js';
import { startWorkout, liveExercises } from './actions.js';
import { showRoutinesTab } from './library.js';
import { workoutSummaries } from '../logic/history.js';
import { exerciseName } from '../logic/exercises.js';
import { formatSet } from './history.js';

const BARBELL = 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11';
const ARROW = 'M5 12h14M13 6l6 6-6 6';
const PLUS = 'M12 5v14M5 12h14';

export function renderToday(root, state) {
  let disposed = false;
  let busy = false;

  async function start(routine) {
    if (busy || disposed) return;
    busy = true;
    try {
      await startWorkout(state, routine);
    } catch (err) {
      toast({ type: 'error', title: 'Could not start workout', body: 'Nothing was saved. Please try again.' });
    } finally {
      busy = false;
    }
  }

  const routines = [...state.data.routines].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const active = activeWorkout(state.data.workouts);
  const names = (r) => liveExercises(state, r.exerciseIds).map((e) => e.name);

  function hero() {
    if (active) {
      const n = active.exerciseIds.length;
      return el('a', { class: 'hero lift d1 press', href: '#workout' }, [
        el('div', { class: 'hero-top' }, [
          el('div', {}, [el('span', { class: 'eyebrow', text: 'In progress' }), el('span', { class: 'hero-title', text: active.name })]),
          icon(BARBELL, 28, 2.2)
        ]),
        el('p', { class: 'hero-text', text: n + (n === 1 ? ' exercise' : ' exercises') + ' in this workout' }),
        el('span', { class: 'hero-cta' }, ['Continue workout', icon(ARROW, 18, 2.4)])
      ]);
    }
    if (!routines.length) return null;
    const r = routines[0];
    const list = names(r);
    return el('button', { type: 'button', class: 'hero lift d1 press', onclick: () => start(r) }, [
      el('div', { class: 'hero-top' }, [
        el('div', {}, [el('span', { class: 'eyebrow', text: 'Up next' }), el('span', { class: 'hero-title', text: r.name })]),
        icon(BARBELL, 28, 2.2)
      ]),
      el('p', { class: 'hero-text', text: list.length ? list.join(' · ') : 'No exercises yet' }),
      el('span', { class: 'hero-cta' }, ['Start workout', icon(ARROW, 18, 2.4)])
    ]);
  }

  function section() {
    const others = active ? routines : routines.slice(1);
    return el('section', { class: 'sect lift d2' }, [
      routines.length ? el('div', { class: 'sect-head' }, [
        el('h2', { text: 'Your routines' }),
        el('a', { class: 'sect-link', href: '#library', text: 'Edit', onclick: showRoutinesTab })
      ]) : null,
      others.length ? el('div', { class: 'grid2' }, others.map((r) => {
        const n = names(r).length;
        return el('button', { type: 'button', class: 'mini press', 'aria-label': 'Start ' + r.name, onclick: () => start(r) }, [
          el('span', { class: 'mini-name', text: r.name }),
          el('span', { class: 'mini-meta', text: n + (n === 1 ? ' exercise' : ' exercises') })
        ]);
      })) : null,
      el('button', { type: 'button', class: 'dashed-btn press', onclick: () => start(null) }, [icon(PLUS, 18), 'Empty workout']),
      routines.length ? null : el('p', { class: 'hint', text: 'Save your usual exercises as a routine to start faster.' }),
      routines.length ? null : el('a', { class: 'dashed-btn press', href: '#library', onclick: showRoutinesTab }, [icon(PLUS, 18), 'Create a routine in Library'])
    ]);
  }

  function recent() {
    const list = workoutSummaries(state.data.workouts, state.data.sets).slice(0, 3);
    if (!list.length) return null;
    const line = (s) => {
      const mine = state.data.sets.filter((x) => x.workoutId === s.id);
      const count = new Map();
      for (const x of mine) count.set(x.exerciseId, (count.get(x.exerciseId) || 0) + 1);
      let top = null;
      for (const [id, c] of count) if (!top || c > top.c) top = { id, c };
      const base = s.setCount + (s.setCount === 1 ? ' set' : ' sets');
      if (!top) return base;
      const sets = mine.filter((x) => x.exerciseId === top.id);
      const best = sets.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
      return base + ' · ' + exerciseName(state.data.exercises, top.id) + ' ' + formatSet(best).replace(' kg', '').replace(/ /g, '');
    };
    return el('section', { class: 'sect lift d3' }, [
      el('h2', { text: 'Recent' }),
      el('div', { class: 'recent-card' }, list.map((s) => el('a', { class: 'recent-row', href: '#history/' + encodeURIComponent(s.id) }, [
        el('span', { class: 'chip-date', 'aria-hidden': 'true' }, [
          el('span', { class: 'chip-dow', text: new Date(s.startedAt).toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase() }),
          el('span', { class: 'chip-day', text: String(new Date(s.startedAt).getDate()) })
        ]),
        el('span', { class: 'recent-main' }, [
          el('span', { class: 'recent-name', text: s.name }),
          el('span', { class: 'recent-meta', text: line(s) })
        ]),
        s.prCount > 0 ? el('span', { class: 'pr-pill', text: 'PR' }) : null
      ])))
    ]);
  }

  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  clear(root);
  append(root, el('div', { class: 'today' }, [
    el('header', { class: 'lift today-head' }, [
      el('p', { class: 'date', text: date }),
      el('h1', { text: active ? 'Workout in progress' : 'Ready to lift?' })
    ]),
    hero(),
    section(),
    recent()
  ]));
  return () => { disposed = true; };
}
