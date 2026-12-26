export function activeWorkout(workouts) {
  return workouts.find((w) => w.finishedAt == null) || null;
}

export function createWorkout({ id, routine, exercises, now }) {
  const live = new Set(exercises.filter((e) => !e.deleted).map((e) => e.id));
  return {
    id,
    name: routine ? routine.name : 'Workout',
    routineId: routine ? routine.id : null,
    exerciseIds: routine ? routine.exerciseIds.filter((x) => live.has(x)) : [],
    startedAt: now,
    finishedAt: null,
  };
}

export function finishWorkout(workout, now) {
  return { ...workout, exerciseIds: workout.exerciseIds.slice(), finishedAt: now };
}

export function setsFor(sets, workoutId, exerciseId) {
  return sets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.workoutId === workoutId && s.exerciseId === exerciseId)
    .sort((a, b) => a.s.loggedAt - b.s.loggedAt || a.i - b.i)
    .map(({ s }) => s);
}
