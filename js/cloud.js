// Sign-in and syncing, using Firebase. Loaded only when firebase-config.js is filled in.
import { firebaseConfig } from './firebase-config.js';
import { timerKey } from './focus.js';
import { forgetLook } from './look.js';
import { attachCloud, detachCloud } from './store.js';

const VERSION = '13.5.1';
const from = (name) => import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-${name}.js`);

// "?emulator" uses the local test database, and only works on this computer.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const emulator = local && new URLSearchParams(location.search).has('emulator');
const config = emulator ? { apiKey: 'demo', projectId: 'demo-thirty-two' } : firebaseConfig;

const cloudReady = Boolean(config);
let api = null;
let detach = null;
let leaving = false; // Signing out ends with a reload, so the sign-in screen waits for that.

export async function startCloud() {
  if (!cloudReady) throw new Error('firebase-config.js is empty');
  const [{ initializeApp }, auth, fs] = await Promise.all([from('app'), from('auth'), from('firestore')]);
  const app = initializeApp(config);
  const a = auth.getAuth(app);
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });
  if (emulator) {
    auth.connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true });
    fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  api = { auth, fs, a, db };
  auth.onAuthStateChanged(a, (user) => {
    if (leaving) return;
    detach?.();
    detach = null;
    if (user) attachCloud(connect(user.uid), { id: user.uid, email: user.email });
    else detachCloud();
  });
}

// Every change sends its whole document to each device, and one document can hold 1 MB at most,
// so saved data is split up under users/{uid}:
//   data/progress    settings, how sure they feel, lectures read and days
//   data/mine        cards and questions they wrote, questions they deleted, brain dumps, and their log
//   learn/{lecture}  answers, games and card timings for one lecture ("my" for their own cards and questions)
//   notes/{section}  one changed part of the notes
//   mocks/{mock}     one mock
const PROGRESS = ['settings', 'conf', 'days'], MINE = ['mine', 'log'];
const lectureOf = (id) => (id.startsWith('my-') ? 'my' : id.includes('--') ? id.split('--')[0] : id.replace(/-q?\d+$/, '')); // Games have ids like enamel--steps-how-it-forms.

function connect(uid) {
  const { fs, db } = api;
  const at = (...path) => fs.doc(db, 'users', uid, ...path);
  const filled = (change, parts) => Object.fromEntries(parts.filter((p) => Object.keys(change[p] || {}).length).map((p) => [p, change[p]]));
  return {
    // "days" holds what to add to each day's totals. Everything else is written as it is.
    async write({ days = {}, ...rest }) {
      const change = { ...rest, days: Object.fromEntries(Object.entries(days).map(([key, day]) => [key, Object.fromEntries(Object.entries(day).map(([k, by]) => [k, fs.increment(by)]))])) };
      // Writing an empty group would wipe that group in the account, so only filled ones are sent.
      const sets = [];
      for (const [name, parts] of [['progress', PROGRESS], ['mine', MINE]]) {
        const data = filled(change, parts);
        if (Object.keys(data).length) sets.push([at('data', name), data, { merge: true }]);
      }
      const lectures = {};
      for (const part of ['c', 'q']) for (const [id, item] of Object.entries(change[part] || {})) ((lectures[lectureOf(id)] ??= {})[part] ??= {})[id] = item;
      for (const [id, data] of Object.entries(lectures)) sets.push([at('learn', id), data, { merge: true }]);
      for (const name of ['notes', 'mocks']) for (const [id, item] of Object.entries(change[name] || {})) sets.push([at(name, id), item, {}]);
      const jobs = [];
      for (let i = 0; i < sets.length; i += 50) {
        const batch = fs.writeBatch(db);
        sets.slice(i, i + 50).forEach((x) => batch.set(...x));
        jobs.push(batch.commit());
      }
      await Promise.all(jobs);
    },
    listen(onData, onError) {
      const got = { progress: {}, mine: {}, learn: new Map(), notes: new Map(), mocks: new Map() }, metas = {};
      const state = () => {
        const c = {}, q = {};
        for (const lecture of got.learn.values()) { Object.assign(c, lecture.c); Object.assign(q, lecture.q); }
        return { ...filled(got.progress, PROGRESS), ...filled(got.mine, MINE), c, q, notes: Object.fromEntries(got.notes), mocks: Object.fromEntries(got.mocks) };
      };
      const update = (name) => (snap) => {
        if (snap.docChanges) snap.docChanges().forEach(({ type, doc }) => (type === 'removed' ? got[name].delete(doc.id) : got[name].set(doc.id, doc.data())));
        else got[name] = snap.data() || {};
        metas[name] = snap.metadata;
        const all = Object.values(metas);
        if (all.length === Object.keys(got).length) onData(state(), { pending: all.some((m) => m.hasPendingWrites), offline: all.some((m) => m.fromCache) });
      };
      const sources = { progress: at('data', 'progress'), mine: at('data', 'mine'), ...Object.fromEntries(['learn', 'notes', 'mocks'].map((name) => [name, fs.collection(db, 'users', uid, name)])) };
      const stops = Object.entries(sources).map(([name, ref]) => fs.onSnapshot(ref, { includeMetadataChanges: true }, update(name), onError));
      detach = () => stops.forEach((stop) => stop());
    },
  };
}

export const signIn = (email, password) => api.auth.signInWithEmailAndPassword(api.a, email, password);
export const signUp = (email, password) => api.auth.createUserWithEmailAndPassword(api.a, email, password);
export const resetPassword = (email) => api.auth.sendPasswordResetEmail(api.a, email);

// Waits for unsent changes, then removes this account's copy from the device.
export async function signOutHere() {
  if (!navigator.onLine) throw { code: 'offline-sign-out' };
  const { fs, auth, a, db } = api;
  const timeout = new Promise((_, reject) => setTimeout(() => reject({ code: 'offline-sign-out' }), 8000));
  await Promise.race([fs.waitForPendingWrites(db), timeout]);
  history.replaceState(null, '', '#/');
  leaving = true;
  try { localStorage.removeItem(timerKey(a.currentUser.uid)); for (const key of Object.keys(sessionStorage)) if (key.startsWith('thirty-two:')) sessionStorage.removeItem(key); } catch { /* Nothing was stored. */ }
  forgetLook();
  await auth.signOut(a);
  await fs.terminate(db);
  await fs.clearIndexedDbPersistence(db).catch(() => {});
  location.reload();
}
