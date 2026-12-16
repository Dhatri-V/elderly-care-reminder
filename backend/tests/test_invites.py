from app import notify


def test_second_caregiver_can_join_receive_alerts_and_be_removed(
    client, auth, login, elder_with_medicine, monkeypatch
):
    elder_id, _ = elder_with_medicine
    second = login("second@example.com")
    invite = client.post(f"/elders/{elder_id}/invites", headers=auth).json()
    assert (
        client.post("/invites/accept", json={"code": invite["code"]}, headers=second).status_code
        == 204
    )
    assert {
        caregiver["email"]
        for caregiver in client.get(f"/elders/{elder_id}/caregivers", headers=auth).json()
    } == {"carer@example.com", "second@example.com"}

    sent = []
    monkeypatch.setattr(notify, "send_telegram", lambda chat_id, text: sent.append(chat_id))
    client.put("/auth/me/telegram", json={"chat_id": "one"}, headers=auth)
    client.put("/auth/me/telegram", json={"chat_id": "two"}, headers=second)
    client.post(
        "/screen/sos",
        headers={
            "X-Screen-Token": client.get(f"/elders/{elder_id}", headers=auth).json()["screen_token"]
        },
    )
    assert sent == ["one", "two"]

    second_id = client.get("/auth/me", headers=second).json()["id"]
    assert (
        client.delete(f"/elders/{elder_id}/caregivers/{second_id}", headers=auth).status_code == 204
    )
    assert client.get(f"/elders/{elder_id}", headers=second).status_code == 404
