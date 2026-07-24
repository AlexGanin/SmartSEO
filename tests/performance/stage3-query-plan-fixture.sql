\set ON_ERROR_STOP on

INSERT INTO workspaces (id, name, slug, timezone, updated_at)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Perf workspace',
  'perf-workspace',
  'Europe/Moscow',
  now()
);

INSERT INTO projects (id, workspace_id, name, updated_at)
VALUES (
  '22222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111',
  'Perf project',
  now()
);

INSERT INTO sites (
  id,
  workspace_id,
  project_id,
  name,
  base_url,
  normalized_host,
  default_scheme,
  updated_at
)
VALUES (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  'Perf site',
  'https://perf.example.test/',
  'perf.example.test',
  'HTTPS',
  now()
);

INSERT INTO site_settings (site_id, workspace_id, allowed_hosts, updated_at)
VALUES (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111',
  '["perf.example.test"]'::jsonb,
  now()
);

INSERT INTO crawl_runs (
  id,
  workspace_id,
  site_id,
  trigger,
  status,
  started_at,
  finished_at,
  discovered_count,
  processed_count,
  success_count,
  is_full_crawl,
  coverage_issues,
  created_at
)
SELECT
  md5('run-' || series)::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'MANUAL',
  'COMPLETED',
  now() - (2001 - series) * interval '1 hour',
  now() - (2001 - series) * interval '1 hour' + interval '5 minutes',
  50000,
  50000,
  49500,
  true,
  '[]'::jsonb,
  now() - (2001 - series) * interval '1 hour'
FROM generate_series(1, 2000) AS series;

INSERT INTO crawl_run_summaries (
  crawl_run_id,
  workspace_id,
  site_id,
  baseline_crawl_run_id,
  comparison_state,
  removals_suppressed,
  coverage_issues,
  known_pages,
  indexable_pages,
  http_2xx,
  http_3xx,
  http_4xx,
  http_5xx,
  fetch_errors,
  noindex_pages,
  robots_blocked_pages,
  canonical_to_other_pages,
  added_pages,
  removed_pages,
  changed_pages,
  created_at
)
SELECT
  md5('run-' || series)::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  CASE WHEN series = 1 THEN NULL ELSE md5('run-' || (series - 1))::uuid END,
  CASE
    WHEN series = 1 THEN 'NO_BASELINE'::"CrawlComparisonState"
    ELSE 'COMPLETE'::"CrawlComparisonState"
  END,
  false,
  '[]'::jsonb,
  50000,
  42000,
  47000,
  1000,
  1500,
  500,
  500,
  1200,
  300,
  50,
  20,
  120,
  75,
  now() - (2001 - series) * interval '1 hour' + interval '5 minutes'
FROM generate_series(1, 2000) AS series;

INSERT INTO pages (
  id,
  workspace_id,
  site_id,
  url,
  normalized_url,
  path,
  first_discovered_at,
  last_discovered_at,
  last_checked_at
)
SELECT
  md5('page-' || series)::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  'https://perf.example.test' ||
    CASE
      WHEN series % 1000 = 0 THEN '/catalog/target-fragment-' || series
      ELSE '/catalog/page-' || series
    END,
  'https://perf.example.test' ||
    CASE
      WHEN series % 1000 = 0 THEN '/catalog/target-fragment-' || series
      ELSE '/catalog/page-' || series
    END,
  CASE
    WHEN series % 1000 = 0 THEN '/catalog/target-fragment-' || series
    ELSE '/catalog/page-' || series
  END,
  now() - interval '30 days',
  now(),
  now() - (series % 10000) * interval '1 second'
FROM generate_series(1, 50000) AS series;

INSERT INTO page_audit_states (
  page_id,
  workspace_id,
  site_id,
  latest_crawl_run_id,
  http_status,
  title,
  is_indexable,
  indexability_reasons,
  discovery_source,
  canonical_url,
  canonical_to_other,
  robots_allowed,
  has_noindex,
  has_fetch_error,
  last_checked_at,
  updated_at
)
SELECT
  md5('page-' || series)::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  md5('run-2000')::uuid,
  CASE
    WHEN series % 20 = 0 THEN 404
    WHEN series % 33 = 0 THEN 301
    WHEN series % 97 = 0 THEN 503
    ELSE 200
  END,
  'Page title ' || series,
  series % 20 <> 0,
  '[]'::jsonb,
  CASE
    WHEN series % 2 = 0 THEN 'SITEMAP'::"CrawlDiscoverySource"
    ELSE 'LINK'::"CrawlDiscoverySource"
  END,
  'https://perf.example.test/catalog/page-' || series,
  false,
  true,
  false,
  series % 211 = 0,
  now() - (series % 10000) * interval '1 second',
  now()
FROM generate_series(1, 50000) AS series;

INSERT INTO page_snapshots (
  id,
  workspace_id,
  site_id,
  page_id,
  crawl_run_id,
  fetched_url,
  final_url,
  http_status,
  title,
  h1,
  meta_robots,
  x_robots_tag,
  crawl_depth,
  discovery_source,
  robots_allowed,
  is_indexable,
  indexability_reasons,
  created_at
)
SELECT
  md5('snap-' || series)::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  md5('page-1')::uuid,
  md5('run-' || series)::uuid,
  'https://perf.example.test/catalog/page-1',
  'https://perf.example.test/catalog/page-1',
  200,
  'Page title version ' || series,
  '[]'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  1,
  'LINK',
  true,
  true,
  '[]'::jsonb,
  now() - (2001 - series) * interval '1 hour'
FROM generate_series(1, 2000) AS series;

INSERT INTO crawl_run_changes (
  id,
  crawl_run_id,
  baseline_crawl_run_id,
  workspace_id,
  site_id,
  page_id,
  codes,
  changes,
  created_at
)
SELECT
  md5('change-' || series)::uuid,
  md5('run-2000')::uuid,
  md5('run-1999')::uuid,
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333',
  md5('page-' || series)::uuid,
  CASE
    WHEN series % 3 = 0 THEN '["ADDED"]'::jsonb
    WHEN series % 3 = 1 THEN '["REMOVED"]'::jsonb
    ELSE '["TITLE_CHANGED"]'::jsonb
  END,
  '[]'::jsonb,
  now() - (series % 1000) * interval '1 millisecond'
FROM generate_series(1, 50000) AS series;

ANALYZE;
