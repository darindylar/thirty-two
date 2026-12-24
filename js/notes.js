// A lecture's notes: the ones that come with the site, plus any changes the student made.
// Each part they change is saved by itself, as text, because the database can't hold lists inside lists.
export const MAX_SECTION = 60000;

const words = (x) => (typeof x === 'string' ? x.trim() : '');
const list = (x) => (Array.isArray(x) ? x : []);

// A heading as it appears in an address, for example "cell-membrane".
export const slug = (text) => text.replaceAll('**', '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

// Drops empty lines, rows and parts, and always gives the same order, so two copies can be compared.
export function tidy({ name, parts } = {}) {
  return { name: words(name), parts: list(parts).map((p) => {
    const out = {};
    if (words(p?.title)) out.title = words(p.title);
    for (const kind of ['points', 'steps']) {
      const lines = list(p?.[kind]).map(words).filter(Boolean);
      if (lines.length) out[kind] = lines;
    }
    const rows = list(p?.table?.rows).map((r) => list(r).map(words)).filter((r) => r.some(Boolean));
    if (rows.length) out.table = { head: list(p.table.head).map(words), rows, ...(p.table.lists && { lists: true }) };
    if (words(p?.remember)) out.remember = words(p.remember);
    return out;
  }).filter((p) => Object.keys(p).length) };
}

// A short stand-in for some text, to notice when the site's own notes have changed.
function mark(text) {
  let n = 5381;
  for (let i = 0; i < text.length; i++) n = ((n * 33) ^ text.charCodeAt(i)) >>> 0;
  return n.toString(36);
}
const read = (body) => { try { return tidy(JSON.parse(body)); } catch { return null; } };

function fromSite(key, original, saved) {
  const first = tidy(original), base = mark(JSON.stringify(first)), mine = saved?.body ? read(saved.body) : null;
  return { key, kind: 'site', original: first, base, ...(mine || first), name: mine?.name || first.name, changed: Boolean(mine), newer: Boolean(mine) && saved.base !== base };
}
const ownSection = (key, content) => ({ key, kind: 'own', original: null, base: '', name: 'My notes', parts: [], changed: true, newer: false, ...content });
export const newSection = (now) => ownSection(`own-${now.toString(36)}`, { parts: [{ points: [''] }], fresh: true });

export const partKey = (lecture, title) => `${lecture.id}--${slug(title)}`;

// Every section to show for a lecture: each part that comes with the site, then the student's own.
export function sectionsOf(lecture, notes) {
  const out = lecture.parts.map(({ title, ...part }) => { const key = partKey(lecture, title); return fromSite(key, { name: title, parts: [part] }, notes[key]); });
  const known = new Set(out.map((x) => x.key));
  // Also keeps a changed part that the site itself no longer has.
  for (const [key, saved] of Object.entries(notes).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const mine = saved.l === lecture.id && saved.body && !known.has(key) && read(saved.body);
    if (mine && mine.parts.length) out.push(ownSection(key, { ...mine, name: mine.name || 'My notes' }));
  }
  return out;
}

// What to save for a section. An empty body means "no changes": the site's notes show again, or an own section goes.
export function noteToSave(section, lectureId, content, now) {
  const next = tidy(content);
  const same = section.original ? JSON.stringify(next) === JSON.stringify(section.original) : !next.parts.length;
  return { l: lectureId, body: same ? '' : JSON.stringify(next), base: section.base, at: now };
}

/* Searching */

// The part of a lecture that a question is about: the one sharing the most of its rarer words.
export function bestPart(lecture, text) {
  const look = [...new Set(plain(text).split(/[^a-z0-9]+/).filter((w) => w.length > 3 || /\d/.test(w)))];
  const parts = lecture.parts.slice(1).map((p) => ({ title: p.title, words: new Set(plain([p.title, ...linesOf({ parts: [p] })].join(' ')).split(/[^a-z0-9]+/)) }));
  let best = null;
  for (const p of parts) {
    const score = look.reduce((sum, w) => sum + (p.words.has(w) ? 1 / parts.filter((x) => x.words.has(w)).length : 0), 0);
    if (score > (best?.score || 0)) best = { title: p.title, score };
  }
  return best?.title || null;
}

const linesOf = (section) => section.parts.flatMap((p) => [p.title, ...(p.points || []), ...(p.steps || []), ...(p.table ? [p.table.head.filter(Boolean).join(', '), ...p.table.rows.map((r) => r.filter(Boolean).join(', '))] : []), p.remember]).filter(Boolean).map((x) => x.replaceAll('**', ''));
const plain = (text) => text.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'to', 'is', 'are', 'or', 'for', 'what', 'how']); // Too common to search for.
export const wordsIn = (query) => [...new Set(plain(query).split(/[^a-z0-9+]+/).filter((w) => (w.length > 1 || /\d/.test(w)) && !SMALL.has(w)))];

// Every part of every lecture, ready to search.
export const indexNotes = (lectures, notes) => lectures.flatMap(({ lecture, module }) => sectionsOf(lecture, notes).map((section) => {
  const lines = linesOf(section), body = lines.map(plain);
  return { lecture, module, section, lines, body, name: plain(lecture.name), heading: plain(section.name), whole: body.join('\n') };
}));

// Cards and questions, ready to search. Each has a head (what's asked), a body (the answer) and the name of its lecture.
export const indexItems = (items) => items.map((x) => ({ ...x, low: { head: plain(x.head), body: plain(x.body), name: plain(x.name) } }));

// Finds the ones that have every word. What's asked counts for more than the answer, and whole words for more than bits of them.
export function searchItems(index, query, most = 30) {
  const look = wordsIn(query), phrase = plain(query).trim();
  if (!look.length) return { hits: [], total: 0 };
  const found = [], begins = (text, w) => text.split(/[^a-z0-9+]+/).some((x) => x.startsWith(w));
  for (const x of index) {
    const { head, body, name } = x.low;
    if (!look.every((w) => head.includes(w) || body.includes(w) || name.includes(w)) || !look.some((w) => head.includes(w) || body.includes(w))) continue;
    const score = look.reduce((sum, w) => sum + (head.includes(w) ? (begins(head, w) ? 4 : 2) : 0) + (body.includes(w) ? (begins(body, w) ? 2 : 1) : 0), 0)
      + (look.length > 1 ? (head.includes(phrase) ? 4 : body.includes(phrase) ? 2 : 0) : 0);
    found.push({ ...x, score });
  }
  found.sort((a, b) => b.score - a.score);
  return { hits: found.slice(0, most), total: found.length };
}

// Finds the parts that have every word. A match in the heading counts most, then one in the lecture's name.
export function searchNotes(index, query, most = 30) {
  const look = wordsIn(query);
  if (!look.length) return { hits: [], total: 0 };
  const found = [];
  for (const { lecture, module, section, lines, body, name, heading, whole } of index) {
    if (!look.every((w) => heading.includes(w) || whole.includes(w) || name.includes(w)) || !look.some((w) => heading.includes(w) || whole.includes(w))) continue;
    const hits = body.map((l) => look.filter((w) => l.includes(w)).length), best = Math.max(0, ...hits);
    const score = look.reduce((sum, w) => sum + (heading.split(/[^a-z0-9+]+/).some((x) => x.startsWith(w)) ? 6 : heading.includes(w) ? 4 : 0) + (name.includes(w) ? 2 : 0), 0) + best;
    found.push({ lecture, module, section, score, line: lines[Math.max(0, hits.indexOf(best))] || '' });
  }
  found.sort((a, b) => b.score - a.score);
  return { hits: found.slice(0, most), total: found.length };
}
