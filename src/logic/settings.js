// The single settings record: rest timer default and daily goals.
export const DEFAULT_SETTINGS = Object.freeze({
  id: 'settings',
  restSeconds: 90,
  waterGoalMl: 2000,
  kcalGoal: null,
  proteinGoal: null,
});

export function getSettings(settings) {
  return settings[0] || { ...DEFAULT_SETTINGS };
}

const clean = (input) => String(input ?? '').trim();

function wholeNumber(input, min, max, error) {
  const s = clean(input);
  const value = /^\d+$/.test(s) ? Number(s) : NaN;
  return value >= min && value <= max ? { ok: true, value } : { ok: false, error };
}

export function parseRestSeconds(input) {
  return wholeNumber(input, 15, 600, 'Rest time must be a whole number of seconds from 15 to 600.');
}

export function parseWaterGoal(input) {
  return wholeNumber(input, 250, 10000, 'Water goal must be a whole number from 250 to 10000 ml.');
}

// Empty clears the goal.
export function parseKcalGoal(input) {
  if (clean(input) === '') return { ok: true, value: null };
  return wholeNumber(input, 1, 20000, 'Calorie goal must be a whole number from 1 to 20000.');
}

// Empty clears the goal.
export function parseProteinGoal(input) {
  const s = clean(input).replace(',', '.');
  if (s === '') return { ok: true, value: null };
  const value = /^\d+(\.\d)?$/.test(s) ? Number(s) : NaN;
  return value >= 1 && value <= 1000
    ? { ok: true, value }
    : { ok: false, error: 'Protein goal must be from 1 to 1000 g, with at most one decimal.' };
}
