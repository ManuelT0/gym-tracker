// backup.js uses these same validators, so a meal the app saves can always be
// exported and imported.
const clean = (input) => String(input ?? '').trim();

export function validateMealName(name) {
  const value = clean(name);
  return value ? { ok: true, value } : { ok: false, error: 'Give the meal a name.' };
}

export function parseKcal(input) {
  const s = clean(input);
  const value = /^\d+$/.test(s) ? Number(s) : NaN;
  return value <= 5000
    ? { ok: true, value }
    : { ok: false, error: 'Calories must be a whole number from 0 to 5000.' };
}

// Empty means 0. A comma counts as the decimal point.
export function parseProtein(input) {
  const s = clean(input).replace(',', '.');
  if (s === '') return { ok: true, value: 0 };
  const value = /^\d+(\.\d)?$/.test(s) ? Number(s) : NaN;
  return value <= 500
    ? { ok: true, value }
    : { ok: false, error: 'Protein must be from 0 to 500 g, with at most one decimal.' };
}

export function mealsFor(meals, date) {
  return meals.filter((m) => m.date === date).sort((a, b) => a.loggedAt - b.loggedAt);
}

export function dayTotals(meals, date) {
  let kcal = 0;
  let protein = 0;
  for (const m of mealsFor(meals, date)) {
    kcal += m.kcal;
    protein += m.protein;
  }
  return { kcal, protein: Math.round(protein * 10) / 10 };
}
