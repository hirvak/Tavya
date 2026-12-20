
"""Initial Notes and Tags API integration tests (Phase 8.1.3 Batch 1)."""

from app.models.note import Note
from app.models.recording import Recording


def _create_test_recording(db_session, user_id, tmp_path, filename):
    """Create an isolated recording for note association tests."""
    audio_file = tmp_path / filename
    audio_file.write_bytes(b"test audio content")

    recording = Recording(
        user_id=user_id,
        title="Test Recording",
        file_path=str(audio_file),
        duration=1.0,
        source="uploaded",
    )

    db_session.add(recording)
    db_session.commit()
    db_session.refresh(recording)

    return recording


def test_n1_create_note_and_verify_defaults(client, authenticated_user):
    user, headers = authenticated_user

    full_resp = client.post(
        "/notes/",
        json={"title": "Sprint Kickoff", "content": "Outline Phase 8 goals."},
        headers=headers,
    )
    assert full_resp.status_code == 201
    full_note = full_resp.json()
    assert isinstance(full_note["id"], int)
    assert full_note["user_id"] == user["id"]
    assert full_note["recording_id"] is None
    assert full_note["title"] == "Sprint Kickoff"
    assert full_note["content"] == "Outline Phase 8 goals."
    assert full_note["is_favourite"] is False
    assert full_note["tags"] == []
    assert full_note["created_at"]
    assert full_note["updated_at"]

    minimal_resp = client.post(
        "/notes/",
        json={"title": "Title Only Note"},
        headers=headers,
    )
    assert minimal_resp.status_code == 201
    minimal_note = minimal_resp.json()
    assert minimal_note["title"] == "Title Only Note"
    assert minimal_note["content"] == ""
    assert minimal_note["recording_id"] is None
    assert minimal_note["is_favourite"] is False
    assert minimal_note["tags"] == []


def test_n2_create_note_with_valid_recording_association(
    client,
    db_session,
    authenticated_user,
    tmp_path,
):
    user, headers = authenticated_user

    recording = _create_test_recording(
        db_session,
        user_id=user["id"],
        tmp_path=tmp_path,
        filename="valid-recording.wav",
    )

    response = client.post(
        "/notes/",
        json={
            "title": "AI Generated Meeting Notes",
            "content": "Discussion points and action items.",
            "recording_id": recording.id,
        },
        headers=headers,
    )

    assert response.status_code == 201

    note_data = response.json()

    assert note_data["user_id"] == user["id"]
    assert note_data["recording_id"] == recording.id
    assert note_data["title"] == "AI Generated Meeting Notes"
    assert note_data["content"] == "Discussion points and action items."

    # Verify the recording association was persisted in the database.
    db_session.expire_all()

    persisted_note = db_session.query(Note).filter(
        Note.id == note_data["id"],
        Note.user_id == user["id"],
    ).one()

    assert persisted_note.recording_id == recording.id


def test_n3_create_note_rejects_nonexistent_recording(
    client,
    authenticated_user,
):
    _, headers = authenticated_user

    response = client.post(
        "/notes/",
        json={
            "title": "Invalid Recording Note",
            "content": "This should not be saved.",
            "recording_id": 999999999,
        },
        headers=headers,
    )

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Recording not found."
    }


def test_n4_create_note_rejects_another_users_recording(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    tmp_path,
):
    user_a, _ = authenticated_user
    _, headers_b = second_authenticated_user

    recording_a = _create_test_recording(
        db_session,
        user_id=user_a["id"],
        tmp_path=tmp_path,
        filename="user-a-recording.wav",
    )

    response = client.post(
        "/notes/",
        json={
            "title": "Unauthorized Recording Note",
            "content": "This must not be associated with another user's recording.",
            "recording_id": recording_a.id,
        },
        headers=headers_b,
    )

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Recording not found."
    }


def test_n5_partial_patch_update_and_favourite_toggle(client, authenticated_user):
    _, headers = authenticated_user

    create_resp = client.post(
        "/notes/",
        json={"title": "Draft Title", "content": "Original body text."},
        headers=headers,
    )
    assert create_resp.status_code == 201
    note_id = create_resp.json()["id"]

    fav_resp = client.patch(
        f"/notes/{note_id}",
        json={"is_favourite": True},
        headers=headers,
    )
    assert fav_resp.status_code == 200
    fav_note = fav_resp.json()
    assert fav_note["is_favourite"] is True
    assert fav_note["title"] == "Draft Title"
    assert fav_note["content"] == "Original body text."

    partial_resp = client.patch(
        f"/notes/{note_id}",
        json={"title": "Updated Title", "content": None},
        headers=headers,
    )
    assert partial_resp.status_code == 200
    partial_note = partial_resp.json()
    assert partial_note["title"] == "Updated Title"
    assert partial_note["content"] == "Original body text."
    assert partial_note["is_favourite"] is True

    body_resp = client.patch(
        f"/notes/{note_id}",
        json={"content": "Revised body text.", "is_favourite": False},
        headers=headers,
    )
    assert body_resp.status_code == 200
    final_note = body_resp.json()
    assert final_note["title"] == "Updated Title"
    assert final_note["content"] == "Revised body text."
    assert final_note["is_favourite"] is False


def test_n7_notes_keyword_search_and_favourite_filters(client, authenticated_user):
    _, headers = authenticated_user

    n1 = client.post(
        "/notes/",
        json={"title": "Architecture Plan", "content": "PostgreSQL schema details"},
        headers=headers,
    ).json()
    n2 = client.post(
        "/notes/",
        json={"title": "Shopping List", "content": "Need architecture magazine"},
        headers=headers,
    ).json()
    n3 = client.post(
        "/notes/",
        json={"title": "Daily Journal", "content": "Morning reflection"},
        headers=headers,
    ).json()

    assert client.patch(f"/notes/{n1['id']}", json={"is_favourite": True}, headers=headers).status_code == 200
    assert client.patch(f"/notes/{n3['id']}", json={"is_favourite": True}, headers=headers).status_code == 200

    search_resp = client.get("/notes/?q=ARCHITECTURE", headers=headers)
    assert search_resp.status_code == 200
    search_ids = {item["id"] for item in search_resp.json()}
    assert search_ids == {n1["id"], n2["id"]}

    fav_true_resp = client.get("/notes/?favourite=true", headers=headers)
    assert fav_true_resp.status_code == 200
    assert {item["id"] for item in fav_true_resp.json()} == {n1["id"], n3["id"]}

    fav_false_resp = client.get("/notes/?favourite=false", headers=headers)
    assert fav_false_resp.status_code == 200
    assert {item["id"] for item in fav_false_resp.json()} == {n2["id"]}

    combined_resp = client.get("/notes/?q=architecture&favourite=true", headers=headers)
    assert combined_resp.status_code == 200
    assert [item["id"] for item in combined_resp.json()] == [n1["id"]]


def test_n8_cross_user_note_ownership_restrictions(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    created = client.post(
        "/notes/",
        json={"title": "User A Private Note", "content": "Confidential content"},
        headers=headers_a,
    )
    assert created.status_code == 201
    note_a_id = created.json()["id"]

    list_b = client.get("/notes/", headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json() == []

    get_b = client.get(f"/notes/{note_a_id}", headers=headers_b)
    assert get_b.status_code == 404
    assert get_b.json() == {"detail": "Note not found"}

    patch_b = client.patch(
        f"/notes/{note_a_id}",
        json={"title": "Tampered", "is_favourite": True},
        headers=headers_b,
    )
    assert patch_b.status_code == 404
    assert patch_b.json() == {"detail": "Note not found"}

    delete_b = client.delete(f"/notes/{note_a_id}", headers=headers_b)
    assert delete_b.status_code == 404
    assert delete_b.json() == {"detail": "Note not found"}

    verify_a = client.get(f"/notes/{note_a_id}", headers=headers_a)
    assert verify_a.status_code == 200
    assert verify_a.json()["title"] == "User A Private Note"
    assert verify_a.json()["content"] == "Confidential content"
    assert verify_a.json()["is_favourite"] is False


def test_t1_create_and_list_tags_with_normalized_sorting(client, authenticated_user):
    user, headers = authenticated_user

    for raw_name in ("  Work  ", "alpha", "Urgent"):
        resp = client.post("/tags/", json={"name": raw_name}, headers=headers)
        assert resp.status_code == 201
        tag = resp.json()
        assert tag["user_id"] == user["id"]
        assert tag["name"] == raw_name.strip()
        assert tag["created_at"]

    list_resp = client.get("/tags/", headers=headers)
    assert list_resp.status_code == 200
    names = [tag["name"] for tag in list_resp.json()]
    assert names == ["alpha", "Urgent", "Work"]


def test_t3_duplicate_normalized_tag_names_and_user_isolation(
    client,
    authenticated_user,
    second_authenticated_user,
):
    user_a, headers_a = authenticated_user
    user_b, headers_b = second_authenticated_user

    # NFD decomposed 'café' normalizes to NFC 'café'
    nfd_resp = client.post("/tags/", json={"name": "cafe\u0301"}, headers=headers_a)
    assert nfd_resp.status_code == 201
    assert nfd_resp.json()["name"] == "caf\u00e9"
    assert nfd_resp.json()["user_id"] == user_a["id"]

    # Casefolded NFC duplicate for the same user must return 409
    dup_resp = client.post("/tags/", json={"name": "  CAF\u00c9  "}, headers=headers_a)
    assert dup_resp.status_code == 409
    assert dup_resp.json() == {"detail": "A tag with this name already exists."}

    # Independent user can create the same normalized tag name
    user_b_resp = client.post("/tags/", json={"name": "caf\u00e9"}, headers=headers_b)
    assert user_b_resp.status_code == 201
    assert user_b_resp.json()["user_id"] == user_b["id"]
    assert user_b_resp.json()["name"] == "caf\u00e9"


def test_t6_assign_replace_and_clear_note_tags(client, authenticated_user):
    _, headers = authenticated_user

    note_id = client.post(
        "/notes/",
        json={"title": "Tagged Note", "content": "Tag lifecycle"},
        headers=headers,
    ).json()["id"]

    t1 = client.post("/tags/", json={"name": "Work"}, headers=headers).json()
    t2 = client.post("/tags/", json={"name": "Urgent"}, headers=headers).json()
    t3 = client.post("/tags/", json={"name": "Research"}, headers=headers).json()

    assign_resp = client.put(
        f"/notes/{note_id}/tags",
        json={"tag_ids": [t1["id"], t2["id"]]},
        headers=headers,
    )
    assert assign_resp.status_code == 200
    assert {t["id"] for t in assign_resp.json()["tags"]} == {t1["id"], t2["id"]}

    replace_resp = client.put(
        f"/notes/{note_id}/tags",
        json={"tag_ids": [t3["id"]]},
        headers=headers,
    )
    assert replace_resp.status_code == 200
    assert [t["id"] for t in replace_resp.json()["tags"]] == [t3["id"]]

    clear_resp = client.put(
        f"/notes/{note_id}/tags",
        json={"tag_ids": []},
        headers=headers,
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["tags"] == []

    detail_resp = client.get(f"/notes/{note_id}", headers=headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["tags"] == []


def test_t8_cross_user_tag_crud_and_note_tag_assignment(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    note_a = client.post(
        "/notes/",
        json={"title": "Owner Note", "content": "Protected"},
        headers=headers_a,
    ).json()
    tag_a = client.post("/tags/", json={"name": "OwnerTag"}, headers=headers_a).json()
    client.put(f"/notes/{note_a['id']}/tags", json={"tag_ids": [tag_a["id"]]}, headers=headers_a)

    note_b = client.post(
        "/notes/",
        json={"title": "Other Note", "content": "Separate"},
        headers=headers_b,
    ).json()

    rename_b = client.patch(
        f"/tags/{tag_a['id']}",
        json={"name": "Hijacked"},
        headers=headers_b,
    )
    assert rename_b.status_code == 404
    assert rename_b.json() == {"detail": "Tag not found."}

    delete_b = client.delete(f"/tags/{tag_a['id']}", headers=headers_b)
    assert delete_b.status_code == 404
    assert delete_b.json() == {"detail": "Tag not found."}

    assign_foreign_note = client.put(
        f"/notes/{note_a['id']}/tags",
        json={"tag_ids": []},
        headers=headers_b,
    )
    assert assign_foreign_note.status_code == 404
    assert assign_foreign_note.json() == {"detail": "Note not found."}

    assign_foreign_tag = client.put(
        f"/notes/{note_b['id']}/tags",
        json={"tag_ids": [tag_a["id"]]},
        headers=headers_b,
    )
    assert assign_foreign_tag.status_code == 404
    assert assign_foreign_tag.json() == {"detail": "One or more tags were not found."}

    # Confirm Owner A's note and tag remain unchanged
    owner_note = client.get(f"/notes/{note_a['id']}", headers=headers_a)
    assert owner_note.status_code == 200
    assert [t["name"] for t in owner_note.json()["tags"]] == ["OwnerTag"]


def test_n9_structured_ai_notes_creation_retrieval_search_and_metadata_patch(
    client,
    authenticated_user,
):
    _, headers = authenticated_user

    payloads = [
        {
            "title": "Structured AI Notes",
            "content": "Overview\nPoint one",
            "content_type": "ai_notes",
            "structured_content": {
                "title": "Structured AI Notes",
                "content": "## Overview\n- Point one",
                "note_type": "detailed",
                "language": "en",
            },
        },
        {
            "title": "Structured AI Summary",
            "content": "Summary text",
            "content_type": "ai_summary",
            "structured_content": {
                "summary": "Summary text",
                "key_points": ["Key A"],
                "action_items": ["Action 1"],
                "language": "en",
            },
        },
        {
            "title": "Structured AI Rewrite",
            "content": "Clean rewritten paragraph.",
            "content_type": "ai_rewrite",
            "structured_content": {
                "original_text": "raw paragraph",
                "rewritten_text": "Clean rewritten paragraph.",
                "tone": "professional",
                "language": "en",
            },
        },
        {
            "title": "Structured AI Translation",
            "content": "नमस्ते दुनिया",
            "content_type": "ai_translation",
            "structured_content": {
                "original_text": "Hello world",
                "translated_text": "नमस्ते दुनिया",
                "source_language": "en",
                "target_language": "hi",
            },
        },
        {
            "title": "Structured Practice Quiz",
            "content": "What is 2+2? Answer: 4",
            "content_type": "ai_questions",
            "structured_content": {
                "questions": [
                    {
                        "question": "What is 2+2?",
                        "question_type": "mcq",
                        "options": ["3", "4", "5", "6"],
                        "correct_answer": "4",
                        "explanation": "Basic arithmetic.",
                    }
                ],
                "question_type": "mcq",
                "difficulty": "easy",
                "question_count": 1,
                "language": "en",
            },
        },
        {
            "title": "Structured Study Flashcards",
            "content": "HTTP 201 -> Created",
            "content_type": "ai_flashcards",
            "structured_content": {
                "flashcards": [
                    {
                        "front": "HTTP 201",
                        "back": "Created",
                        "explanation": "Indicates a new resource was created.",
                    }
                ],
                "flashcard_count": 1,
                "language": "en",
            },
        },
    ]

    created_ids = []
    for item in payloads:
        resp = client.post("/notes/", json=item, headers=headers)
        assert resp.status_code == 201
        created = resp.json()
        assert created["content_type"] == item["content_type"]
        assert created["structured_content"] == item["structured_content"]
        created_ids.append((created["id"], item))

    # Reload via GET /notes/{id} and verify structure persists
    flashcard_id, flashcard_item = created_ids[-1]
    fetched = client.get(f"/notes/{flashcard_id}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["content_type"] == "ai_flashcards"
    assert fetched.json()["structured_content"] == flashcard_item["structured_content"]

    # Patch title and favourite without destroying structured_content
    patched = client.patch(
        f"/notes/{flashcard_id}",
        json={"title": "Renamed Flashcards Deck", "is_favourite": True},
        headers=headers,
    )
    assert patched.status_code == 200
    assert patched.json()["title"] == "Renamed Flashcards Deck"
    assert patched.json()["is_favourite"] is True
    assert patched.json()["content_type"] == "ai_flashcards"
    assert patched.json()["structured_content"] == flashcard_item["structured_content"]

    # Search finds structured AI notes via readable fallback content / title
    search_resp = client.get("/notes/?q=Flashcards", headers=headers)
    assert search_resp.status_code == 200
    assert any(n["id"] == flashcard_id for n in search_resp.json())


def test_n10_structured_ai_notes_validation_and_normal_defaults(
    client,
    authenticated_user,
):
    _, headers = authenticated_user

    # Normal notes retain default content_type='normal' and structured_content=None
    normal_resp = client.post(
        "/notes/",
        json={"title": "Manual Note", "content": "Plain note body"},
        headers=headers,
    )
    assert normal_resp.status_code == 201
    assert normal_resp.json()["content_type"] == "normal"
    assert normal_resp.json()["structured_content"] is None

    # Reject structured_content on normal note
    bad_normal = client.post(
        "/notes/",
        json={
            "title": "Invalid Normal",
            "content": "Body",
            "content_type": "normal",
            "structured_content": {"extra": True},
        },
        headers=headers,
    )
    assert bad_normal.status_code == 422

    # Reject ai_flashcards with empty flashcards list
    bad_cards = client.post(
        "/notes/",
        json={
            "title": "Bad Deck",
            "content": "Empty",
            "content_type": "ai_flashcards",
            "structured_content": {"flashcards": []},
        },
        headers=headers,
    )
    assert bad_cards.status_code == 422


def test_n11_create_note_triggers_knowledge_indexing(
    client,
    ai_unlocked_user,
    monkeypatch,
):
    user, headers = ai_unlocked_user
    calls = []

    from app.services import embedding_service, knowledge_service
    from app.worker.transcription_worker import process_pending_item_indexing

    real_prepare = knowledge_service._prepare_note_embeddings

    def tracked_prepare_note(db, note_id, user_id):
        calls.append((note_id, user_id))
        return real_prepare(db, note_id, user_id)

    monkeypatch.setattr(
        knowledge_service,
        "_prepare_note_embeddings",
        tracked_prepare_note,
    )
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )

    response = client.post(
        "/notes/",
        json={
            "title": "Indexing Test",
            "content": "Test automatic indexing.",
        },
        headers=headers,
    )

    assert response.status_code == 201

    note_id = response.json()["id"]
    assert response.json()["indexing_status"] == "pending"
    # HTTP request does not block on synchronous embedding generation.
    assert calls == []

    assert process_pending_item_indexing() is True
    assert calls == [(note_id, user["id"])]


def test_n12_update_note_triggers_knowledge_reindexing(
    client,
    ai_unlocked_user,
    monkeypatch,
):
    user, headers = ai_unlocked_user
    calls = []

    from app.services import embedding_service, knowledge_service
    from app.worker.transcription_worker import process_pending_item_indexing

    real_prepare = knowledge_service._prepare_note_embeddings

    def tracked_prepare_note(db, note_id, user_id):
        calls.append((note_id, user_id))
        return real_prepare(db, note_id, user_id)

    monkeypatch.setattr(
        knowledge_service,
        "_prepare_note_embeddings",
        tracked_prepare_note,
    )
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )

    create_response = client.post(
        "/notes/",
        json={
            "title": "Original Title",
            "content": "Original content.",
        },
        headers=headers,
    )

    assert create_response.status_code == 201
    note_id = create_response.json()["id"]
    assert process_pending_item_indexing() is True

    # Clear the creation indexing call so we can verify the update queueing separately.
    calls.clear()

    update_response = client.patch(
        f"/notes/{note_id}",
        json={
            "title": "Updated Title",
            "content": "Updated content.",
        },
        headers=headers,
    )

    assert update_response.status_code == 200
    assert update_response.json()["title"] == "Updated Title"
    assert update_response.json()["indexing_status"] == "pending"
    assert calls == []

    assert process_pending_item_indexing() is True
    assert calls == [(note_id, user["id"])]


def test_n13_create_note_survives_knowledge_indexing_failure(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    user, headers = authenticated_user

    from app.services import knowledge_service

    def mock_index_note(db, note_id, user_id):
        raise RuntimeError("Simulated indexing failure")

    monkeypatch.setattr(
        knowledge_service,
        "index_note",
        mock_index_note,
    )

    response = client.post(
        "/notes/",
        json={
            "title": "Saved Despite Indexing Failure",
            "content": "This note must remain saved.",
        },
        headers=headers,
    )

    assert response.status_code == 201

    note_id = response.json()["id"]

    db_session.expire_all()

    saved_note = db_session.query(Note).filter(
        Note.id == note_id,
        Note.user_id == user["id"],
    ).one_or_none()

    assert saved_note is not None
    assert saved_note.title == "Saved Despite Indexing Failure"


def test_n14_update_note_survives_knowledge_indexing_failure(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    user, headers = authenticated_user

    from app.services import knowledge_service

    def mock_index_note(db, note_id, user_id):
        raise RuntimeError("Simulated indexing failure")

    monkeypatch.setattr(
        knowledge_service,
        "index_note",
        mock_index_note,
    )

    create_response = client.post(
        "/notes/",
        json={
            "title": "Original Title",
            "content": "Original content.",
        },
        headers=headers,
    )

    assert create_response.status_code == 201
    note_id = create_response.json()["id"]

    update_response = client.patch(
        f"/notes/{note_id}",
        json={
            "title": "Updated Despite Indexing Failure",
            "content": "Updated content.",
        },
        headers=headers,
    )

    assert update_response.status_code == 200

    db_session.expire_all()

    saved_note = db_session.query(Note).filter(
        Note.id == note_id,
        Note.user_id == user["id"],
    ).one_or_none()

    assert saved_note is not None
    assert saved_note.title == "Updated Despite Indexing Failure"
    assert saved_note.content == "Updated content."
