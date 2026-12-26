export function validateRoutineName(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return { ok: false, error: 'Give the routine a name.' };
  return { ok: true, value: trimmed };
}

export function removeExerciseFromRoutines(routines, exerciseId) {
  return routines.map((r) => ({
    ...r,
    exerciseIds: r.exerciseIds.filter((id) => id !== exerciseId),
  }));
}

export function moveItem(list, from, to) {
  const copy = list.slice();
  const ok = (i) => Number.isInteger(i) && i >= 0 && i < copy.length;
  if (!ok(from) || !ok(to) || from === to) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}
