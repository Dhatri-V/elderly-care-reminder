"""add caregiver invite codes

Revision ID: a34_caregiver_invites
Revises: a33_password_resets
"""

import sqlalchemy as sa
from alembic import op


revision: str = "a34_caregiver_invites"
down_revision: str | None = "a33_password_resets"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "caregiver_invites",
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("elder_id", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["elder_id"], ["elders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("code"),
    )


def downgrade() -> None:
    op.drop_table("caregiver_invites")
