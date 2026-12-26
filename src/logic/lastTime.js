export function lastTime(workouts, sets, exerciseId, currentWorkoutId) {
  const withSets = new Set(
    sets.filter((s) => s.exerciseId === exerciseId).map((s) => s.workoutId)
  );
  let best = null;
  for (const w of workouts) {
    if (w.id === currentWorkoutId || !withSets.has(w.id)) continue;
    if (!best || w.startedAt > best.startedAt) best = w;
  }
  if (!best) return null;
  const mine = sets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.workoutId === best.id && s.exerciseId === exerciseId)
    .sort((a, b) => a.s.loggedAt - b.s.loggedAt || a.i - b.i)
    .map(({ s }) => s);
  return { workoutId: best.id, startedAt: best.startedAt, sets: mine };
}

export function formatSets(sets) {
  return sets.map((s) => `${s.weight === 0 ? 'BW' : s.weight}x${s.reps}`).join(', ');
}
