"""kitchen printing

Revision ID: 5b7e2c90d4a1
Revises: 3d5a8f21c7b0
Create Date: 2026-12-27 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '5b7e2c90d4a1'
down_revision: Union[str, None] = '3d5a8f21c7b0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'printers',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('branch_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(length=60), nullable=False),
        sa.Column('connection', sa.String(length=10), nullable=False),
        sa.Column('host', sa.String(length=45), nullable=True),
        sa.Column('port', sa.Integer(), nullable=False),
        sa.Column('paper_width', sa.SmallInteger(), nullable=False),
        sa.Column('copies', sa.SmallInteger(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('agent_key_hash', sa.String(length=64), nullable=True),
        sa.Column('last_ok_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("connection IN ('Network', 'Agent')", name=op.f('ck_printers_connection')),
        sa.CheckConstraint('paper_width IN (58, 80)', name=op.f('ck_printers_paper_width')),
        sa.CheckConstraint('copies BETWEEN 1 AND 5', name=op.f('ck_printers_copies')),
        sa.ForeignKeyConstraint(['branch_id'], ['branches.id'], name=op.f('fk_printers_branch_id_branches')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_printers')),
        sa.UniqueConstraint('branch_id', 'name', name=op.f('uq_printers_branch_id_name')),
        sa.UniqueConstraint('agent_key_hash', name=op.f('uq_printers_agent_key_hash')),
    )
    op.create_table(
        'print_jobs',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('branch_id', sa.Uuid(), nullable=False),
        sa.Column('printer_id', sa.Uuid(), nullable=False),
        sa.Column('ticket_id', sa.Uuid(), nullable=True),
        sa.Column('kind', sa.String(length=10), nullable=False),
        sa.Column('title', sa.String(length=120), nullable=False),
        sa.Column('content', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('attempts', sa.SmallInteger(), nullable=False),
        sa.Column('next_attempt_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('done_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("kind IN ('Ticket', 'Void', 'Move', 'Reprint', 'Test')", name=op.f('ck_print_jobs_kind')),
        sa.CheckConstraint("status IN ('Queued', 'Done', 'Failed')", name=op.f('ck_print_jobs_status')),
        sa.ForeignKeyConstraint(['branch_id'], ['branches.id'], name=op.f('fk_print_jobs_branch_id_branches')),
        sa.ForeignKeyConstraint(['printer_id'], ['printers.id'], name=op.f('fk_print_jobs_printer_id_printers')),
        sa.ForeignKeyConstraint(['ticket_id'], ['kitchen_tickets.id'], name=op.f('fk_print_jobs_ticket_id_kitchen_tickets')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_print_jobs')),
    )
    op.create_index('ix_print_jobs_queued', 'print_jobs', ['printer_id', 'next_attempt_at'], postgresql_where=sa.text("status = 'Queued'"))
    op.create_index('ix_print_jobs_recent', 'print_jobs', ['branch_id', 'created_at'])
    op.add_column('kitchen_stations', sa.Column('printer_id', sa.Uuid(), nullable=True))
    op.add_column('kitchen_stations', sa.Column('print_always', sa.Boolean(), server_default=sa.text('false'), nullable=False))
    op.add_column('kitchen_stations', sa.Column('screen_seen_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(op.f('fk_kitchen_stations_printer_id_printers'), 'kitchen_stations', 'printers', ['printer_id'], ['id'])


def downgrade() -> None:
    op.drop_constraint(op.f('fk_kitchen_stations_printer_id_printers'), 'kitchen_stations', type_='foreignkey')
    op.drop_column('kitchen_stations', 'screen_seen_at')
    op.drop_column('kitchen_stations', 'print_always')
    op.drop_column('kitchen_stations', 'printer_id')
    op.drop_index('ix_print_jobs_recent', table_name='print_jobs')
    op.drop_index('ix_print_jobs_queued', table_name='print_jobs')
    op.drop_table('print_jobs')
    op.drop_table('printers')
