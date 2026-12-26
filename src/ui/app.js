import { loadAll } from '../storage.js';
import { el, icon, clear, append } from './dom.js';
import { closeSheet } from './dialogs.js';
import { renderLibrary } from './library.js';
import { renderToday } from './today.js';
import { renderWorkout } from './workout.js';
import { renderHistory } from './history.js';
import { renderBackup } from './backup.js';

const focusScreens = ['workout']; // full-screen, no bottom nav

const ROUTES = ['today', 'workout', 'history', 'library', 'backup'];
const TABS = [
  { route: 'today', label: 'Today', d: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11' },
  { route: 'history', label: 'History', d: 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6' },
  { route: 'library', label: 'Exercises', d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
  { route: 'backup', label: 'Backup', d: 'M12 3v12M7 10l5 5 5-5M5 21h14' }
];
const TITLES = { history: 'History', backup: 'Backup' };

const state = { data: null, status: 'loading' }; // status: loading | ready | error
const screen = document.getElementById('screen');
const nav = document.getElementById('nav');
let dispose = null; // cleanup for the current screen

function currentRoute() {
  const r = location.hash.replace(/^#/, '');
  if (/^history\/[^/]+$/.test(r)) return 'history'; // #history/<workoutId>
  return ROUTES.includes(r) ? r : 'today';
}

function routeParam() {
  const m = /^#history\/([^/]+)$/.exec(location.hash);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; }
}

function renderNav(route) {
  clear(nav);
  // Workout is reached from Today, so Today stays highlighted there.
  const active = route === 'workout' ? 'today' : route;
  for (const t of TABS) {
    nav.append(el('a', { href: '#' + t.route, 'aria-current': t.route === active ? 'page' : null }, [
      icon(t.d), t.label
    ]));
  }
}

// Temporary placeholder for screens not built yet.
function placeholder(title) {
  return [el('h1', { text: title }), el('p', { class: 'soon', text: 'Coming in a later step.' })];
}

function loadErrorView() {
  return [
    el('h1', { text: 'Gym Tracker' }),
    el('div', { class: 'state-box', role: 'alert' }, [
      el('p', { text: 'Could not open your saved data. Nothing has been changed, and saving is turned off until it loads.' }),
      el('button', { type: 'button', class: 'btn btn-accent press', text: 'Retry', onclick: load })
    ])
  ];
}

function render() {
  if (dispose) { dispose(); dispose = null; }
  closeSheet();
  const route = currentRoute();
  renderNav(route);
  nav.hidden = focusScreens.includes(route);
  screen.classList.toggle('focus', focusScreens.includes(route));
  clear(screen);
  screen.scrollTop = 0;
  if (state.status === 'loading') append(screen, el('p', { class: 'soon', role: 'status', text: 'Loading…' }));
  else if (state.status === 'error') append(screen, loadErrorView());
  else if (route === 'library') dispose = renderLibrary(screen, state);
  else if (route === 'today') dispose = renderToday(screen, state);
  else if (route === 'workout') dispose = renderWorkout(screen, state);
  else if (route === 'history') dispose = renderHistory(screen, state, routeParam());
  else if (route === 'backup') dispose = renderBackup(screen, state);
  else append(screen, placeholder(TITLES[route]));
}

async function load() {
  state.status = 'loading';
  render();
  try {
    state.data = await loadAll();
    state.status = 'ready';
  } catch (err) {
    state.data = null;
    state.status = 'error';
  }
  render();
}

window.addEventListener('hashchange', render);
// Ask before leaving a screen with unsaved work (e.g. an edited routine).
nav.addEventListener('click', async (e) => {
  const a = e.target.closest('a');
  if (!a || !dispose || !dispose.confirmLeave) return;
  const target = a.getAttribute('href');
  if (target === location.hash) return;
  e.preventDefault();
  if (await dispose.confirmLeave()) location.hash = target;
});
load();
