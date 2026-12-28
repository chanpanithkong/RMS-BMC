"""prepared items and production batches

Revision ID: 8e41d6a3f7c2
Revises: 5b7e2c90d4a1
Create Date: 2026-12-27 11:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '8e41d6a3f7c2'
down_revision: Union[str, None] = '5b7e2c90d4a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TYPES = "'OPENING', 'RECEIPT', 'RETURN_TO_SUPPLIER', 'SALE_CONSUMPTION', 'SALE_REVERSAL', 'WASTE', 'ISSUE', 'TRANSFER_OUT', 'TRANSFER_IN', 'COUNT_ADJUSTMENT', 'ADJUSTMENT', 'REVERSAL'"


def _check(table: str, name: str, condition: str) -> None:
    op.drop_constraint(op.f(name), table, type_='check')
    op.create_check_constraint(op.f(name), table, condition)


def upgrade() -> None:
    _check('inventory_transactions', 'ck_inventory_transactions_txn_type', f"txn_type IN ({TYPES}, 'PRODUCTION_OUT', 'PRODUCTION_IN')")
    op.add_column('recipes', sa.Column('ingredient_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_recipes_ingredient_id_ingredients'), 'recipes', 'ingredients', ['ingredient_id'], ['id'])
    op.create_unique_constraint(op.f('uq_recipes_ingredient_id'), 'recipes', ['ingredient_id'])
    _check('recipes', 'ck_recipes_exactly_one_target', '(variant_id IS NOT NULL)::int + (modifier_id IS NOT NULL)::int + (ingredient_id IS NOT NULL)::int = 1')
    op.create_table(
        'production_batches',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('branch_id', sa.Uuid(), nullable=False),
        sa.Column('batch_no', sa.String(length=24), nullable=False),
        sa.Column('business_date', sa.Date(), nullable=False),
        sa.Column('ingredient_id', sa.Uuid(), nullable=False),
        sa.Column('version_id', sa.Uuid(), nullable=False),
        sa.Column('location_id', sa.Uuid(), nullable=False),
        sa.Column('expected_quantity', sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column('quantity', sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column('total_cost', sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column('expiry_date', sa.Date(), nullable=True),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('produced_by', sa.Uuid(), nullable=False),
        sa.Column('produced_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('undone_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint('quantity > 0', name=op.f('ck_production_batches_quantity')),
        sa.ForeignKeyConstraint(['branch_id'], ['branches.id'], name=op.f('fk_production_batches_branch_id_branches')),
        sa.ForeignKeyConstraint(['ingredient_id'], ['ingredients.id'], name=op.f('fk_production_batches_ingredient_id_ingredients')),
        sa.ForeignKeyConstraint(['version_id'], ['recipe_versions.id'], name=op.f('fk_production_batches_version_id_recipe_versions')),
        sa.ForeignKeyConstraint(['location_id'], ['inventory_locations.id'], name=op.f('fk_production_batches_location_id_inventory_locations')),
        sa.ForeignKeyConstraint(['produced_by'], ['users.id'], name=op.f('fk_production_batches_produced_by_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_production_batches')),
        sa.UniqueConstraint('branch_id', 'batch_no', name=op.f('uq_production_batches_branch_id_batch_no')),
    )
    op.create_index('ix_production_batches_recent', 'production_batches', ['branch_id', 'produced_at'])


def downgrade() -> None:
    op.drop_index('ix_production_batches_recent', table_name='production_batches')
    op.drop_table('production_batches')
    _check('recipes', 'ck_recipes_exactly_one_target', '(variant_id IS NOT NULL)::int + (modifier_id IS NOT NULL)::int = 1')
    op.drop_constraint(op.f('uq_recipes_ingredient_id'), 'recipes', type_='unique')
    op.drop_constraint(op.f('fk_recipes_ingredient_id_ingredients'), 'recipes', type_='foreignkey')
    op.drop_column('recipes', 'ingredient_id')
    _check('inventory_transactions', 'ck_inventory_transactions_txn_type', f"txn_type IN ({TYPES})")
