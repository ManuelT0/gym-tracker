import { newId } from '../logic/ids.js';
import { activeWorkout, createWorkout } from '../logic/workouts.js';
import { commit } from './data.js';
import { toast } from './dialogs.js';

// Starts a workout (routine may be null) and opens it. Only one can be active.
let inflight = null; // shared by every screen: two Starts can never overlap
export function startWorkout(state, routine) {
  if (inflight) return inflight;
  // Cleared from the promise: a finally inside would run before the assignment when nothing is awaited.
  inflight = (async () => {
    if (activeWorkout(state.data.workouts)) {
      location.hash = '#workout';
      toast({ type: 'info', title: 'Finish your current workout first' });
      return;
    }
    const w = createWorkout({ id: newId('wk'), routine, exercises: state.data.exercises, now: Date.now() });
    await commit(state, [{ type: 'put', store: 'workouts', record: w }]);
    location.hash = '#workout';
  })().finally(() => { inflight = null; });
  return inflight;
}

export function liveExercises(state, ids) {
  const byId = new Map(state.data.exercises.filter((e) => !e.deleted).map((e) => [e.id, e]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}
