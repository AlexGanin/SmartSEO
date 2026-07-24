CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');
CREATE TYPE "SiteStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ERROR');
CREATE TYPE "SiteDefaultScheme" AS ENUM ('HTTP', 'HTTPS');

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(320) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspaces" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'Europe/Moscow',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workspace_members" (
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("workspace_id", "user_id")
);

CREATE TABLE "projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000),
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "base_url" VARCHAR(2048) NOT NULL,
    "normalized_host" VARCHAR(320) NOT NULL,
    "status" "SiteStatus" NOT NULL DEFAULT 'ACTIVE',
    "default_scheme" "SiteDefaultScheme" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "site_settings" (
    "site_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "crawl_enabled" BOOLEAN NOT NULL DEFAULT true,
    "schedule_cron" VARCHAR(255),
    "max_pages" INTEGER NOT NULL DEFAULT 10000,
    "max_depth" INTEGER NOT NULL DEFAULT 20,
    "requests_per_second" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "concurrency" INTEGER NOT NULL DEFAULT 3,
    "request_timeout_ms" INTEGER NOT NULL DEFAULT 20000,
    "respect_robots_txt" BOOLEAN NOT NULL DEFAULT true,
    "follow_subdomains" BOOLEAN NOT NULL DEFAULT false,
    "allowed_hosts" JSONB NOT NULL DEFAULT '[]',
    "excluded_path_patterns" JSONB NOT NULL DEFAULT '[]',
    "ignored_query_params" JSONB NOT NULL DEFAULT '["utm_*", "gclid", "yclid"]',
    "user_agent" VARCHAR(255) NOT NULL DEFAULT 'SmartSEOBot/1.0',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("site_id")
);

CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_session_id" UUID,
    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");
CREATE INDEX "workspace_members_user_id_workspace_id_idx" ON "workspace_members"("user_id", "workspace_id");
CREATE INDEX "workspace_members_workspace_id_role_idx" ON "workspace_members"("workspace_id", "role");
CREATE UNIQUE INDEX "projects_id_workspace_id_key" ON "projects"("id", "workspace_id");
CREATE INDEX "projects_workspace_id_status_created_at_idx" ON "projects"("workspace_id", "status", "created_at");
CREATE INDEX "projects_active_workspace_created_idx" ON "projects"("workspace_id", "created_at" DESC, "id") WHERE "deleted_at" IS NULL AND "status" = 'ACTIVE';
CREATE UNIQUE INDEX "sites_id_workspace_id_key" ON "sites"("id", "workspace_id");
CREATE UNIQUE INDEX "sites_project_id_normalized_host_key" ON "sites"("project_id", "normalized_host");
CREATE INDEX "sites_workspace_id_project_id_status_idx" ON "sites"("workspace_id", "project_id", "status");
CREATE INDEX "sites_active_project_created_idx" ON "sites"("workspace_id", "project_id", "created_at" DESC, "id") WHERE "deleted_at" IS NULL;
CREATE INDEX "site_settings_workspace_id_site_id_idx" ON "site_settings"("workspace_id", "site_id");
CREATE UNIQUE INDEX "site_settings_site_id_workspace_id_key" ON "site_settings"("site_id", "workspace_id");
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");
CREATE UNIQUE INDEX "auth_sessions_replaced_by_session_id_key" ON "auth_sessions"("replaced_by_session_id");
CREATE INDEX "auth_sessions_user_id_revoked_at_expires_at_idx" ON "auth_sessions"("user_id", "revoked_at", "expires_at");
CREATE INDEX "auth_sessions_family_id_revoked_at_idx" ON "auth_sessions"("family_id", "revoked_at");
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");
CREATE INDEX "auth_sessions_active_sid_idx" ON "auth_sessions"("id", "user_id", "expires_at") WHERE "revoked_at" IS NULL;

ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sites" ADD CONSTRAINT "sites_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sites" ADD CONSTRAINT "sites_project_id_workspace_id_fkey"
    FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_site_id_workspace_id_fkey"
    FOREIGN KEY ("site_id", "workspace_id") REFERENCES "sites"("id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_replaced_by_session_id_fkey"
    FOREIGN KEY ("replaced_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
