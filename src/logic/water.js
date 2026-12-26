export function waterTotal(water, date) {
  return water.reduce((sum, w) => (w.date === date ? sum + w.ml : sum), 0);
}

// The entry Undo removes: latest loggedAt on that date, ties go to the later one.
export function lastWater(water, date) {
  let last = null;
  for (const w of water) {
    if (w.date === date && (!last || w.loggedAt >= last.loggedAt)) last = w;
  }
  return last;
}
