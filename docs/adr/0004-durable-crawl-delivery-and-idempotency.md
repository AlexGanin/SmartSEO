# ADR 0004: надёжная доставка crawl jobs и идемпотентность

- Статус: принято
- Дата: 2026-07-24

## Контекст

PostgreSQL и Redis не имеют общей транзакции. Процесс может завершиться после записи `CrawlRun` или
frontier, но до enqueue, а BullMQ обеспечивает доставку как минимум один раз.

## Решение

PostgreSQL — источник истины, BullMQ — доставка сигналов. Persisted frontier хранит уникальный
`(crawlRunId, normalizedUrl)`, depth, source, состояние, попытки и типизированную причину
skip/failure. Partial unique index разрешает один active (`QUEUED`, `RUNNING`, `CANCELLING`) run на
site.

Очереди и job ID:

- `crawl-orchestration`: `crawl-run-{crawlRunId}`;
- `crawl-pages`: `crawl-page-{crawlRunId}-{frontierEntryId}`;
- `crawl-finalization`: `crawl-finalize-{crawlRunId}`.

Payload versioned, runtime-валидируется и содержит tenant IDs, request ID и idempotency key, но не
secrets/HTML. Claim frontier и переходы run выполняются условными атомарными запросами. Snapshot
имеет unique `(crawlRunId, pageId)` и не перезаписывается последующим run.

Reconciler повторно enqueue-ит `QUEUED` run и незавершённый frontier со стабильными ID, возвращает
stale processing entry в очередь и вызывает идемпотентную финализацию. Поэтому сбой между DB commit
и enqueue диагностируется и восстанавливается. Retry разрешён только для transient DNS/network,
429 и 5xx с bounded exponential backoff и jitter.

Initial discovery и сохранение `robots.txt` фиксируются одной транзакцией под advisory lock.
Существующий `robotsFetchedAt` служит durable marker завершения этой фазы. Reconciler повторно
enqueue-ит также `RUNNING` run без marker, а finalizer под тем же lock не может завершить такой run.
Это исключает преждевременный `COMPLETED` в окне между claim orchestration и созданием frontier.

Отмена атомарно переводит run в `CANCELLING`; worker прекращает discovery/enqueue, по возможности
abort-ит активный transport и завершает run как `CANCELLED`.

## Последствия

Повторная доставка любого job — no-op либо продолжение сохранённого состояния. Счётчики
пересчитываются/сверяются по сохранённым frontier и snapshots, поэтому прогресс переживает restart.
Redis нельзя заменять in-memory очередью.
