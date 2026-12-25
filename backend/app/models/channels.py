"""Telegram and Facebook: who gets updates about an order, and the Facebook Page inbox."""
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, check_in


class OrderSubscriber(IdMixin, Base):
    """A customer chat that asked for updates about one order, by opening the link on its tracking page."""

    __tablename__ = "order_subscribers"
    __table_args__ = (UniqueConstraint("order_id", "channel", "address"), CheckConstraint(check_in("channel", ("Telegram", "Messenger")), name="channel"))
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"))
    channel: Mapped[str] = mapped_column(String(10))
    address: Mapped[str] = mapped_column(String(64))  # Telegram chat id or Messenger page-scoped id
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class PageConversation(IdMixin, Base):
    """One person writing to the restaurant's Facebook Page. The Page is shared by all branches, so there is no branch."""

    __tablename__ = "page_conversations"
    psid: Mapped[str] = mapped_column(String(64), unique=True)
    name: Mapped[str | None] = mapped_column(String(160))
    last_inbound_at: Mapped[datetime | None]  # Facebook allows answers for 24 hours after this
    last_message_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
    last_text: Mapped[str | None] = mapped_column(String(200))
    unread_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class PageMessage(IdMixin, Base):
    __tablename__ = "page_messages"
    __table_args__ = (
        CheckConstraint(check_in("direction", ("In", "Out")), name="direction"),
        Index("ix_page_messages_conversation_time", "conversation_id", "created_at"),
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("page_conversations.id"))
    direction: Mapped[str] = mapped_column(String(3))
    text: Mapped[str | None] = mapped_column(Text)
    attachments: Mapped[list] = mapped_column(default=list)  # kinds only, e.g. ["image"]; files stay on Facebook
    mid: Mapped[str | None] = mapped_column(String(255), unique=True)  # Facebook's id; stops a repeated webhook storing twice
    outbox_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("outbox_events.id"), index=True)  # delivery status of an outgoing message
    sent_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))  # null: sent by the system
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
