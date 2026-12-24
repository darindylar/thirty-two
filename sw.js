// Keeps a copy of the site so it opens without a connection.
// Online, it always asks for the newest version first.
const CACHE = 'thirty-two-13';
// GitHub Pages lets browsers reuse a file for ten minutes without asking. This asks every time, so an update shows straight away.
const NEWEST = { cache: 'no-cache' };
const SHELL = [
  './', 'css/themes.css', 'css/style.css', 'fonts/atkinson-next.woff2', 'fonts/dynapuff.woff2', 'icons/icon.svg', 'manifest.webmanifest', 'vendor/sql-wasm.js', 'vendor/sql-wasm-browser.wasm',
  ...['anki', 'apkg', 'app', 'chart', 'cloud', 'confetti', 'diagram', 'dom', 'firebase-config', 'focus', 'games', 'logic', 'look', 'mascot', 'notes', 'store'].map((f) => `js/${f}.js`),
  ...['cards', 'dump', 'home', 'log', 'mocks', 'note-editor', 'notes', 'own', 'play', 'progress', 'questions', 'settings', 'timer', 'topic', 'ui', 'welcome'].map((f) => `js/views/${f}.js`),
];

// Every open year and semester listed in site.json, so new ones need no change here.
async function contentFiles() {
  const site = await (await fetch('content/site.json', NEWEST)).json();
  return ['content/site.json', ...site.years.flatMap((y) => y.semesters.filter((x) => y.open && x.open)
    .flatMap((x) => [...x.upper, ...x.lower].map((code) => `content/year${y.year}/semester${x.semester}/${code}.json`)))];
}
// Signing in needs these, so they are kept too. The version matches js/cloud.js.
const FIREBASE = 'https://www.gstatic.com/firebasejs/';
const SDK = ['app', 'auth', 'firestore'].map((name) => `${FIREBASE}13.5.1/firebase-${name}.js`);

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(Promise.all([caches.open(CACHE), contentFiles()]).then(([c, files]) => c.addAll([...[...SHELL, ...files].map((file) => new Request(file, NEWEST)), ...SDK])));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('thirty-two-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function keep(request, response) {
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(FIREBASE)) {
    // These files never change for a given version.
    e.respondWith(caches.match(request.url, { ignoreVary: true }).then((hit) => hit || fetch(request).then((r) => keep(request, r))));
  } else if (new URL(request.url).origin === location.origin) {
    e.respondWith(fetch(request.url, NEWEST).then((r) => keep(request, r))
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) || (request.mode === 'navigate' ? caches.match('./') : Response.error())));
  }
});
