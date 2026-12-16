"""add web push storage

Revision ID: a35_web_push
Revises: a34_caregiver_invites
"""

import sqlalchemy as sa
from alembic import op

revision = "a35_web_push"
down_revision = "a34_caregiver_invites"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("dose_events", sa.Column("push_sent", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table("push_subscriptions", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("elder_id", sa.Integer(), nullable=False), sa.Column("endpoint", sa.Text(), nullable=False, unique=True), sa.Column("p256dh", sa.String(255), nullable=False), sa.Column("auth", sa.String(255), nullable=False), sa.ForeignKeyConstraint(["elder_id"], ["elders.id"], ondelete="CASCADE"))


def downgrade():
    op.drop_table("push_subscriptions")
    op.drop_column("dose_events", "push_sent")
