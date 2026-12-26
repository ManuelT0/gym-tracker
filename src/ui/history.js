import { workoutSummaries, heaviestPerSession } from '../logic/history.js';
import { prSetIds } from '../logic/records.js';
import { setsFor } from '../logic/workouts.js';
import { exerciseName } from '../logic/exercises.js';
import { el, icon, clear, append } from './dom.js';
import { confirmSheet, toast } from './dialogs.js';
import { commit } from './data.js';

const CHEVRON = 'M9 6l6 6-6 6';
const BACK = 'M15 6l-6 6 6 6';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const SVG_NS = 'http://www.w3.org/2000/svg';

let selected = null; // chosen exercise on the progress chart, remembered while the app is open
let busy = false;
let activeDraw = null; // redraw of the history screen currently shown // one write at a time, across screen visits

// ---- shared formatting (also used by today.js and backup.js) ----
const noComma = (s) => s.replace(',', '');
export const dayLabel = (t) => noComma(new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }));
export function shortDate(t) {
  const d = new Date(t);
  const o = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
  return d.toLocaleDateString('en-GB', o);
}
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const kg = (w) => String(Math.round(w * 10) / 10);
export const formatSet = (s) => (s.weight === 0 ? 'BW' : kg(s.weight) + ' kg') + ' × ' + s.reps;

function groupLabel(t, now) {
  const mon = new Date(now);
  mon.setHours(0, 0, 0, 0);
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const prev = new Date(mon);
  prev.setDate(prev.getDate() - 7);
  if (t >= mon.getTime()) return 'This week';
  if (t >= prev.getTime()) return 'Last week';
  return new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function svgEl(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

// ---- progress card ----
function chartView(state, exId) {
  const finished = state.data.workouts.filter((w) => w.finishedAt != null);
  const series = heaviestPerSession(finished, state.data.sets, exId);
  const name = exerciseName(state.data.exercises, exId);
  const n = series.length;
  const vals = series.map((p) => p.weight);
  const best = Math.max(...vals);
  const gain = best - vals[0];
  const lo = Math.min(...vals) - 5, hi = Math.max(...vals) + 2.5;
  const X = (i) => (n === 1 ? 160 : 10 + (i * 300) / (n - 1));
  const Y = (v) => 150 - ((v - lo) / (hi - lo)) * 130;
  const pts = vals.map((v, i) => [X(i).toFixed(1), Y(v).toFixed(1)]);
  const dots = pts.map((p) => 'M' + (p[0] - 4) + ' ' + p[1] + 'a4 4 0 1 0 8 0a4 4 0 1 0 -8 0').join(' ');
  const label = name + ': heaviest set per session, ' + (n === 1
    ? 'one session at ' + (best === 0 ? 'bodyweight' : kg(best) + ' kg')
    : 'from ' + kg(vals[0]) + ' kg to ' + kg(vals[n - 1]) + ' kg over ' + n + ' sessions');

  const svg = svgEl('svg', { viewBox: '0 0 320 160', width: '100%', height: '160', role: 'img', 'aria-label': label, class: 'chart' });
  svg.append(svgEl('path', { class: 'grid', d: 'M0 40H320M0 80H320M0 120H320' }));
  if (n > 1) {
    svg.append(svgEl('path', { class: 'area', d: 'M' + pts[0][0] + ' 160 L' + pts.map((p) => p.join(' ')).join(' L') + ' L' + pts[n - 1][0] + ' 160 Z' }));
    svg.append(svgEl('polyline', { class: 'line', pathLength: '1', points: pts.map((p) => p.join(',')).join(' ') }));
  }
  svg.append(svgEl('path', { class: 'dots', d: dots }));

  return el('div', { class: 'prog-body' }, [
    el('div', { class: 'prog-top' }, [
      el('div', { class: 'prog-val' }, [
        el('span', { class: 'prog-cap', text: 'Heaviest set per session' }),
        el('span', { class: 'prog-num' }, [best === 0 ? 'BW' : kg(best), best === 0 ? null : el('span', { class: 'prog-unit', text: 'kg' })])
      ]),
      n > 1 && best > 0 ? el('span', { class: 'gain', text: '+' + kg(gain) + ' kg since ' + shortDate(series[0].startedAt) }) : null
    ]),
    svg,
    n > 1
      ? el('div', { class: 'prog-dates' }, [el('span', { text: shortDate(series[0].startedAt) }), el('span', { text: shortDate(series[n - 1].startedAt) })])
      : el('p', { class: 'prog-note', text: 'Only one session so far (' + shortDate(series[0].startedAt) + '). Train again to see a trend.' })
  ]);
}

function progressCard(state) {
  const finishedIds = new Set(state.data.workouts.filter((w) => w.finishedAt != null).map((w) => w.id));
  const counts = new Map();
  for (const s of state.data.sets) if (finishedIds.has(s.workoutId)) counts.set(s.exerciseId, (counts.get(s.exerciseId) || 0) + 1);
  const ids = [...counts.keys()]
    .map((id) => ({ id, name: exerciseName(state.data.exercises, id), n: counts.get(id) }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  if (!ids.length) {
    return el('section', { class: 'prog lift d1', 'aria-label': 'Progress' }, [
      el('p', { class: 'empty', text: 'No sets logged yet. Finish a workout and your progress shows up here.' })
    ]);
  }
  if (!ids.some((x) => x.id === selected)) selected = ids[0].id;
  const body = el('div', {});
  const chips = el('div', { class: 'chips' });
  const fill = () => {
    clear(body);
    body.append(chartView(state, selected));
    for (const c of chips.children) c.setAttribute('aria-pressed', c.dataset.id === selected ? 'true' : 'false');
  };
  for (const x of ids) {
    chips.append(el('button', {
      type: 'button', class: 'chip press', 'data-id': x.id, 'aria-pressed': 'false', text: x.name,
      onclick: () => { if (selected !== x.id) { selected = x.id; fill(); } }
    }));
  }
  fill();
  return el('section', { class: 'prog lift d1', 'aria-label': 'Progress' }, [chips, body]);
}

// ---- list ----
function listView(state) {
  const sums = workoutSummaries(state.data.workouts, state.data.sets);
  const now = Date.now();
  const sections = [];
  let last = null;
  for (const s of sums) {
    const g = groupLabel(s.startedAt, now);
    if (g !== last) { sections.push({ g, items: [] }); last = g; }
    sections[sections.length - 1].items.push(s);
  }
  if (!sums.length) return el('p', { class: 'empty', text: 'No finished workouts yet.' });
  return el('div', { class: 'hist-groups lift d2' }, sections.map((sec) => el('section', { class: 'hist-group' }, [
    el('h2', { class: 'sec-label', text: sec.g }),
    el('div', { class: 'hist-card' }, sec.items.map((s) =>
      el('a', { class: 'hist-row', href: '#history/' + encodeURIComponent(s.id) }, [
        el('span', { class: 'hist-main' }, [
          el('span', { class: 'hist-name', text: s.name }),
          el('span', { class: 'hist-meta', text: dayLabel(s.startedAt) + ' · ' + plural(s.exerciseCount, 'exercise', 'exercises') + ' · ' + plural(s.setCount, 'set', 'sets') })
        ]),
        s.prCount > 0 ? el('span', { class: 'pr-pill', text: s.prCount + ' PR' }) : null,
        icon(CHEVRON, 18, 2)
      ])))
  ])));
}

// ---- detail ----
function detailView(state, workoutId, ctx) {
  const w = state.data.workouts.find((x) => x.id === workoutId && x.finishedAt != null);
  const back = el('a', { class: 'back', href: '#history', 'aria-label': 'Back to history' }, [icon(BACK, 22, 2.2)]);
  if (!w) {
    return [
      el('div', { class: 'wk-head' }, [back, el('div', { class: 'wk-title' }, [el('h1', { text: 'Workout not found' })])]),
      el('p', { class: 'hint', text: 'This workout is no longer in your history.' })
    ];
  }
  const prs = new Set();
  for (const exId of new Set(state.data.sets.map((s) => s.exerciseId))) for (const id of prSetIds(state.data.sets, exId)) prs.add(id);
  const mine = state.data.sets.filter((s) => s.workoutId === w.id);
  const exIds = [...w.exerciseIds];
  for (const s of mine) if (!exIds.includes(s.exerciseId)) exIds.push(s.exerciseId);
  const groups = exIds.map((id) => ({ id, sets: setsFor(state.data.sets, w.id, id) })).filter((g) => g.sets.length);

  const askDeleteSet = (s, exName) => ctx.guarded(async () => {
    const ok = await confirmSheet({ title: 'Delete this set?', message: formatSet(s) + ' will be removed from ' + exName + '.', confirmLabel: 'Delete set' });
    if (!ok) return null;
    return () => commit(state, [{ type: 'remove', store: 'sets', id: s.id }]);
  });
  const askDeleteWorkout = () => ctx.guarded(async () => {
    const ok = await confirmSheet({
      title: 'Delete this workout?',
      message: '“' + w.name + '” and its ' + plural(mine.length, 'set', 'sets') + ' will be removed. This can’t be undone.',
      confirmLabel: 'Delete workout'
    });
    if (!ok) return null;
    return async () => {
      const ops = mine.map((s) => ({ type: 'remove', store: 'sets', id: s.id }));
      ops.push({ type: 'remove', store: 'workouts', id: w.id });
      await commit(state, ops); // one transaction: workout and all its sets
      ctx.leave = true;
    };
  });

  return [
    el('div', { class: 'wk-head' }, [
      back,
      el('div', { class: 'wk-title' }, [
        el('h1', { text: w.name }),
        el('span', { class: 'wk-sub', text: dayLabel(w.startedAt) + ' · ' + clock(w.startedAt) + '–' + clock(w.finishedAt) })
      ])
    ]),
    ...(groups.length ? groups.map((g) => {
      const exName = exerciseName(state.data.exercises, g.id);
      return el('section', { class: 'hx' }, [
        el('h2', { class: 'hx-name', text: exName }),
        ...g.sets.map((s, i) => el('div', { class: 'setrow' }, [
          el('span', { class: 'set-n', text: String(i + 1) }),
          el('span', { class: 'set-label', text: formatSet(s) }),
          prs.has(s.id) ? el('span', { class: 'pr-badge', text: 'PR' }) : null,
          el('button', { type: 'button', class: 'icon-btn del-set', 'aria-label': 'Delete set ' + (i + 1) + ' of ' + exName + ', ' + formatSet(s), onclick: () => askDeleteSet(s, exName) }, [icon(TRASH, 20, 2)])
        ]))
      ]);
    }) : [el('p', { class: 'empty', text: 'No sets in this workout.' })]),
    el('button', { type: 'button', class: 'btn btn-neutral press del-workout', onclick: askDeleteWorkout }, ['Delete workout'])
  ];
}

export function renderHistory(root, state, workoutId) {
  const ctx = { disposed: false, leave: false, guarded: null };

  function draw() {
    clear(root);
    if (workoutId) append(root, detailView(state, workoutId, ctx));
    else append(root, el('div', { class: 'hist-screen' }, [el('h1', { class: 'lift', text: 'History' }), progressCard(state), listView(state)]));
  }

  // fn confirms first, then returns null (cancelled) or the async write to run.
  ctx.guarded = async (fn) => {
    if (busy || ctx.disposed) return;
    busy = true;
    let idx = 0;
    try {
      const write = await fn();
      if (!write || ctx.disposed) return;
      idx = Math.max(0, [...root.querySelectorAll('.del-set')].indexOf(document.activeElement));
      root.querySelectorAll('button').forEach((n) => { n.disabled = true; });
      await write();
      if (ctx.leave && !ctx.disposed) location.hash = '#history';
    } catch (err) {
      console.error(err);
      toast({ type: 'error', title: 'Could not delete', body: 'Nothing was changed. Please try again.' });
    } finally {
      busy = false;
      if (ctx.disposed) activeDraw?.(); // user came back meanwhile: refresh what is showing now
      else if (!ctx.leave) {
        draw();
        const btns = root.querySelectorAll('.del-set');
        (btns[Math.min(idx, btns.length - 1)] || root.querySelector('.del-workout') || root.querySelector('.back'))?.focus();
      }
    }
  };

  activeDraw = draw;
  draw();
  return () => { ctx.disposed = true; if (activeDraw === draw) activeDraw = null; };
}
