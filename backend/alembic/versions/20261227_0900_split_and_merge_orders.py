"""split and merge orders

Revision ID: 3d5a8f21c7b0
Revises: 7c1f0b9ad2e4
Create Date: 2026-12-27 09:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '3d5a8f21c7b0'
down_revision: Union[str, None] = '7c1f0b9ad2e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('orders', sa.Column('merged_into_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_orders_merged_into_id_orders'), 'orders', 'orders', ['merged_into_id'], ['id'])
    op.add_column('order_items', sa.Column('split_from_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_order_items_split_from_id_order_items'), 'order_items', 'order_items', ['split_from_id'], ['id'])
    op.create_index(op.f('ix_order_items_split_from_id'), 'order_items', ['split_from_id'])


def downgrade() -> None:
    op.drop_index(op.f('ix_order_items_split_from_id'), table_name='order_items')
    op.drop_constraint(op.f('fk_order_items_split_from_id_order_items'), 'order_items', type_='foreignkey')
    op.drop_column('order_items', 'split_from_id')
    op.drop_constraint(op.f('fk_orders_merged_into_id_orders'), 'orders', type_='foreignkey')
    op.drop_column('orders', 'merged_into_id')
