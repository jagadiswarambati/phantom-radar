"""Add datasets, dataset_runs, and dataset_run_results tables for Prompt 13B.

Revision ID: 0005_datasets_and_runs
Revises: 0004_job_runs
Create Date: 2026-12-18 16:00:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_datasets_and_runs"
down_revision: str | Sequence[str] | None = "0004_job_runs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "datasets",
        sa.Column("dataset_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("sha256", sa.String(length=128), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("row_count", sa.Integer(), nullable=False),
        sa.Column("date_min", sa.Date(), nullable=True),
        sa.Column("date_max", sa.Date(), nullable=True),
        sa.Column("store_count", sa.Integer(), nullable=False),
        sa.Column("sku_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("validation_report_path", sa.String(length=500), nullable=True),
        sa.Column("uploaded_by", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("storage_path", sa.String(length=500), nullable=False),
        sa.Column("schema_map_version", sa.Integer(), nullable=False),
        sa.Column("has_labels", sa.Boolean(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.CheckConstraint(
            "status IN ('uploaded', 'validating', 'ready', 'rejected')",
            name="ck_datasets_status",
        ),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.user_id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("dataset_id"),
        sa.UniqueConstraint("sha256"),
    )
    op.create_table(
        "dataset_runs",
        sa.Column("run_id", sa.String(length=64), nullable=False),
        sa.Column("dataset_id", sa.String(length=64), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("config_name", sa.String(length=64), nullable=False),
        sa.Column("config_hash", sa.String(length=128), nullable=False),
        sa.Column("code_version", sa.String(length=64), nullable=False),
        sa.Column("as_of_from", sa.Date(), nullable=True),
        sa.Column("as_of_to", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("progress", sa.Float(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("result_hash", sa.String(length=128), nullable=True),
        sa.Column("report_path", sa.String(length=500), nullable=True),
        sa.Column("accuracy_status", sa.String(length=32), nullable=False),
        sa.Column("precision_at_20", sa.Float(), nullable=True),
        sa.Column("summary_json", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'done', 'failed', 'cancelled')",
            name="ck_dataset_runs_status",
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.user_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["dataset_id"], ["datasets.dataset_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("run_id"),
        sa.UniqueConstraint("idempotency_key"),
    )
    op.create_index("ix_dataset_runs_dataset_id", "dataset_runs", ["dataset_id"])
    op.create_table(
        "dataset_run_results",
        sa.Column("result_id", sa.String(length=64), nullable=False),
        sa.Column("run_id", sa.String(length=64), nullable=False),
        sa.Column("result_date", sa.Date(), nullable=False),
        sa.Column("store_id", sa.String(length=64), nullable=False),
        sa.Column("sku_id", sa.String(length=64), nullable=False),
        sa.Column("rank", sa.Integer(), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("predicted_type", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("evidence_status", sa.String(length=24), nullable=False),
        sa.Column("evidence_json", sa.JSON(), nullable=False),
        sa.CheckConstraint(
            "evidence_status IN ('scored', 'low_evidence')",
            name="ck_dataset_run_results_ev_status",
        ),
        sa.ForeignKeyConstraint(["run_id"], ["dataset_runs.run_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("result_id"),
        sa.UniqueConstraint(
            "run_id",
            "result_date",
            "store_id",
            "sku_id",
            name="uq_dataset_run_results_key",
        ),
    )
    op.create_index(
        "ix_dataset_run_results_lookup",
        "dataset_run_results",
        ["run_id", "result_date", "store_id", "rank"],
    )


def downgrade() -> None:
    op.drop_index("ix_dataset_run_results_lookup", table_name="dataset_run_results")
    op.drop_table("dataset_run_results")
    op.drop_index("ix_dataset_runs_dataset_id", table_name="dataset_runs")
    op.drop_table("dataset_runs")
    op.drop_table("datasets")
