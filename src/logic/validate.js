const fail = (error) => ({ ok: false, error });

export function parseWeight(input) {
  if (input === null || input === undefined) return fail('Enter a weight (0 = bodyweight).');
  if (typeof input === 'number' && !Number.isFinite(input)) {
    return fail('Weight must be a number with at most one decimal, e.g. 62.5.');
  }
  const s = String(input).trim().replace(',', '.');
  if (s === '') return fail('Enter a weight (0 = bodyweight).');
  if (s.startsWith('-')) return fail('Weight can\u2019t be negative.');
  if (!/^\d+(\.\d)?$/.test(s)) {
    return fail('Weight must be a number with at most one decimal, e.g. 62.5.');
  }
  const value = Number(s);
  if (value > 500) return fail('Weight can\u2019t be over 500 kg.');
  return { ok: true, value };
}

export function parseReps(input) {
  if (input === null || input === undefined) return fail('Enter the reps.');
  const s = String(input).trim();
  if (s === '') return fail('Enter the reps.');
  const value = /^\d+$/.test(s) ? Number(s) : NaN;
  if (!(value >= 1 && value <= 100)) return fail('Reps must be a whole number from 1 to 100.');
  return { ok: true, value };
}
