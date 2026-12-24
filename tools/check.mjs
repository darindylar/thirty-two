// Checks every content file before it goes online: npm run check
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { slug } from '../js/notes.js';

const root = new URL('../content/', import.meta.url);
const problems = [];
const read = (path) => {
  try { return JSON.parse(readFileSync(new URL(path, root), 'utf8')); }
  catch (e) { problems.push(`${path}: ${e.code === 'ENOENT' ? 'file is missing' : `not valid JSON (${e.message})`}`); return null; }
};
const text = (v) => typeof v === 'string' && v.trim().length > 0;
const seen = new Map();
const total = { topics: 0, lectures: 0, questions: 0, cards: 0 };
function unique(id, where) {
  if (!text(id) || !/^[a-z0-9-]+$/.test(id)) problems.push(`${where}: id "${id}" should be lower-case letters, numbers and dashes`);
  else if (seen.has(id)) problems.push(`${where}: id "${id}" is already used in ${seen.get(id)}`);
  else seen.set(id, where);
}

const site = read('site.json');
for (const { year, open, semesters } of site?.years || []) {
  if (open && !semesters.some((x) => x.open)) problems.push(`Year ${year} is open but has no open semester`);
  for (const semester of semesters) {
    const codes = [...semester.upper, ...semester.lower];
    if (open && semester.open && !codes.length) problems.push(`Year ${year} semester ${semester.semester} is open but lists no modules`);
    if (open && semester.open && ![semester.mock, semester.moduleMock].every((x) => x?.questions > 0 && x?.minutes > 0)) problems.push(`Year ${year} semester ${semester.semester} needs "mock" and "moduleMock", each with questions and minutes`);
    for (const e of semester.exams || []) if (!text(e.name) || !e.lines?.length || !e.lines.every(text)) problems.push(`Year ${year} semester ${semester.semester}: every exam needs a name and lines`);
    for (const code of codes) {
      const path = `year${year}/semester${semester.semester}/${code}.json`;
      const m = read(path);
      if (!m) continue;
      if (m.code !== code) problems.push(`${path}: "code" should be "${code}"`);
      if (!text(m.name) || !(m.credits > 0)) problems.push(`${path}: needs a name and credits`);
      if (!['blue', 'green', 'yellow', 'orange', 'teal', 'red'].includes(m.colour)) problems.push(`${path}: colour "${m.colour}" isn't one the site has`);
      for (const t of m.topics || []) {
        const at = `${path}, ${t.id}`;
        total.topics++;
        unique(t.id, at);
        if (!text(t.name) || !(t.lectures?.length || (t.notes?.length && t.notes.every(text)))) problems.push(`${at}: needs a name, and lectures or notes`);
        const lectureIds = (t.lectures || []).map((l) => l.id);
        for (const x of [...t.cards, ...t.questions]) if (lectureIds.length && !lectureIds.includes(x.l)) problems.push(`${at}: ${x.id} belongs to lecture "${x.l}", which isn't in this topic`);
        for (const l of t.lectures || []) {
          total.lectures++;
          unique(l.id, at);
          if (!text(l.name) || !l.parts?.length) { problems.push(`${at}: every lecture needs a name and parts`); continue; }
          const headings = l.parts.map((p) => slug(p.title || ''));
          for (const [i, x] of headings.entries()) if (!x || headings.indexOf(x) !== i) problems.push(`${at}: "${l.name}" needs a different heading on every part (part ${i + 1})`);
          for (const p of l.parts) {
            const where = `${at}: "${l.name}"`, { head, rows, lists } = p.table || {};
            const lines = [...(p.points || []), ...(p.steps || []), ...(p.remember === undefined ? [] : [p.remember]), ...(head || []).slice(lists ? 0 : 1), ...(rows || []).map((x) => x.join('')), ...(rows || []).map((x) => (lists ? 'any' : x[0]))];
            for (const k of Object.keys(p)) if (!['title', 'points', 'steps', 'table', 'remember'].includes(k)) problems.push(`${where} has a part with "${k}", which the site doesn't show`);
            if (!lines.length || !lines.every(text)) problems.push(`${where} has an empty part or line`);
            if ([...lines, ...(rows || []).flat()].some((x) => text(x) && x.split('**').length % 2 === 0)) problems.push(`${where} has a ** that isn't closed`);
            if (p.table && (!head?.length || !rows?.length || rows.some((r) => r.length !== head.length))) problems.push(`${where} has a table with uneven columns`);
          }
        }
        for (const c of t.cards) { total.cards++; unique(c.id, at); if (!text(c.f) || !text(c.b)) problems.push(`${at}: card ${c.id} has an empty side`); }
        for (const q of t.questions) {
          total.questions++; unique(q.id, at);
          if (!text(q.q) || !text(q.a) || !text(q.why)) problems.push(`${at}: question ${q.id} needs a question, an answer and a reason`);
          if (q.x?.length !== 4 || !q.x.every(text)) problems.push(`${at}: question ${q.id} needs exactly 4 wrong answers`);
          if (new Set([q.a, ...(q.x || [])]).size !== 1 + (q.x?.length || 0)) problems.push(`${at}: question ${q.id} repeats an answer`);
        }
      }
      // Every page of notes has to be found when sorting by lecture.
      const pages = (m.topics || []).flatMap((t) => (t.lectures || []).map((l) => l.id)), listed = new Set();
      if (open && semester.open && !m.series?.length) problems.push(`${path}: needs "series", the uni's own lectures`);
      for (const one of m.series || []) {
        const at = `${path}, series ${one.id}`;
        unique(one.id, at);
        if (!text(one.name) || !one.lectures?.length) problems.push(`${at}: needs a name and lectures`);
        for (const x of one.lectures || []) {
          unique(x.id, at);
          if (!text(x.name) || (x.label !== undefined && !text(x.label)) || !x.from?.length) problems.push(`${at}: "${x.name}" needs a name and the notes it covers ("from")`);
          for (const id of x.from || []) { listed.add(id); if (!pages.includes(id)) problems.push(`${at}: "${x.name}" points at notes "${id}", which don't exist`); }
        }
      }
      if (m.series?.length) for (const id of pages) if (!listed.has(id)) problems.push(`${path}: notes "${id}" aren't in any series`);
    }
  }
}
const start = site?.years.find((y) => y.year === site.start.year);
if (!start?.open || !start.semesters.find((x) => x.semester === site.start.semester)?.open) problems.push('site.json: "start" points at a year or semester that is locked');
if (!existsSync(new URL('site.json', root))) problems.push('site.json is missing');

// Every script has to be in sw.js (to open offline) and in index.html (to load quickly).
const at = (path) => new URL(`../${path}`, import.meta.url), page = readFileSync(at('index.html'), 'utf8'), worker = readFileSync(at('sw.js'), 'utf8');
for (const [folder, line] of [['js/', /\[([^\]]*)\]\.map\(\(f\) => `js\/\$/], ['js/views/', /\[([^\]]*)\]\.map\(\(f\) => `js\/views/]]) {
  const kept = worker.match(line)[1];
  for (const f of readdirSync(at(folder)).filter((x) => x.endsWith('.js'))) {
    if (!kept.includes(`'${f.slice(0, -3)}'`)) problems.push(`sw.js doesn't list ${folder}${f}`);
    if (f !== 'apkg.js' && !page.includes(`"${folder}${f}"`)) problems.push(`index.html doesn't list ${folder}${f}`);
  }
}

if (problems.length) { console.error(`${problems.length} to fix:\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`Content is fine: ${total.topics} topics, ${total.lectures} lectures of notes, ${total.questions} questions, ${total.cards} cards.`);
