# Thirty-two

A dentistry revision site. Every tooth is a topic.

Run it with `npm start`, then open http://localhost:4173.

## Changing the content

Each module is one file: `content/year1/semester1/1252.json`. It has a `code`, `name`, `credits`, `colour` a list of `topics` and a list of `series`. Every topic is a tooth. Inside a topic:

- `lectures`: the notes. Each lecture has an `id`, a `name` and `parts`. A part can have a `title`, then any of `points` (a list), `steps` (a numbered list), `table` (`head` and `rows`) and `remember` (one tip). The first part is always "The key points". Put `**` around a key term to make it bold. The student can change the notes on the site. Their changes are kept in their account, never in these files.
- `cards`: flashcards. `f` is the front, `b` is the back and `l` is the lecture they belong to. `"k": 1` makes it a key card, which is shown before the others.
- `questions`: `q` is the question, `a` the right answer, `x` the four wrong ones, `why` the reason and `l` the lecture. The site shuffles the answers.

`series` is the uni's own lectures, for "Sort by: Lecture" on Notes, Questions and Cards. Each series has an `id`, a `name` (like Anatomy) and `lectures`. Each of those has an `id`, a `name`, a `label` (like "Lecture 2", only when the uni gives a number) and `from`, the ids of the notes it covers. Every page of notes must be in at least one.

The dates and rules of the real exams are in `content/site.json`.

Rules to keep:

- Never change or reuse an `id` once the site is in use. Progress and changed notes are saved against it.
- Never put lecture slides or past papers in this folder. It will be public.

Run `npm run check` after every change. It finds missing answers, repeated ids and broken files.

## New cards a day

Each module gives 50 new cards a day, key cards first. The student can pick another number in Settings or write their own (1 to 500), or press "Learn 20 more" at the end of a deck. The 50 is `NEW_PER_DAY` in `js/anki.js`.

## Exams, search and the log

- Settings holds any number of exams, each with a date and a name. Home counts down to the next one and Progress lists them all. They are saved as `settings.exams`.
- Notes, Cards and Questions each have a search box. The searching is `searchItems` in `js/notes.js`, and the box is `finder` in `js/views/ui.js`.
- Progress has two pages: Overview (`js/views/progress.js`) and My log (`js/views/log.js`), where the student writes down study time, marks, practicals and things to do. The log is saved with their own cards, in `data/mine`.

## The timer, games, brain dump and their own questions

- Focus timer: `js/views/timer.js` (what it looks like) and `js/focus.js` (its sums). It floats on every page. The hourglass at the top opens it, and brings it back when it's hidden. The time runs on the device, and each device adds one line a day to My log, `focus-<day>-<device>`.
- Games: `js/games.js` makes "Put it in order", "Fill in the table" and "Matching pairs" out of the notes' own steps and tables, so there's nothing extra to write. A steps list needs clear steps in a fixed order. A few lists that aren't in one are named in `NO_ORDER`. The pages are in `js/views/play.js`.
- Brain dump: `js/views/dump.js`. They write what they remember, then tick it off against the lecture's key points and headings. The latest one for each lecture is kept.
- Questions they write or delete: `js/views/own.js`. Both are kept in their account in `data/mine`, and `tailor` in `js/logic.js` adds them or leaves them out everywhere. Mocks only use the site's own questions.

Each table in the notes needs its own part. Two tables in a row without a heading between them become one, which spoils the notes and the games.

## Opening a new semester or year

1. Make the folder, for example `content/year1/semester2/`, with one file per module. Copy an existing one to start. `colour` can be blue, green, yellow, orange, teal or red.
2. In `content/site.json`, list the module codes under `upper` and `lower` (the two arches) for that semester, and set `"open": true`. For a new year, set the year to open as well.
3. To make it the one the site opens on, change `start` in the same file.
4. Run `npm run check`.

Any number of topics works. Old years stay open and keep their progress.

## Saving and syncing

- Nothing opens until someone signs in, and everything saves to their account. A change is held on the device only until the account confirms it. Once signed in, the site also works offline.
- Each day's totals are added up in the account, so work on two devices at once all counts.
- `js/cloud.js` lists what is saved where. Progress is split up by lecture, so nothing gets too big.
- `js/firebase-config.js`: which Firebase project to use. These values are public by design.
- `firestore.rules`: only the owner of each account can read or change its data. After changing it, run `npx firebase-tools deploy --only firestore`.

## Putting changes online

The site is on GitHub Pages. Commit and push to `main`, and the live site updates by itself in a minute or two. Raise the number in `CACHE` at the top of `sw.js` with every update. That makes pages that are already open move to the new version by themselves, and it keeps new files for offline use.

## Tests

- `npm test`: content, flashcard timing and mock rules.
- The browser tests need the site on port 4173 (`node tools/serve.mjs 4173`) and the local test database (`npx firebase-tools emulators:start --only auth,firestore --project demo-thirty-two`). They make practice accounts there and never touch the real project.
  - `node tests/pages.mjs <folder>`: layouts, with screenshots.
  - `node tests/flows.mjs <folder>`: every feature. It also saves `one.apkg` and `two.apkg`.
  - `node tests/practise.mjs`: the timer, the games, the brain dump, and deleting and writing questions.
  - `node tests/games.mjs`: plays every game with every lecture to the end.
  - `node tests/sync.mjs`: signing in, two devices, offline and privacy rules.
  - Run `pages` and `games` one after the other. Together they can be too much for the test database.
- `node tests/update.mjs`: an update reaches a browser that still holds the old version. It needs neither the site nor the test database running.
- `python tests/anki-import.py one.apkg two.apkg` with `EXTRA=1` set: opens the decks with Anki's own code (needs `pip install anki`).

## Colours and other choices

Settings has a "Make it yours" section: colour, light or dark, background, what the tooth wears, text size and animations. The lists are in `js/look.js` and the colours in `css/themes.css`. To add a colour, copy a light and a dark line there, add its name to the list, then run `npm test`, which checks the text stays readable.
