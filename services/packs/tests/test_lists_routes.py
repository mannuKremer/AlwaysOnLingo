"""Lists over HTTP: saving a conversation's list, My lists, rename, the Lock Screen, delete, and who may.
Everything is kept in memory; the same fakes as the chat's route tests."""

# The `chat` fixture is imported from the chat's route tests, and pytest passes it to each test by its
# name; ruff sees that parameter as a second `chat`.
# ruff: noqa: F811

import pytest
from test_chat import BOSS, MEETING, OFFICE, SALARY, answer
from test_chat_routes import DANA, MANNU, chat, start  # noqa: F401

from packs.access import Caller


def conversation_with(client, as_, *words, title=None) -> str:
    """A new conversation of Mannu's whose list holds these words."""
    as_(MANNU, answer("Words", add=list(words), title=title))
    return start(client).json()["conversation_id"]


def save(client, conversation_id: str):
    return client.post("/lists", json={"conversation_id": conversation_id})


def test_saving_a_conversation_makes_a_pack_with_its_words(chat):
    client, as_, store, _ = chat
    conversation_id = conversation_with(client, as_, OFFICE, BOSS, title="First week at work")

    saved = save(client, conversation_id)
    assert saved.status_code == 201
    saved = saved.json()
    assert saved["title"] == "First week at work"  # the conversation's title
    assert (saved["target"], saved["helper"], saved["conversation_id"]) == ("ru", "he", conversation_id)
    assert [(w["word"], w["verified"]) for w in saved["words"]] == [("офис", True), ("начальник", False)]
    assert saved["word_count"] == 2 and saved["on_lock_screen"] is False
    assert store.used == 1  # saving is free: only the chat message counted


def test_without_a_title_the_pack_is_named_after_its_first_words(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE, BOSS, SALARY, MEETING)
    assert save(client, conversation_id).json()["title"] == "офис, начальник, зарплата"


def test_saving_again_replaces_the_words_and_keeps_the_rest(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE, BOSS)
    first = save(client, conversation_id).json()
    client.patch(f"/lists/{first['id']}", json={"title": "Mine", "on_lock_screen": True})

    as_(MANNU, answer("Swapped", remove=["начальник"], add=[SALARY]))
    client.post(f"/conversations/{conversation_id}/messages", json={"text": "money instead"})
    again = save(client, conversation_id)

    assert again.status_code == 200  # the same list, saved again
    saved = again.json()
    assert saved["id"] == first["id"]
    assert [w["word"] for w in saved["words"]] == ["офис", "зарплата"]
    assert (saved["title"], saved["on_lock_screen"]) == ("Mine", True)


def test_the_conversation_says_whether_its_list_is_saved_and_current(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE)

    def saved_list():
        return client.get(f"/conversations/{conversation_id}").json()["saved_list"]

    assert saved_list() is None
    list_id = save(client, conversation_id).json()["id"]
    assert saved_list() == {"id": list_id, "up_to_date": True}

    as_(MANNU, answer("One more", add=[BOSS]))
    client.post(f"/conversations/{conversation_id}/messages", json={"text": "and the boss"})
    assert saved_list() == {"id": list_id, "up_to_date": False}

    save(client, conversation_id)
    assert saved_list() == {"id": list_id, "up_to_date": True}


def test_an_empty_list_cannot_be_saved(chat):
    client, as_, *_ = chat
    as_(MANNU, answer("What situation?"))  # a question back: no words
    conversation_id = start(client, "hello").json()["conversation_id"]
    assert save(client, conversation_id).status_code == 422


def test_my_lists_shows_my_packs_newest_first_with_a_preview(chat):
    client, as_, *_ = chat
    older = save(client, conversation_with(client, as_, OFFICE, title="Older")).json()
    words = [OFFICE, BOSS, SALARY, MEETING]
    newer = save(client, conversation_with(client, as_, *words, title="Newer")).json()

    as_(DANA, answer("Hers", add=[OFFICE]))
    save(client, start(client).json()["conversation_id"])  # Dana's own list

    as_(MANNU)
    listed = client.get("/lists").json()
    assert [p["id"] for p in listed] == [newer["id"], older["id"]]
    assert listed[0]["word_count"] == 4
    assert listed[0]["preview"][:2] == [
        {"word": "офис", "translation": "משרד"},
        {"word": "начальник", "translation": "בוס"},
    ]
    assert "words" not in listed[0]  # a card needs only the preview


def test_one_pack_at_a_time_is_on_the_lock_screen(chat):
    client, as_, *_ = chat
    cafe = save(client, conversation_with(client, as_, OFFICE)).json()["id"]
    doctor = save(client, conversation_with(client, as_, BOSS)).json()["id"]

    def on_lock_screen():
        return {p["id"] for p in client.get("/lists").json() if p["on_lock_screen"]}

    client.patch(f"/lists/{cafe}", json={"on_lock_screen": True})
    assert on_lock_screen() == {cafe}
    moved = client.patch(f"/lists/{doctor}", json={"on_lock_screen": True})
    assert moved.json()["on_lock_screen"] is True
    assert on_lock_screen() == {doctor}
    client.patch(f"/lists/{doctor}", json={"on_lock_screen": False})
    assert on_lock_screen() == set()


def test_the_phone_gets_the_list_on_the_lock_screen_with_every_word(chat):
    client, as_, *_ = chat
    assert client.get("/lists/lock-screen").status_code == 204  # none yet: the phone keeps the catalog
    cafe = save(client, conversation_with(client, as_, OFFICE, BOSS, title="Office")).json()["id"]
    save(client, conversation_with(client, as_, SALARY))
    assert client.get("/lists/lock-screen").status_code == 204  # saved is not on the Lock Screen

    client.patch(f"/lists/{cafe}", json={"on_lock_screen": True})
    shown = client.get("/lists/lock-screen")
    assert shown.status_code == 200
    assert (shown.json()["id"], shown.json()["title"]) == (cafe, "Office")
    assert [w["word"] for w in shown.json()["words"]] == ["офис", "начальник"]

    client.patch(f"/lists/{cafe}", json={"on_lock_screen": False})
    assert client.get("/lists/lock-screen").status_code == 204


def test_only_my_own_list_reaches_my_lock_screen(chat):
    client, as_, *_ = chat
    mine = save(client, conversation_with(client, as_, OFFICE)).json()["id"]
    client.patch(f"/lists/{mine}", json={"on_lock_screen": True})
    as_(DANA)
    assert client.get("/lists/lock-screen").status_code == 204
    as_(Caller("app:ios", 100))  # the shared key is every phone at once: no list is anyone's
    assert client.get("/lists/lock-screen").status_code == 403


def test_rename_trims_and_refuses_an_empty_title(chat):
    client, as_, *_ = chat
    list_id = save(client, conversation_with(client, as_, OFFICE)).json()["id"]
    assert client.patch(f"/lists/{list_id}", json={"title": "  Café  "}).json()["title"] == "Café"
    assert client.patch(f"/lists/{list_id}", json={"title": "   "}).status_code == 422
    assert client.get(f"/lists/{list_id}").json()["title"] == "Café"


def test_deleting_a_pack_keeps_its_conversation(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE)
    list_id = save(client, conversation_id).json()["id"]

    assert client.delete(f"/lists/{list_id}").status_code == 204
    assert client.get(f"/lists/{list_id}").status_code == 404
    assert client.get(f"/conversations/{conversation_id}").json()["saved_list"] is None


def test_deleting_a_conversation_keeps_its_pack(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE)
    list_id = save(client, conversation_id).json()["id"]

    assert client.delete(f"/conversations/{conversation_id}").status_code == 204
    saved = client.get(f"/lists/{list_id}").json()
    assert saved["conversation_id"] is None
    assert [w["word"] for w in saved["words"]] == ["офис"]


def test_someone_elses_pack_or_conversation_is_not_found(chat):
    client, as_, *_ = chat
    conversation_id = conversation_with(client, as_, OFFICE)
    list_id = save(client, conversation_id).json()["id"]

    as_(DANA)
    assert client.get(f"/lists/{list_id}").status_code == 404
    assert client.patch(f"/lists/{list_id}", json={"on_lock_screen": True}).status_code == 404
    assert client.delete(f"/lists/{list_id}").status_code == 404
    assert save(client, conversation_id).status_code == 404
    assert client.get("/lists").json() == []

    as_(MANNU)
    assert client.get(f"/lists/{list_id}").json()["on_lock_screen"] is False  # nothing changed


@pytest.mark.parametrize("list_id", ["not-a-uuid", "00000000-0000-4000-8000-000000000000"])
def test_an_unknown_pack_is_not_found(chat, list_id):
    client, *_ = chat
    assert client.get(f"/lists/{list_id}").status_code == 404


def test_the_iphone_key_has_no_packs_yet(chat):
    client, as_, *_ = chat
    as_(Caller("app:ios", 100))
    assert client.get("/lists").status_code == 403
