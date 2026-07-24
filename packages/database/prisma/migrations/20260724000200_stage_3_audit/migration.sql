CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE "CrawlComparisonState" AS ENUM ('NO_BASELINE', 'COMPLETE', 'PARTIAL');

ALTER TABLE "site_settings"
    ADD COLUMN "schedule_revision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "schedule_registered_revision" INTEGER,
    ADD COLUMN "schedule_registered_at" TIMESTAMPTZ(3),
    ADD COLUMN "schedule_next_run_at" TIMESTAMPTZ(3),
    ADD COLUMN "schedule_error_code" VARCHAR(100),
    ADD CONSTRAINT "site_settings_schedule_revisions_nonnegative" CHECK (
        "schedule_revision" >= 0
        AND ("schedule_registered_revision" IS NULL OR "schedule_registered_revision" >= 0)
    );

ALTER TABLE "crawl_runs"
    ADD COLUMN "is_full_crawl" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "coverage_issues" JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN "scheduled_for" TIMESTAMPTZ(3),
    ADD COLUMN "schedule_revision" INTEGER,
    ADD COLUMN "schedule_tick_id" VARCHAR(255);

ALTER TABLE "crawl_runs"
    ADD CONSTRAINT "crawl_runs_schedule_revision_nonnegative" CHECK (
        "schedule_revision" IS NULL OR "schedule_revision" >= 0
    );

CREATE UNIQUE INDEX "crawl_runs_schedule_tick_id_key"
    ON "crawl_runs"("schedule_tick_id");
CREATE INDEX "crawl_runs_workspace_id_site_id_status_finished_at_idx"
    ON "crawl_runs"("workspace_id", "site_id", "status", "finished_at" DESC, "id");
CREATE INDEX "site_settings_schedule_revision_idx"
    ON "site_settings"("schedule_revision", "schedule_registered_revision");

CREATE UNIQUE INDEX "page_snapshots_id_workspace_id_site_id_key"
    ON "page_snapshots"("id", "workspace_id", "site_id");

CREATE INDEX "pages_normalized_url_trgm_idx"
    ON "pages" USING GIN ("normalized_url" gin_trgm_ops);
CREATE INDEX "pages_workspace_site_normalized_url_id_idx"
    ON "pages"("workspace_id", "site_id", "normalized_url", "id");
CREATE INDEX "pages_workspace_site_first_discovered_id_idx"
    ON "pages"("workspace_id", "site_id", "first_discovered_at", "id");

CREATE TABLE "page_audit_states" (
    "page_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "latest_snapshot_id" UUID,
    "latest_crawl_run_id" UUID,
    "latest_successful_snapshot_id" UUID,
    "http_status" INTEGER,
    "title" VARCHAR(2000),
    "is_indexable" BOOLEAN,
    "indexability_reasons" JSONB NOT NULL DEFAULT '[]',
    "discovery_source" "CrawlDiscoverySource",
    "canonical_url" VARCHAR(2048),
    "canonical_to_other" BOOLEAN NOT NULL DEFAULT false,
    "robots_allowed" BOOLEAN,
    "has_noindex" BOOLEAN NOT NULL DEFAULT false,
    "has_fetch_error" BOOLEAN NOT NULL DEFAULT false,
    "fetch_error_code" VARCHAR(100),
    "last_checked_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "page_audit_states_pkey" PRIMARY KEY ("page_id"),
    CONSTRAINT "page_audit_states_valid_http_status" CHECK (
        "http_status" IS NULL OR "http_status" BETWEEN 100 AND 599
    )
);

CREATE TABLE "crawl_run_summaries" (
    "crawl_run_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "baseline_crawl_run_id" UUID,
    "comparison_state" "CrawlComparisonState" NOT NULL,
    "removals_suppressed" BOOLEAN NOT NULL DEFAULT true,
    "coverage_issues" JSONB NOT NULL DEFAULT '[]',
    "known_pages" INTEGER NOT NULL DEFAULT 0,
    "indexable_pages" INTEGER NOT NULL DEFAULT 0,
    "http_2xx" INTEGER NOT NULL DEFAULT 0,
    "http_3xx" INTEGER NOT NULL DEFAULT 0,
    "http_4xx" INTEGER NOT NULL DEFAULT 0,
    "http_5xx" INTEGER NOT NULL DEFAULT 0,
    "fetch_errors" INTEGER NOT NULL DEFAULT 0,
    "noindex_pages" INTEGER NOT NULL DEFAULT 0,
    "robots_blocked_pages" INTEGER NOT NULL DEFAULT 0,
    "canonical_to_other_pages" INTEGER NOT NULL DEFAULT 0,
    "added_pages" INTEGER NOT NULL DEFAULT 0,
    "removed_pages" INTEGER NOT NULL DEFAULT 0,
    "changed_pages" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crawl_run_summaries_pkey" PRIMARY KEY ("crawl_run_id"),
    CONSTRAINT "crawl_run_summaries_nonnegative_counts" CHECK (
        "known_pages" >= 0
        AND "indexable_pages" >= 0
        AND "http_2xx" >= 0
        AND "http_3xx" >= 0
        AND "http_4xx" >= 0
        AND "http_5xx" >= 0
        AND "fetch_errors" >= 0
        AND "noindex_pages" >= 0
        AND "robots_blocked_pages" >= 0
        AND "canonical_to_other_pages" >= 0
        AND "added_pages" >= 0
        AND "removed_pages" >= 0
        AND "changed_pages" >= 0
    )
);

CREATE TABLE "crawl_run_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "crawl_run_id" UUID NOT NULL,
    "baseline_crawl_run_id" UUID,
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "codes" JSONB NOT NULL DEFAULT '[]',
    "changes" JSONB NOT NULL DEFAULT '[]',
    "before_snapshot_id" UUID,
    "after_snapshot_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crawl_run_changes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "page_audit_states_page_id_workspace_id_site_id_key"
    ON "page_audit_states"("page_id", "workspace_id", "site_id");
CREATE INDEX "page_audit_states_workspace_site_checked_page_idx"
    ON "page_audit_states"(
        "workspace_id",
        "site_id",
        "last_checked_at" DESC NULLS LAST,
        "page_id" DESC
    );
CREATE INDEX "page_audit_states_workspace_site_status_page_idx"
    ON "page_audit_states"("workspace_id", "site_id", "http_status", "page_id");
CREATE INDEX "page_audit_states_workspace_site_indexable_page_idx"
    ON "page_audit_states"("workspace_id", "site_id", "is_indexable", "page_id");
CREATE INDEX "page_audit_states_workspace_site_source_page_idx"
    ON "page_audit_states"("workspace_id", "site_id", "discovery_source", "page_id");
CREATE INDEX "page_audit_states_latest_crawl_run_id_idx"
    ON "page_audit_states"("latest_crawl_run_id");
CREATE INDEX "page_audit_states_fetch_error_idx"
    ON "page_audit_states"("workspace_id", "site_id", "page_id")
    WHERE "has_fetch_error" = true;
CREATE INDEX "page_audit_states_noindex_idx"
    ON "page_audit_states"("workspace_id", "site_id", "page_id")
    WHERE "has_noindex" = true;
CREATE INDEX "page_audit_states_robots_blocked_idx"
    ON "page_audit_states"("workspace_id", "site_id", "page_id")
    WHERE "robots_allowed" = false;
CREATE INDEX "page_audit_states_canonical_to_other_idx"
    ON "page_audit_states"("workspace_id", "site_id", "page_id")
    WHERE "canonical_to_other" = true;

CREATE UNIQUE INDEX "crawl_run_summaries_crawl_run_workspace_site_key"
    ON "crawl_run_summaries"("crawl_run_id", "workspace_id", "site_id");
CREATE INDEX "crawl_run_summaries_workspace_site_created_run_idx"
    ON "crawl_run_summaries"("workspace_id", "site_id", "created_at" DESC, "crawl_run_id");
CREATE INDEX "crawl_run_summaries_baseline_crawl_run_id_idx"
    ON "crawl_run_summaries"("baseline_crawl_run_id");

CREATE UNIQUE INDEX "crawl_run_changes_crawl_run_id_page_id_key"
    ON "crawl_run_changes"("crawl_run_id", "page_id");
CREATE INDEX "crawl_run_changes_workspace_site_run_created_id_idx"
    ON "crawl_run_changes"("workspace_id", "site_id", "crawl_run_id", "created_at", "id");
CREATE INDEX "crawl_run_changes_workspace_site_page_created_id_idx"
    ON "crawl_run_changes"("workspace_id", "site_id", "page_id", "created_at" DESC, "id");
CREATE INDEX "crawl_run_changes_baseline_crawl_run_id_idx"
    ON "crawl_run_changes"("baseline_crawl_run_id");
CREATE INDEX "crawl_run_changes_codes_gin_idx"
    ON "crawl_run_changes" USING GIN ("codes");

ALTER TABLE "page_audit_states" ADD CONSTRAINT "page_audit_states_page_tenant_fkey"
    FOREIGN KEY ("page_id", "workspace_id", "site_id")
    REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "page_audit_states" ADD CONSTRAINT "page_audit_states_latest_snapshot_tenant_fkey"
    FOREIGN KEY ("latest_snapshot_id", "workspace_id", "site_id")
    REFERENCES "page_snapshots"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "page_audit_states" ADD CONSTRAINT "page_audit_states_latest_successful_snapshot_tenant_fkey"
    FOREIGN KEY ("latest_successful_snapshot_id", "workspace_id", "site_id")
    REFERENCES "page_snapshots"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "page_audit_states" ADD CONSTRAINT "page_audit_states_latest_crawl_run_tenant_fkey"
    FOREIGN KEY ("latest_crawl_run_id", "workspace_id", "site_id")
    REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "crawl_run_summaries" ADD CONSTRAINT "crawl_run_summaries_crawl_run_tenant_fkey"
    FOREIGN KEY ("crawl_run_id", "workspace_id", "site_id")
    REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_run_summaries" ADD CONSTRAINT "crawl_run_summaries_baseline_run_tenant_fkey"
    FOREIGN KEY ("baseline_crawl_run_id", "workspace_id", "site_id")
    REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "crawl_run_changes" ADD CONSTRAINT "crawl_run_changes_crawl_run_tenant_fkey"
    FOREIGN KEY ("crawl_run_id", "workspace_id", "site_id")
    REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_run_changes" ADD CONSTRAINT "crawl_run_changes_baseline_run_tenant_fkey"
    FOREIGN KEY ("baseline_crawl_run_id", "workspace_id", "site_id")
    REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_run_changes" ADD CONSTRAINT "crawl_run_changes_page_tenant_fkey"
    FOREIGN KEY ("page_id", "workspace_id", "site_id")
    REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_run_changes" ADD CONSTRAINT "crawl_run_changes_before_snapshot_tenant_fkey"
    FOREIGN KEY ("before_snapshot_id", "workspace_id", "site_id")
    REFERENCES "page_snapshots"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_run_changes" ADD CONSTRAINT "crawl_run_changes_after_snapshot_tenant_fkey"
    FOREIGN KEY ("after_snapshot_id", "workspace_id", "site_id")
    REFERENCES "page_snapshots"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION prevent_stage_3_history_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'stage 3 audit history is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER crawl_run_summaries_immutable
    BEFORE UPDATE OR DELETE ON "crawl_run_summaries"
    FOR EACH ROW EXECUTE FUNCTION prevent_stage_3_history_mutation();

CREATE TRIGGER crawl_run_changes_immutable
    BEFORE UPDATE OR DELETE ON "crawl_run_changes"
    FOR EACH ROW EXECUTE FUNCTION prevent_stage_3_history_mutation();
