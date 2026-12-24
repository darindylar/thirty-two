// Holds the signed-in person's progress, and syncs it through cloud.js.
// This device only holds changes until the account confirms them, in case the page closes first.
import { dayChanges, emptyState, lateChanges, mergeStates, same } from './logic.js';

const listeners = new Set();
let state = emptyState();
let cloud = null;
let unsent = []; // Changes the account hasn't confirmed yet, oldest first.
// mode is 'starting', 'out' or 'account'. ready means the account's progress has loaded.
let status = { mode: 'starting', user: null, ready: false, pending: false, offline: false, error: null };

export function setStatus(change) {
  status = { ...status, ...change };
  listeners.forEach((fn) => fn('status'));
}

export const getState = () => state;
// It only counts as saved once the account has confirmed every change.
export const getStatus = () => ({ ...status, pending: status.pending || unsent.length > 0 });
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const unsentKey = () => `thirty-two:unsent:${status.user.id}`;
function holdUnsent() {
  if (!cloud) return;
  try {
    if (unsent.length) localStorage.setItem(unsentKey(), JSON.stringify(unsent.reduce(apply, {})));
    else localStorage.removeItem(unsentKey());
  } catch { /* Storage is full or blocked. The account still gets the change. */ }
}
function takeUnsent() {
  try { return JSON.parse(localStorage.getItem(unsentKey())); } catch { return null; }
}

function apply(to, change) {
  const next = { ...to };
  for (const [part, items] of Object.entries(change)) next[part] = { ...next[part], ...items };
  return next;
}

// Saves some changes, for example save({ conf: { cells: { v: 2, at } } }).
export function save(change) {
  if (!cloud) return;
  const days = dayChanges(state.days, change.days);
  state = apply(state, change);
  unsent.push(change);
  holdUnsent();
  cloud.write({ ...change, days }).catch((e) => setStatus({ error: explain(e) })).finally(() => { unsent = unsent.filter((x) => x !== change); holdUnsent(); setStatus({}); });
  listeners.forEach((fn) => fn('data'));
}

export function restore(backup) {
  save(newItems(state, mergeStates(state, backup, { addDays: false })));
}

// Called by cloud.js when someone signs in or out.
export function attachCloud(connection, user) {
  cloud = connection;
  state = emptyState();
  unsent = [];
  setStatus({ mode: 'account', user, ready: false, error: null });
  let left = takeUnsent();
  connection.listen((remote, meta) => {
    // News from the account can be a moment behind, so newer changes made here go on top.
    const next = unsent.reduce(apply, { ...emptyState(), ...remote });
    const changed = !status.ready || !same(state, next);
    state = next;
    setStatus({ ready: true, pending: meta.pending, offline: meta.offline });
    if (changed) listeners.forEach((fn) => fn('data')); // A plain "saved" from the account redraws nothing.
    if (left) { const held = left; left = null; save(lateChanges(state, held)); }
  }, (e) => setStatus({ error: explain(e) }));
}

// Only the items that differ, so nothing else in the account is rewritten.
function newItems(account, merged) {
  return Object.fromEntries(Object.entries(merged).map(([part, items]) => [part, Object.fromEntries(
    Object.entries(items).filter(([id, item]) => JSON.stringify(item) !== JSON.stringify(account[part]?.[id])))]));
}

export function detachCloud() {
  cloud = null;
  state = emptyState();
  unsent = [];
  setStatus({ mode: 'out', user: null, ready: false, pending: false, offline: false });
}

export function explain(e) {
  const code = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found/.test(code)) return 'That email and password don\'t match an account.';
  if (/email-already-in-use/.test(code)) return 'There\'s already an account with that email. Sign in instead.';
  if (/weak-password/.test(code)) return 'Use a password with at least 6 characters.';
  if (/invalid-email/.test(code)) return 'Check the email address. It doesn\'t look complete.';
  if (/admin-restricted|operation-not-allowed/.test(code)) return 'New accounts are turned off for this site.';
  if (/too-many-requests/.test(code)) return 'Too many tries. Wait a few minutes, then try again.';
  if (/network|unavailable/.test(code)) return 'No connection. Your changes are kept on this device and will sync later.';
  if (/permission-denied/.test(code)) return 'This account can\'t open that data. Sign out and back in.';
  return `Something went wrong (${code || e?.message || 'unknown'}). Reload the page and try again.`;
}
