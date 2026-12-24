// Flashcard scheduling that follows Anki's classic rules (SM-2) and its default settings.
// Pure functions: no page, no network. Tested in tests/anki.test.js.

export const DAY = 86400000;
const MIN = 60000;
const LEARN_STEPS = [1, 10];   // minutes
const RELEARN_STEPS = [10];
const GRADUATE = 1, EASY_GRADUATE = 4; // days
const LEARN_AHEAD = 20 * MIN;
export const NEW_PER_DAY = 50; // For each module.
export const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;

// A new day starts at 4am, as in Anki, so late-night revision counts for that evening.
const shifted = (now) => new Date(now - 4 * 3600000);
export function dayNumber(now) {
  const d = shifted(now);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}
export function dayKey(now) { return new Date(dayNumber(now) * DAY).toISOString().slice(0, 10); }

export const newCard = (at = 0) => ({ s: 'new', step: 0, due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, at });
const known = (card) => (card?.s ? card : newCard());

// s is new, learn, relearn or review. "due" is a time while learning, and a day number for reviews.
export function answer(old, rating, now) {
  const card = { ...known(old), at: now };
  card.reps += 1;
  if (card.s === 'review') return answerReview(card, rating, now);

  const again = card.s === 'relearn';
  const steps = again ? RELEARN_STEPS : LEARN_STEPS;
  if (card.s === 'new') { card.s = 'learn'; card.step = 0; }
  const wait = (mins) => { card.due = now + mins * MIN; return card; };
  const graduate = (days) => { card.s = 'review'; card.step = 0; card.ivl = days; card.due = dayNumber(now) + days; return card; };

  if (rating === AGAIN) { card.step = 0; return wait(steps[0]); }
  if (rating === HARD) {
    if (card.step === 0) return wait(steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[0] * 1.5);
    return wait(steps[card.step]);
  }
  if (rating === EASY) return graduate(again ? card.ivl + 1 : EASY_GRADUATE);
  if (card.step + 1 < steps.length) { card.step += 1; return wait(steps[card.step]); }
  return graduate(again ? Math.max(1, card.ivl) : GRADUATE);
}

function answerReview(card, rating, now) {
  const today = dayNumber(now);
  const late = Math.max(0, today - card.due);
  const { ivl, ease } = card;
  if (rating === AGAIN) {
    return { ...card, s: 'relearn', step: 0, ivl: 1, ease: Math.max(1.3, ease - 0.2), lapses: card.lapses + 1, due: now + RELEARN_STEPS[0] * MIN };
  }
  const hard = Math.max(ivl + 1, Math.round(ivl * 1.2));
  const good = Math.max(hard + 1, Math.round((ivl + late / 2) * ease));
  const easy = Math.max(good + 1, Math.round((ivl + late) * ease * 1.3));
  const days = Math.min(36500, { [HARD]: hard, [GOOD]: good, [EASY]: easy }[rating]);
  const newEase = Math.max(1.3, ease + { [HARD]: -0.15, [GOOD]: 0, [EASY]: 0.15 }[rating]);
  return { ...card, ivl: days, ease: Math.round(newEase * 100) / 100, due: today + days };
}

// The wait shown above each button, for example "<10m" or "4d".
export function waitText(old, rating, now) {
  const next = answer(old, rating, now);
  if (next.s !== 'review') return `<${Math.round((next.due - now) / MIN)}m`;
  if (next.ivl < 30) return `${next.ivl}d`;
  if (next.ivl < 365) return `${Math.round(next.ivl / 3) / 10}mo`;
  return `${Math.round(next.ivl / 36.5) / 10}y`;
}

// Which daily limit a card counts towards: its module's, or the one for cards the student wrote.
export const groupOf = (card) => card.m || 'mine';

// Splits cards the way Anki's deck list does. newLeft is how many new cards are allowed: one number, or a function that gives it for each group.
export function sortDeck(cards, states, now, newLeft) {
  const today = dayNumber(now);
  const out = { fresh: [], learning: [], review: [], later: [] };
  for (const card of cards) {
    const state = known(states[card.id]);
    if (state.s === 'new') out.fresh.push(card);
    else if (state.s !== 'review') out.learning.push(card);
    else if (state.due <= today) out.review.push(card);
    else out.later.push(card);
  }
  const each = typeof newLeft === 'function', room = {};
  const allowed = new Set(out.fresh.filter((card) => {
    const group = each ? groupOf(card) : 'all';
    room[group] ??= each ? newLeft(group) : newLeft;
    return room[group]-- > 0;
  }));
  out.held = out.fresh.filter((card) => !allowed.has(card)); // New cards that have to wait.
  out.fresh = out.fresh.filter((card) => allowed.has(card));
  out.learning.sort((a, b) => states[a.id].due - states[b.id].due);
  out.review.sort((a, b) => states[a.id].due - states[b.id].due);
  return out;
}

export const counts = (deck) => ({ fresh: deck.fresh.length, learning: deck.learning.length, review: deck.review.length });

// The next card to show: learning cards that are ready, then new cards spread among the reviews.
export function nextCard(deck, states, now, turn = 0) {
  const { fresh, learning, review } = deck;
  if (learning.length && states[learning[0].id].due <= now) return learning[0];
  if (fresh.length || review.length) {
    const every = fresh.length ? Math.ceil((fresh.length + review.length) / fresh.length) : 0;
    if (fresh.length && (!review.length || turn % every === every - 1)) return fresh[0];
    return review[0];
  }
  if (learning.length && states[learning[0].id].due <= now + LEARN_AHEAD) return learning[0];
  return null;
}
