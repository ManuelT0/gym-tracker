import { parseWeight, parseReps } from './validate.js';
import { parseRestSeconds, parseWaterGoal, parseKcalGoal, parseProteinGoal } from './settings.js';
import { validateMealName, parseKcal, parseProtein } from './meals.js';

// Version 1 files have only the first four lists.
const V1_LISTS = ['exercises', 'routines', 'workouts', 'sets'];
const LISTS = [...V1_LISTS, 'water', 'meals', 'settings'];

export function emptyData() {
  return Object.fromEntries(LISTS.map((s) => [s, []]));
}

export function buildExport(data, now) {
  return {
    app: 'gym-tracker',
    version: 2,
    exportedAt: now,
    data: JSON.parse(JSON.stringify(data)),
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isTime = (v) => Number.isSafeInteger(v) && v >= 0;
const nonEmpty = (v) => isStr(v) && v.trim() !== '';
const isStrArr = (v) => Array.isArray(v) && v.every(isStr);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// A real calendar day written as YYYY-MM-DD.
function isDate(v) {
  const m = isStr(v) && /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= days[mo - 1];
}

function check(list, label, valid, bad) {
  const ids = new Set();
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!isObj(r) || !isStr(r.id)) { bad(`${label} #${i + 1} is not valid.`); return null; }
    if (ids.has(r.id)) { bad(`Duplicate id in ${label}: ${r.id}.`); return null; }
    ids.add(r.id);
    const rec = valid(r);
    if (!rec) { bad(`${label} "${r.id}" has an invalid field.`); return null; }
    out.push(rec);
  }
  return { out, ids };
}

export function parseImport(text) {
  try {
    let error = null;
    const bad = (m) => { error = error || m; };
    const fail = () => ({ ok: false, error: error || 'This file is not a valid backup.' });

    let root;
    try { root = JSON.parse(text); } catch (_) { return { ok: false, error: 'This file is not valid JSON.' }; }
    if (!isObj(root)) return { ok: false, error: 'This file is not a Gym Tracker backup.' };
    if (root.app !== 'gym-tracker') return { ok: false, error: 'This file is not a Gym Tracker backup.' };
    const version = root.version;
    if (version !== 1 && version !== 2) return { ok: false, error: 'Unsupported backup version.' };
    const d = root.data;
    if (!isObj(d)) return { ok: false, error: 'The backup has no data.' };
    for (const s of version === 1 ? V1_LISTS : LISTS) {
      if (!Array.isArray(d[s])) return { ok: false, error: `The backup is missing the "${s}" list.` };
    }

    const ex = check(d.exercises, 'Exercise', (r) =>
      nonEmpty(r.name) && typeof r.deleted === 'boolean' && isTime(r.createdAt)
        ? { id: r.id, name: r.name, deleted: r.deleted, createdAt: r.createdAt } : null, bad);
    if (!ex) return fail();
    const names = new Set();
    for (const e of ex.out) {
      if (e.deleted) continue;
      const k = e.name.trim().toLowerCase();
      if (names.has(k)) return { ok: false, error: `Two exercises are named "${e.name}".` };
      names.add(k);
    }
    const exOk = (ids) => ids.every((x) => ex.ids.has(x));

    const rt = check(d.routines, 'Routine', (r) =>
      nonEmpty(r.name) && isStrArr(r.exerciseIds) && isTime(r.createdAt) && exOk(r.exerciseIds)
        ? { id: r.id, name: r.name, exerciseIds: r.exerciseIds.slice(), createdAt: r.createdAt } : null, bad);
    if (!rt) return fail();

    const wk = check(d.workouts, 'Workout', (r) =>
      isStr(r.name) && (r.routineId === null || isStr(r.routineId)) &&
      isStrArr(r.exerciseIds) && exOk(r.exerciseIds) && isTime(r.startedAt) &&
      (r.finishedAt === null || isTime(r.finishedAt))
        ? { id: r.id, name: r.name, routineId: r.routineId, exerciseIds: r.exerciseIds.slice(),
            startedAt: r.startedAt, finishedAt: r.finishedAt } : null, bad);
    if (!wk) return fail();
    if (wk.out.filter((w) => w.finishedAt === null).length > 1) {
      return { ok: false, error: 'The backup has more than one active workout.' };
    }

    const st = check(d.sets, 'Set', (r) =>
      isStr(r.workoutId) && wk.ids.has(r.workoutId) &&
      isStr(r.exerciseId) && ex.ids.has(r.exerciseId) &&
      isNum(r.weight) && isNum(r.reps) && isTime(r.loggedAt) &&
      parseWeight(r.weight).ok && parseReps(r.reps).ok
        ? { id: r.id, workoutId: r.workoutId, exerciseId: r.exerciseId,
            weight: r.weight === 0 ? 0 : r.weight, reps: r.reps, loggedAt: r.loggedAt } : null, bad);
    if (!st) return fail();

    const value = { ...emptyData(), exercises: ex.out, routines: rt.out, workouts: wk.out, sets: st.out };
    if (version === 1) return { ok: true, value, fromVersion: version };

    const wa = check(d.water, 'Water entry', (r) =>
      isDate(r.date) && isInt(r.ml, 1, 10000) && isTime(r.loggedAt)
        ? { id: r.id, date: r.date, ml: r.ml, loggedAt: r.loggedAt } : null, bad);
    if (!wa) return fail();

    const ml = check(d.meals, 'Meal', (r) =>
      isDate(r.date) && isTime(r.loggedAt) &&
      isStr(r.name) && validateMealName(r.name).ok &&
      isNum(r.kcal) && parseKcal(r.kcal).ok &&
      isNum(r.protein) && parseProtein(r.protein).ok
        ? { id: r.id, date: r.date, name: r.name, kcal: r.kcal === 0 ? 0 : r.kcal,
            protein: r.protein === 0 ? 0 : r.protein, loggedAt: r.loggedAt } : null, bad);
    if (!ml) return fail();

    if (d.settings.length > 1) return { ok: false, error: 'The backup has more than one settings record.' };
    const goal = (v, parse) => v === null || (isNum(v) && parse(v).ok);
    const se = check(d.settings, 'Settings', (r) =>
      r.id === 'settings' &&
      isNum(r.restSeconds) && parseRestSeconds(r.restSeconds).ok &&
      isNum(r.waterGoalMl) && parseWaterGoal(r.waterGoalMl).ok &&
      goal(r.kcalGoal, parseKcalGoal) && goal(r.proteinGoal, parseProteinGoal)
        ? { id: r.id, restSeconds: r.restSeconds, waterGoalMl: r.waterGoalMl,
            kcalGoal: r.kcalGoal, proteinGoal: r.proteinGoal } : null, bad);
    if (!se) return fail();

    value.water = wa.out;
    value.meals = ml.out;
    value.settings = se.out;
    return { ok: true, value, fromVersion: version };
  } catch (_) {
    return { ok: false, error: 'This file is not a valid backup.' };
  }
}
