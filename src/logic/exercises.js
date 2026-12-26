const key = (s) => s.trim().toLowerCase();

export function validateExerciseName(name, exercises, ignoreId) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return { ok: false, error: 'Give the exercise a name.' };
  const k = key(trimmed);
  const clash = exercises.find(
    (e) => !e.deleted && e.id !== ignoreId && key(e.name) === k
  );
  if (clash) return { ok: false, error: `You already have “${clash.name}”.` };
  return { ok: true, value: trimmed };
}

export function activeExercises(exercises) {
  return exercises
    .filter((e) => !e.deleted)
    .sort((a, b) => {
      const x = key(a.name), y = key(b.name);
      return x < y ? -1 : x > y ? 1 : 0;
    });
}

export function exerciseName(exercises, id) {
  const e = exercises.find((x) => x.id === id);
  return e ? e.name : '';
}
