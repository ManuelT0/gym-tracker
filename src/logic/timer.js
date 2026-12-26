// Rest timer. A timer is just its end time, so the time left stays correct
// after the phone was locked or the app reloaded.
const MAX_LEFT_MS = 600 * 1000;

export function startTimer(seconds, now) {
  return { endAt: now + seconds * 1000 };
}

export function remainingSeconds(timer, now) {
  return Math.max(0, Math.ceil((timer.endAt - now) / 1000));
}

// Returns a new timer with at most 600 s left, or null when the rest is over.
export function adjustTimer(timer, delta, now) {
  const left = timer.endAt - now;
  if (left <= 0) return null;
  const next = left + delta * 1000;
  return next <= 0 ? null : { endAt: now + Math.min(next, MAX_LEFT_MS) };
}

export function formatTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
