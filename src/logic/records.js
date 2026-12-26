export function isPR(candidate, earlierSets) {
  if (earlierSets.length === 0) return true;
  const best = Math.max(...earlierSets.map((s) => s.weight));
  if (candidate.weight > 0) return candidate.weight > best;
  if (best > 0) return false;
  const bestReps = Math.max(...earlierSets.map((s) => s.reps));
  return candidate.reps > bestReps;
}

export function prSetIds(sets, exerciseId) {
  const ordered = sets
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.exerciseId === exerciseId)
    .sort((a, b) => a.s.loggedAt - b.s.loggedAt || a.i - b.i)
    .map(({ s }) => s);
  const result = new Set();
  let seen = false;
  let maxWeight = 0;
  let bwMaxReps = 0;
  for (const s of ordered) {
    let pr;
    if (!seen) pr = true;
    else if (s.weight > 0) pr = s.weight > maxWeight;
    else if (maxWeight > 0) pr = false;
    else pr = s.reps > bwMaxReps;
    if (pr) result.add(s.id);
    seen = true;
    if (s.weight > maxWeight) maxWeight = s.weight;
    if (s.weight === 0 && s.reps > bwMaxReps) bwMaxReps = s.reps;
  }
  return result;
}
