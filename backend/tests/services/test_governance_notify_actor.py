"""``notify_role_members`` never tells the requester about their own request.

A user who submits a card for review and also holds the approving role used
to receive "Review requested" (and the opt-in email) for it. No DB.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace

from app.services import governance_service


class _Db:
    def __init__(self, users):
        self.users = users

    async def execute(self, _stmt):
        users = self.users
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: users))


def _user(email: str) -> SimpleNamespace:
    return SimpleNamespace(
        id=uuid.uuid4(),
        email=email,
        notification_preferences={"email": {"approval_step_pending": True}},
    )


async def _notify(monkeypatch, users, actor_id):
    sent: list = []
    emailed: list = []

    async def create_notification(db, **kwargs):
        sent.append(kwargs)

    async def send_email(**kwargs):
        emailed.append(kwargs["to"])

    monkeypatch.setattr(
        "app.services.notification_service.create_notification", create_notification
    )
    monkeypatch.setattr(governance_service, "send_notification_email", send_email)
    await governance_service.notify_role_members(
        _Db(users),
        "architect",
        card_id=uuid.uuid4(),
        card_name="CRM",
        actor_display_name="Ann",
        actor_id=actor_id,
    )
    return sent, emailed


async def test_the_requester_is_skipped_and_everyone_else_notified(monkeypatch):
    ann, bob = _user("ann@test.com"), _user("bob@test.com")
    sent, emailed = await _notify(monkeypatch, [ann, bob], actor_id=ann.id)
    assert [n["user_id"] for n in sent] == [bob.id]
    assert sent[0]["actor_id"] == ann.id
    assert sent[0]["notif_type"] == "approval_step_pending"
    assert emailed == ["bob@test.com"]


async def test_without_an_actor_every_member_is_notified(monkeypatch):
    ann, bob = _user("ann@test.com"), _user("bob@test.com")
    sent, emailed = await _notify(monkeypatch, [ann, bob], actor_id=None)
    assert [n["user_id"] for n in sent] == [ann.id, bob.id]
    assert emailed == ["ann@test.com", "bob@test.com"]
