"""telegram and facebook channels

Revision ID: 7c1f0b9ad2e4
Revises: e52974044b97
Create Date: 2026-12-25 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '7c1f0b9ad2e4'
down_revision: Union[str, None] = 'e52974044b97'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('outbox_events', sa.Column('dedupe_key', sa.String(length=160), nullable=True))
    op.create_index('uq_outbox_events_dedupe', 'outbox_events', ['dedupe_key'], unique=True, postgresql_where=sa.text('dedupe_key IS NOT NULL'))
    op.create_table('order_subscribers',
    sa.Column('order_id', sa.Uuid(), nullable=False),
    sa.Column('channel', sa.String(length=10), nullable=False),
    sa.Column('address', sa.String(length=64), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("channel IN ('Telegram', 'Messenger')", name=op.f('ck_order_subscribers_channel')),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], name=op.f('fk_order_subscribers_order_id_orders')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_order_subscribers')),
    sa.UniqueConstraint('order_id', 'channel', 'address', name=op.f('uq_order_subscribers_order_id_channel_address'))
    )
    op.create_table('page_conversations',
    sa.Column('psid', sa.String(length=64), nullable=False),
    sa.Column('name', sa.String(length=160), nullable=True),
    sa.Column('last_inbound_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('last_message_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('last_text', sa.String(length=200), nullable=True),
    sa.Column('unread_count', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_page_conversations')),
    sa.UniqueConstraint('psid', name=op.f('uq_page_conversations_psid'))
    )
    op.create_index(op.f('ix_page_conversations_last_message_at'), 'page_conversations', ['last_message_at'], unique=False)
    op.create_table('page_messages',
    sa.Column('conversation_id', sa.Uuid(), nullable=False),
    sa.Column('direction', sa.String(length=3), nullable=False),
    sa.Column('text', sa.Text(), nullable=True),
    sa.Column('attachments', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('mid', sa.String(length=255), nullable=True),
    sa.Column('outbox_id', sa.Uuid(), nullable=True),
    sa.Column('sent_by', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("direction IN ('In', 'Out')", name=op.f('ck_page_messages_direction')),
    sa.ForeignKeyConstraint(['conversation_id'], ['page_conversations.id'], name=op.f('fk_page_messages_conversation_id_page_conversations')),
    sa.ForeignKeyConstraint(['outbox_id'], ['outbox_events.id'], name=op.f('fk_page_messages_outbox_id_outbox_events')),
    sa.ForeignKeyConstraint(['sent_by'], ['users.id'], name=op.f('fk_page_messages_sent_by_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_page_messages')),
    sa.UniqueConstraint('mid', name=op.f('uq_page_messages_mid'))
    )
    op.create_index('ix_page_messages_conversation_time', 'page_messages', ['conversation_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_page_messages_outbox_id'), 'page_messages', ['outbox_id'], unique=False)


def downgrade() -> None:
    op.drop_table('page_messages')
    op.drop_table('page_conversations')
    op.drop_table('order_subscribers')
    op.drop_index('uq_outbox_events_dedupe', table_name='outbox_events')
    op.drop_column('outbox_events', 'dedupe_key')
