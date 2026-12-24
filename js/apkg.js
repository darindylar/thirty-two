// Builds a real Anki deck file (.apkg) in the browser: a small SQLite database inside a zip.
import { NEW_PER_DAY } from './anki.js';

const SCHEMA = `
CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
CREATE INDEX ix_notes_usn on notes (usn); CREATE INDEX ix_cards_usn on cards (usn); CREATE INDEX ix_revlog_usn on revlog (usn);
CREATE INDEX ix_cards_nid on cards (nid); CREATE INDEX ix_cards_sched on cards (did, queue, due); CREATE INDEX ix_revlog_cid on revlog (cid); CREATE INDEX ix_notes_csum on notes (csum);`;

const MODEL_ID = 1735000000032;
const CSS = '.card { font-family: "Atkinson Hyperlegible", Arial, sans-serif; font-size: 22px; line-height: 1.45; text-align: center; color: #173b4a; background: #ffffff; padding: 1em; }\n.nightMode.card { color: #e8f6f4; background: #1b3841; }';
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

// The same name always gives the same number, so importing again updates decks instead of copying them.
function stableId(text) {
  let hash = 2166136261;
  for (const ch of text) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0;
  return 1400000000000 + hash;
}

function deckJson(id, name, mod) {
  return { id, name, mod, usn: -1, desc: '', dyn: 0, conf: 1, collapsed: false, browserCollapsed: true, extendNew: 0, extendRev: 0, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] };
}

async function fieldChecksum(text) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
  return ((hash[0] << 24) | (hash[1] << 16) | (hash[2] << 8) | hash[3]) >>> 0;
}

// cards: [{ id, f, b, deck: 'A::B', tag }]
export async function buildDatabase(SQL, cards, now) {
  const db = new SQL.Database();
  db.exec(SCHEMA);
  const secs = Math.floor(now / 1000);
  const names = new Set(['Default']);
  for (const card of cards) card.deck.split('::').forEach((_, i, parts) => names.add(parts.slice(0, i + 1).join('::')));
  const deckId = (name) => (name === 'Default' ? 1 : stableId(name));
  const decks = Object.fromEntries([...names].map((n) => [deckId(n), deckJson(deckId(n), n, secs)]));
  const field = (name, ord) => ({ name, ord, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] });
  const model = {
    id: MODEL_ID, name: 'Thirty-two card', type: 0, mod: secs, usn: -1, sortf: 0, did: deckId([...names].at(-1)), tags: [], vers: [], css: CSS,
    latexPre: '\\documentclass{article}\\begin{document}', latexPost: '\\end{document}',
    flds: [field('Front', 0), field('Back', 1)], req: [[0, 'any', [0]]],
    tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id="answer">{{Back}}', did: null, bqfmt: '', bafmt: '' }],
  };
  const conf = { nextPos: cards.length + 1, estTimes: true, activeDecks: [1], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newBury: true, newSpread: 0, dueCounts: true, curModel: String(MODEL_ID), collapseTime: 1200 };
  const dconf = { 1: { id: 1, name: 'Default', mod: 0, usn: 0, maxTaken: 60, timer: 0, autoplay: true, replayq: true, dyn: false,
    new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: NEW_PER_DAY, separate: true },
    rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 200 },
    lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 } } };
  db.run('INSERT INTO col VALUES (1,?,?,?,11,0,0,0,?,?,?,?,?)', [secs, now, now, JSON.stringify(conf), JSON.stringify({ [MODEL_ID]: model }), JSON.stringify(decks), JSON.stringify(dconf), '{}']);
  const sums = await Promise.all(cards.map((card) => fieldChecksum(card.f)));
  // One transaction for every card. One each took over a minute in Safari.
  db.exec('BEGIN');
  const note = db.prepare('INSERT INTO notes VALUES (?,?,?,?,-1,?,?,?,?,0,?)');
  const row = db.prepare('INSERT INTO cards VALUES (?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,?)');
  for (const [i, card] of cards.entries()) {
    const front = esc(card.f);
    note.run([now + i, `t32-${card.id}`, MODEL_ID, secs, ` ${card.tag} `, `${front}\x1f${esc(card.b)}`, front, sums[i], '']);
    row.run([now + i, now + i, deckId(card.deck), secs, i + 1, '']);
  }
  note.free();
  row.free();
  db.exec('COMMIT');
  const bytes = db.export();
  db.close();
  return bytes;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A plain zip with no compression.
export function zip(files) {
  const chunks = [], index = [];
  let at = 0;
  for (const [name, data] of files) {
    const label = new TextEncoder().encode(name);
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); common.setUint16(8, 0x21, true); // version, then 1 January 1980
    common.setUint32(10, crc32(data), true); common.setUint32(14, data.length, true); common.setUint32(18, data.length, true); common.setUint16(22, label.length, true);
    const body = new Uint8Array(common.buffer);
    chunks.push(Uint8Array.of(0x50, 0x4b, 3, 4), body, label, data);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), body, new Uint8Array(tail.buffer), label);
    at += 30 + label.length + data.length;
  }
  const size = index.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let to = 0;
  for (const c of [...chunks, ...index, new Uint8Array(end.buffer)]) { out.set(c, to); to += c.length; }
  return out;
}

// The database library is only fetched when someone exports. It has to load as an ordinary script.
let library = null;
function loadLibrary() {
  library ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/sql-wasm.js', import.meta.url).href;
    script.onload = () => resolve(globalThis.initSqlJs({ locateFile: (file) => new URL(`../vendor/${file}`, import.meta.url).href }));
    script.onerror = () => { library = null; reject(new Error('The database library did not load')); };
    document.head.append(script);
  });
  return library;
}

export async function makeDeckFile(cards, now = Date.now()) {
  const database = await buildDatabase(await loadLibrary(), cards, now);
  return zip([['collection.anki2', database], ['media', new TextEncoder().encode('{}')]]);
}
