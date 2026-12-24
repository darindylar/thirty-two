# Opens a deck made by the site with Anki's own code (pip install anki):
#   python tests/anki-import.py deck.apkg [newer-deck.apkg]
import os, sys, tempfile
from anki.collection import Collection, ImportAnkiPackageOptions, ImportAnkiPackageRequest

col = Collection(os.path.join(tempfile.mkdtemp(), "test.anki2"))
def load(path):
    col.import_anki_package(ImportAnkiPackageRequest(package_path=path, options=ImportAnkiPackageOptions(merge_notetypes=True)))
    return col.card_count()

first = load(sys.argv[1])
decks = [d.name for d in col.decks.all_names_and_ids() if d.name != "Default"]
print(f"{first} cards in {len(decks)} decks"); print("\n".join(decks[:4]))
card = col.get_card(col.find_cards("")[0])
print("front:", card.question().split("</style>")[-1]); print("back:", card.answer().split('id="answer">')[-1])
assert first > 0 and all(c.type == 0 for c in map(col.get_card, col.find_cards(""))), "cards should arrive as new"
# Study one in Anki, then import again: nothing doubles and that card keeps its progress.
col.decks.select(col.decks.id("Thirty-two")); studied = col.sched.getCard(); studied.start_timer(); col.sched.answerCard(studied, 4)
before = col.get_card(studied.id).ivl
again = load(sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
print(f"after importing again: {again} cards")
assert col.get_card(studied.id).ivl == before > 0, "progress in Anki should be kept"
assert again == first + int(os.environ.get("EXTRA", 0)), "importing again should only add new cards"
problems = col.fix_integrity(); assert problems[1], problems
print("Anki's own database check: fine"); col.close()
