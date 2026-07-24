CREATE TYPE "CrawlRunTrigger" AS ENUM ('MANUAL', 'SCHEDULED', 'API');
CREATE TYPE "CrawlRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'CANCELLING', 'CANCELLED', 'COMPLETED', 'FAILED');
CREATE TYPE "CrawlDiscoverySource" AS ENUM ('ROOT', 'SITEMAP', 'LINK', 'REDIRECT', 'MANUAL');
CREATE TYPE "PageLinkType" AS ENUM ('INTERNAL', 'EXTERNAL');
CREATE TYPE "CrawlFrontierStatus" AS ENUM ('DISCOVERED', 'QUEUED', 'PROCESSING', 'PROCESSED', 'SKIPPED', 'FAILED');

CREATE TABLE "crawl_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "trigger" "CrawlRunTrigger" NOT NULL DEFAULT 'MANUAL',
    "status" "CrawlRunStatus" NOT NULL DEFAULT 'QUEUED',
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "discovered_count" INTEGER NOT NULL DEFAULT 0,
    "queued_count" INTEGER NOT NULL DEFAULT 0,
    "processed_count" INTEGER NOT NULL DEFAULT 0,
    "success_count" INTEGER NOT NULL DEFAULT 0,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "limit_reached" BOOLEAN NOT NULL DEFAULT false,
    "error_code" VARCHAR(100),
    "error_message" VARCHAR(1000),
    "robots_text" TEXT,
    "robots_fetched_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crawl_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crawl_runs_nonnegative_counters" CHECK (
        "discovered_count" >= 0 AND "queued_count" >= 0 AND "processed_count" >= 0
        AND "success_count" >= 0 AND "error_count" >= 0 AND "skipped_count" >= 0
    ),
    CONSTRAINT "crawl_runs_terminal_finished_at" CHECK (
        "status" NOT IN ('CANCELLED', 'COMPLETED', 'FAILED') OR "finished_at" IS NOT NULL
    )
);

CREATE TABLE "pages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "url" VARCHAR(2048) NOT NULL,
    "normalized_url" VARCHAR(2048) NOT NULL,
    "path" VARCHAR(2048) NOT NULL,
    "first_discovered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_discovered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_checked_at" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),
    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "page_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "crawl_run_id" UUID NOT NULL,
    "fetched_url" VARCHAR(2048) NOT NULL,
    "final_url" VARCHAR(2048) NOT NULL,
    "http_status" INTEGER,
    "content_type" VARCHAR(255),
    "response_time_ms" INTEGER,
    "size_bytes" INTEGER,
    "redirect_chain" JSONB NOT NULL DEFAULT '[]',
    "title" VARCHAR(2000),
    "description" VARCHAR(5000),
    "h1" JSONB NOT NULL DEFAULT '[]',
    "canonical_url" VARCHAR(2048),
    "meta_robots" JSONB NOT NULL DEFAULT '[]',
    "x_robots_tag" JSONB NOT NULL DEFAULT '[]',
    "language" VARCHAR(100),
    "word_count" INTEGER,
    "internal_links_count" INTEGER NOT NULL DEFAULT 0,
    "external_links_count" INTEGER NOT NULL DEFAULT 0,
    "crawl_depth" INTEGER NOT NULL,
    "discovery_source" "CrawlDiscoverySource" NOT NULL,
    "robots_allowed" BOOLEAN,
    "is_indexable" BOOLEAN NOT NULL DEFAULT false,
    "indexability_reasons" JSONB NOT NULL DEFAULT '[]',
    "content_hash" CHAR(64),
    "seo_hash" CHAR(64),
    "etag" VARCHAR(1000),
    "last_modified" VARCHAR(255),
    "fetch_error_code" VARCHAR(100),
    "fetch_error_message" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "page_snapshots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "page_snapshots_valid_numbers" CHECK (
        ("http_status" IS NULL OR "http_status" BETWEEN 100 AND 599)
        AND ("response_time_ms" IS NULL OR "response_time_ms" >= 0)
        AND ("size_bytes" IS NULL OR "size_bytes" >= 0)
        AND ("word_count" IS NULL OR "word_count" >= 0)
        AND "internal_links_count" >= 0
        AND "external_links_count" >= 0
        AND "crawl_depth" >= 0
    )
);

CREATE TABLE "page_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "crawl_run_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "source_page_id" UUID NOT NULL,
    "target_page_id" UUID,
    "target_url" VARCHAR(2048) NOT NULL,
    "type" "PageLinkType" NOT NULL,
    "rel" JSONB NOT NULL DEFAULT '[]',
    "anchor_text" VARCHAR(2000),
    CONSTRAINT "page_links_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "crawl_frontier" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "crawl_run_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,
    "page_id" UUID,
    "url" VARCHAR(2048) NOT NULL,
    "normalized_url" VARCHAR(2048) NOT NULL,
    "path" VARCHAR(2048) NOT NULL,
    "depth" INTEGER NOT NULL,
    "discovery_source" "CrawlDiscoverySource" NOT NULL,
    "status" "CrawlFrontierStatus" NOT NULL DEFAULT 'DISCOVERED',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "queued_at" TIMESTAMPTZ(3),
    "processing_started_at" TIMESTAMPTZ(3),
    "processed_at" TIMESTAMPTZ(3),
    "skip_reason" VARCHAR(100),
    "error_code" VARCHAR(100),
    "error_message" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "crawl_frontier_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crawl_frontier_valid_numbers" CHECK ("depth" >= 0 AND "attempt_count" >= 0)
);

CREATE UNIQUE INDEX "crawl_runs_id_workspace_id_site_id_key"
    ON "crawl_runs"("id", "workspace_id", "site_id");
CREATE INDEX "crawl_runs_workspace_id_site_id_created_at_id_idx"
    ON "crawl_runs"("workspace_id", "site_id", "created_at" DESC, "id");
CREATE INDEX "crawl_runs_workspace_id_status_created_at_idx"
    ON "crawl_runs"("workspace_id", "status", "created_at");
CREATE INDEX "crawl_runs_site_id_status_created_at_idx"
    ON "crawl_runs"("site_id", "status", "created_at");
CREATE UNIQUE INDEX "crawl_runs_one_active_per_site_idx"
    ON "crawl_runs"("site_id")
    WHERE "status" IN ('QUEUED', 'RUNNING', 'CANCELLING');

CREATE UNIQUE INDEX "pages_id_workspace_id_site_id_key"
    ON "pages"("id", "workspace_id", "site_id");
CREATE UNIQUE INDEX "pages_site_id_normalized_url_key"
    ON "pages"("site_id", "normalized_url");
CREATE INDEX "pages_workspace_id_site_id_last_discovered_at_id_idx"
    ON "pages"("workspace_id", "site_id", "last_discovered_at" DESC, "id");
CREATE INDEX "pages_workspace_id_normalized_url_idx"
    ON "pages"("workspace_id", "normalized_url");

CREATE UNIQUE INDEX "page_snapshots_crawl_run_id_page_id_key"
    ON "page_snapshots"("crawl_run_id", "page_id");
CREATE INDEX "page_snapshots_workspace_id_site_id_created_at_id_idx"
    ON "page_snapshots"("workspace_id", "site_id", "created_at" DESC, "id");
CREATE INDEX "page_snapshots_page_id_created_at_id_idx"
    ON "page_snapshots"("page_id", "created_at" DESC, "id");
CREATE INDEX "page_snapshots_crawl_run_id_created_at_idx"
    ON "page_snapshots"("crawl_run_id", "created_at");

CREATE UNIQUE INDEX "page_links_crawl_run_id_source_page_id_target_url_type_key"
    ON "page_links"("crawl_run_id", "source_page_id", "target_url", "type");
CREATE INDEX "page_links_source_page_id_idx" ON "page_links"("source_page_id");
CREATE INDEX "page_links_target_page_id_idx" ON "page_links"("target_page_id");
CREATE INDEX "page_links_workspace_id_site_id_crawl_run_id_idx"
    ON "page_links"("workspace_id", "site_id", "crawl_run_id");

CREATE UNIQUE INDEX "crawl_frontier_crawl_run_id_normalized_url_key"
    ON "crawl_frontier"("crawl_run_id", "normalized_url");
CREATE INDEX "crawl_frontier_workspace_id_site_id_status_created_at_idx"
    ON "crawl_frontier"("workspace_id", "site_id", "status", "created_at");
CREATE INDEX "crawl_frontier_crawl_run_id_status_created_at_idx"
    ON "crawl_frontier"("crawl_run_id", "status", "created_at");
CREATE INDEX "crawl_frontier_status_processing_started_at_idx"
    ON "crawl_frontier"("status", "processing_started_at");
CREATE INDEX "crawl_frontier_page_id_idx" ON "crawl_frontier"("page_id");

ALTER TABLE "crawl_runs" ADD CONSTRAINT "crawl_runs_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_runs" ADD CONSTRAINT "crawl_runs_site_id_workspace_id_fkey"
    FOREIGN KEY ("site_id", "workspace_id") REFERENCES "sites"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pages" ADD CONSTRAINT "pages_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pages" ADD CONSTRAINT "pages_site_id_workspace_id_fkey"
    FOREIGN KEY ("site_id", "workspace_id") REFERENCES "sites"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_site_id_workspace_id_fkey"
    FOREIGN KEY ("site_id", "workspace_id") REFERENCES "sites"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_page_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("page_id", "workspace_id", "site_id") REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "page_snapshots" ADD CONSTRAINT "page_snapshots_crawl_run_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("crawl_run_id", "workspace_id", "site_id") REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "page_links" ADD CONSTRAINT "page_links_crawl_run_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("crawl_run_id", "workspace_id", "site_id") REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "page_links" ADD CONSTRAINT "page_links_source_page_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("source_page_id", "workspace_id", "site_id") REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "page_links" ADD CONSTRAINT "page_links_target_page_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("target_page_id", "workspace_id", "site_id") REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "crawl_frontier" ADD CONSTRAINT "crawl_frontier_crawl_run_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("crawl_run_id", "workspace_id", "site_id") REFERENCES "crawl_runs"("id", "workspace_id", "site_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crawl_frontier" ADD CONSTRAINT "crawl_frontier_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_frontier" ADD CONSTRAINT "crawl_frontier_site_id_workspace_id_fkey"
    FOREIGN KEY ("site_id", "workspace_id") REFERENCES "sites"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crawl_frontier" ADD CONSTRAINT "crawl_frontier_page_id_workspace_id_site_id_fkey"
    FOREIGN KEY ("page_id", "workspace_id", "site_id") REFERENCES "pages"("id", "workspace_id", "site_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION prevent_page_snapshot_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'page snapshots are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER page_snapshots_immutable
    BEFORE UPDATE OR DELETE ON "page_snapshots"
    FOR EACH ROW EXECUTE FUNCTION prevent_page_snapshot_mutation();
