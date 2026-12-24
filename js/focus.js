// The focus timer's own sums: work for a while, then take a break. Pure functions, tested in tests/focus.test.js.
export const MINUTE = 60000;
export const BREAKS = { 15: 5, 25: 5, 50: 10 }; // Minutes of work, and the break that follows.
export const LONG_BREAK = 15, ROUND = 4; // Every fourth break is a long one.

// "end" is the moment it runs out, or 0 while it isn't running. "done" is what has just finished, until they've seen it.
const phase = (name, mins, done = '') => ({ phase: name, len: mins * MINUTE, left: mins * MINUTE, end: 0, done });
export const fresh = (mins = 25, done) => phase('focus', mins, done);

export const running = (t) => t.end > 0;
export const leftOf = (t, now) => (t.end ? Math.min(t.len, Math.max(0, t.end - now)) : t.left);
export const begun = (t) => running(t) || t.left < t.len;
export const due = (t, now) => running(t) && now >= t.end;
export const start = (t, now) => ({ ...t, end: now + t.left, done: '' });
export const pause = (t, now) => ({ ...t, left: leftOf(t, now), end: 0 });
// Whole minutes of work so far. A break counts for nothing.
export const worked = (t, now) => (t.phase === 'focus' ? Math.floor((t.len - leftOf(t, now)) / MINUTE) : 0);
export const breakFor = (mins, finished) => (finished > 0 && finished % ROUND === 0 ? LONG_BREAK : BREAKS[mins] || 5);

// What comes next when the time runs out. "finished" is how many focus times are done today, with this one.
export const next = (t, finished, mins) => (t.phase === 'focus' ? phase('rest', breakFor(t.len / MINUTE, finished), 'focus') : fresh(mins, 'rest'));

// How many whole focus times are in the log for one day, from every device.
export const finished = (log, day) => Object.entries(log).reduce((sum, [id, x]) => sum + (id.startsWith('focus-') && x.day === day && !x.del ? x.n || 0 : 0), 0);

// Where the running timer is kept on this device. Signing out clears it.
export const timerKey = (user) => `thirty-two:focus:${user}`;
// Checks what was kept on this device, in case it's from an old version or damaged.
export function readTimer(text) {
  try {
    const t = JSON.parse(text);
    return ['focus', 'rest'].includes(t?.phase) && [t.len, t.left, t.end].every(Number.isFinite) && t.len > 0 ? t : null;
  } catch { return null; }
}
