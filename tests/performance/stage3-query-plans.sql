\set ON_ERROR_STOP on

\echo 'URL substring search'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.normalized_url
FROM pages AS p
WHERE p.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND p.site_id = '33333333-3333-4333-8333-333333333333'
  AND p.normalized_url ILIKE '%target-fragment%'
ORDER BY p.normalized_url ASC, p.id ASC
LIMIT 51;

\echo 'Default pages table'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.url, state.http_status, state.last_checked_at
FROM page_audit_states AS state
INNER JOIN pages AS p
  ON p.id = state.page_id
 AND p.workspace_id = state.workspace_id
 AND p.site_id = state.site_id
WHERE state.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND state.site_id = '33333333-3333-4333-8333-333333333333'
ORDER BY state.last_checked_at DESC NULLS LAST, p.id DESC
LIMIT 51;

\echo 'HTTP-filtered pages table'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.url, state.http_status
FROM page_audit_states AS state
INNER JOIN pages AS p
  ON p.id = state.page_id
 AND p.workspace_id = state.workspace_id
 AND p.site_id = state.site_id
WHERE state.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND state.site_id = '33333333-3333-4333-8333-333333333333'
  AND state.http_status BETWEEN 400 AND 499
ORDER BY state.http_status ASC, p.id ASC
LIMIT 51;

\echo 'Crawl history'
EXPLAIN (ANALYZE, BUFFERS)
SELECT run.id, run.created_at, summary.comparison_state
FROM crawl_runs AS run
LEFT JOIN crawl_run_summaries AS summary
  ON summary.crawl_run_id = run.id
 AND summary.workspace_id = run.workspace_id
 AND summary.site_id = run.site_id
WHERE run.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND run.site_id = '33333333-3333-4333-8333-333333333333'
ORDER BY run.created_at DESC, run.id DESC
LIMIT 21;

\echo 'Page snapshot history'
EXPLAIN (ANALYZE, BUFFERS)
SELECT snapshot.id, snapshot.created_at, run.status
FROM page_snapshots AS snapshot
INNER JOIN crawl_runs AS run
  ON run.id = snapshot.crawl_run_id
 AND run.workspace_id = snapshot.workspace_id
 AND run.site_id = snapshot.site_id
WHERE snapshot.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND snapshot.site_id = '33333333-3333-4333-8333-333333333333'
  AND snapshot.page_id = md5('page-1')::uuid
ORDER BY snapshot.created_at DESC, snapshot.id DESC
LIMIT 51;

\echo 'Typed crawl changes'
EXPLAIN (ANALYZE, BUFFERS)
SELECT change.id, change.page_id, page.url, change.codes
FROM crawl_run_changes AS change
INNER JOIN pages AS page
  ON page.id = change.page_id
 AND page.workspace_id = change.workspace_id
 AND page.site_id = change.site_id
WHERE change.crawl_run_id = md5('run-2000')::uuid
  AND change.workspace_id = '11111111-1111-4111-8111-111111111111'
  AND change.site_id = '33333333-3333-4333-8333-333333333333'
  AND change.codes @> '["ADDED"]'::jsonb
ORDER BY change.created_at ASC, change.id ASC
LIMIT 51;

\echo 'Latest dashboard summary'
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM crawl_run_summaries
WHERE workspace_id = '11111111-1111-4111-8111-111111111111'
  AND site_id = '33333333-3333-4333-8333-333333333333'
ORDER BY created_at DESC, crawl_run_id DESC
LIMIT 1;
