import { prSetIds } from './records.js';

function groupBy(list, keyFn) {
  const m = new Map();
  for (const x of list) {
    const k = keyFn(x);
    const arr = m.get(k);
    if (arr) arr.push(x); else m.set(k, [x]);
  }
  return m;
}

export function workoutSummaries(workouts, sets) {
  const prIds = new Set();
  for (const exId of new Set(sets.map((s) => s.exerciseId))) {
    for (const id of prSetIds(sets, exId)) prIds.add(id);
  }
  const byWorkout = groupBy(sets, (s) => s.workoutId);
  return workouts
    .filter((w) => w.finishedAt != null)
    .map((w) => {
      const mine = byWorkout.get(w.id) || [];
      return {
        id: w.id,
        name: w.name,
        startedAt: w.startedAt,
        finishedAt: w.finishedAt,
        setCount: mine.length,
        exerciseCount: new Set(mine.map((s) => s.exerciseId)).size,
        prCount: mine.filter((s) => prIds.has(s.id)).length,
      };
    })
    .sort((a, b) => b.startedAt - a.startedAt);
}

export function heaviestPerSession(workouts, sets, exerciseId) {
  const byWorkout = groupBy(
    sets.filter((s) => s.exerciseId === exerciseId),
    (s) => s.workoutId
  );
  const out = [];
  for (const w of workouts) {
    const mine = byWorkout.get(w.id);
    if (!mine) continue;
    out.push({
      workoutId: w.id,
      startedAt: w.startedAt,
      weight: Math.max(...mine.map((s) => s.weight)),
    });
  }
  return out.sort((a, b) => a.startedAt - b.startedAt);
}
