// Editing notes right where they are. Every line can be tapped and typed in.
import { h } from '../dom.js';
import { bare, rich } from './ui.js';

const line = (tag, text, hint, { cls = '', plain = false } = {}) => h(tag, { class: `line ${cls}`, contenteditable: 'true', role: 'textbox', 'aria-label': hint, 'data-hint': hint, 'data-plain': plain }, text ? rich(text) : null);

function caret(el, end = false) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(!end);
  el.focus();
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

// Reads a line back as text, with ** around the bold words.
function textOf(el) {
  if (!el) return '';
  const runs = [];
  const walk = (node, bold) => {
    if (node.nodeType === 3) runs.push([node.data.replace(/[\s\u00a0]+/g, ' '), bold]);
    else if (node.nodeName === 'BR') runs.push(['\n', false]);
    else {
      if (/^(DIV|P|LI)$/.test(node.nodeName)) runs.push(['\n', false]);
      const heavy = bold || /^(B|STRONG)$/.test(node.nodeName) || Number(node.style?.fontWeight) >= 600 || node.style?.fontWeight === 'bold';
      node.childNodes.forEach((n) => walk(n, heavy));
    }
  };
  el.childNodes.forEach((n) => walk(n, false));
  if ('plain' in el.dataset) return runs.map(([t]) => t).join('');
  const joined = [];
  for (const [t, bold] of runs) { if (joined.length && joined.at(-1)[1] === bold) joined.at(-1)[0] += t; else joined.push([t, bold]); }
  return joined.map(([t, bold]) => (bold && t.trim() ? t.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1**$2**$3') : t)).join('');
}
const one = (el) => textOf(el).replace(/\s*\n\s*/g, ' ');
const many = (box, sel) => [...box.querySelectorAll(sel)].flatMap((el) => textOf(el).split('\n'));

// onChange is called after any typing, onDone when they finish, onRemove to go back to the original or delete.
export function noteEditor(section, { onChange, onDone, onRemove }) {
  const own = section.kind === 'own';
  const adder = (label, make) => h('button', { class: 'text-button add', type: 'button', onclick: () => { const [node, focus] = make(); caret(focus || node); onChange(); } }, label);

  function part(p) {
    const box = h('section', { class: 'note-part' }, p.title !== undefined && line('h3', p.title, 'Heading', { plain: true }));
    for (const [kind, tag] of [['points', 'ul'], ['steps', 'ol']]) {
      if (!p[kind]) continue;
      const items = h(tag, { class: kind }, p[kind].map((x) => line('li', x, 'Write a line')));
      box.append(items, adder('Add a line', () => { const li = line('li', '', 'Write a line'); items.append(li); return [li]; }));
    }
    if (p.table) {
      const { head, rows } = p.table;
      const row = (cells) => h('tr', {}, cells.map((x, i) => h(i ? 'td' : 'th', { 'data-label': i ? bare(head[i]) : undefined }, line('span', x, head[i] || 'Write here'))));
      const body = h('tbody', {}, rows.map(row));
      box.append(h('div', { class: `table-box${head.length > 2 ? ' wide' : ''}`, 'data-lists': p.table.lists ? '' : undefined }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, line('span', x, 'Column', { plain: true }))))), body)),
        adder('Add a row', () => { const tr = row(head.map(() => '')); body.append(tr); return [tr, tr.querySelector('.line')]; }));
    }
    if (p.remember !== undefined) box.append(h('p', { class: 'remember' }, h('strong', {}, 'Remember: '), line('span', p.remember, 'Write a tip')));
    return box;
  }

  const parts = h('div', {}, section.parts.length ? section.parts.map(part) : part({ points: [''] }));
  const bold = h('button', { class: 'bar-button bold', type: 'button', 'aria-label': 'Bold', title: 'Bold', onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault(), onclick: () => {
    const at = document.activeElement?.closest('.line');
    if (at && !('plain' in at.dataset)) document.execCommand('bold');
  } }, 'B');
  const said = h('p', { class: 'form-message', role: 'status' });
  const remove = h('div', { class: 'remove' });
  const ask = () => remove.replaceChildren(h('button', { class: 'text-button', type: 'button', onclick: () => {
    remove.replaceChildren(h('span', {}, own ? 'Delete this section?' : 'Lose your changes to this section?'),
      h('button', { class: 'text-button', type: 'button', onclick: onRemove }, own ? 'Yes, delete it' : 'Yes, go back'), h('button', { class: 'text-button', type: 'button', onclick: ask }, 'Keep mine'));
    remove.querySelector('button').focus();
  } }, own ? 'Delete this section' : 'Go back to the original'));
  ask();

  const el = h('section', { class: 'sheet lecture editing', 'data-key': section.key, tabindex: '-1', 'aria-label': `Editing ${section.name}` },
    h('div', { class: 'edit-bar' }, h('p', {}, 'Tap any line to change it'), bold, h('button', { class: 'bar-button done', type: 'button', onclick: onDone }, 'Done')),
    line('h2', section.name, 'Name', { plain: true }), parts,
    h('div', { class: 'edit-foot' }, adder('Add a heading', () => { const box = part({ title: '', points: [''] }); parts.append(box); return [box, box.querySelector('h3')]; }), remove),
    h('p', { class: 'hint' }, 'Saves as you type. Clear a line to remove it.'), said);

  const lineAt = () => { const n = getSelection().anchorNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.line'); };
  const clean = (at) => { if (!at.textContent) at.replaceChildren(); };

  // Enter splits a line in two, and in a heading or table moves to the next box.
  function enter(at) {
    if (at.nodeName !== 'LI') { const all = [...el.querySelectorAll('.line')].filter((x) => x.offsetParent); const next = all[all.indexOf(at) + 1]; if (next) caret(next, true); return; }
    const sel = getSelection();
    if (!sel.rangeCount || !at.textContent) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.setEnd(at, at.childNodes.length);
    const next = line('li', '', 'Write a line');
    next.append(range.extractContents());
    at.after(next);
    clean(at); clean(next);
    caret(next);
  }
  // Backspace at the start of a line joins it to the one above.
  function join(at) {
    const sel = getSelection(), above = at.previousElementSibling;
    if (!above || !sel.isCollapsed || !sel.rangeCount) return false;
    const before = document.createRange();
    before.selectNodeContents(at);
    before.setEnd(sel.anchorNode, sel.anchorOffset);
    if (before.toString()) return false;
    const rest = [...at.childNodes];
    caret(above, true);
    const range = getSelection().getRangeAt(0).cloneRange();
    above.append(...rest);
    at.remove();
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    return true;
  }
  el.addEventListener('beforeinput', (e) => {
    const at = e.target.closest?.('.line');
    if (!at) return;
    const type = e.inputType;
    if (type === 'insertParagraph' || type === 'insertLineBreak') { e.preventDefault(); enter(at); onChange(); }
    else if (type === 'deleteContentBackward' && at.nodeName === 'LI' && join(at)) { e.preventDefault(); onChange(); }
    else if (type === 'insertFromDrop' || (type.startsWith('format') && (type !== 'formatBold' || 'plain' in at.dataset))) e.preventDefault();
  });
  el.addEventListener('input', (e) => { const at = e.target.closest?.('.line'); if (at) clean(at); onChange(); });
  // Pasted text comes in without its styling. Several lines become several points.
  el.addEventListener('paste', (e) => {
    const at = lineAt();
    if (!at) return;
    e.preventDefault();
    let lines = (e.clipboardData?.getData('text/plain') || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (lines.length > 1) lines = lines.map((x) => x.replace(/^(?:[•·▪◦*-]|\d{1,2}[.)])\s+/, ''));
    if (at.nodeName !== 'LI') lines = [lines.join(' ')];
    lines.forEach((text, i) => { if (i) enter(lineAt()); if (text) document.execCommand('insertText', false, text); });
    onChange();
  });

  return { el, said,
    focus() { const first = own && parts.querySelector('.line'); if (first && !first.textContent) caret(first); else el.focus({ preventScroll: true }); },
    collect: () => ({ name: one(el.querySelector('h2')), parts: [...parts.children].map((box) => ({
      title: one(box.querySelector('h3')), points: many(box, '.points > .line'), steps: many(box, '.steps > .line'),
      table: box.querySelector('table') ? { lists: Boolean(box.querySelector('[data-lists]')), head: [...box.querySelectorAll('thead .line')].map(one), rows: [...box.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('.line')].map(one)) } : undefined,
      remember: one(box.querySelector('.remember .line')) })) }) };
}
