# ADR 0006: расписания обхода через BullMQ Job Scheduler

- Статус: принято
- Дата: 2026-07-24

## Контекст

Расписание хранится в PostgreSQL, а его исполнение — в Redis/BullMQ. Между изменением
настроек и обновлением Redis нет общей транзакции. Несколько worker-процессов могут
одновременно увидеть одно расписание, а повторная доставка schedule tick не должна
создавать дублирующий `CrawlRun`.

## Решение

Worker использует официальный BullMQ Job Scheduler API (`upsertJobScheduler`,
`removeJobScheduler`, `getJobSchedulers`), а не deprecated repeatable jobs. Для сайта
применяется стабильный scheduler ID `site-crawl-{siteId}` в очереди
`crawl-maintenance`; job называется `crawl-schedule-tick`.

API только валидирует и сохраняет cron. Используется стандартный пятикомпонентный cron,
IANA timezone workspace и минимальный фактический интервал один час с учётом DST.
Изменение cron или `crawlEnabled` атомарно увеличивает `schedule_revision`.

Worker при старте и периодически reconciles PostgreSQL с BullMQ. Успешная регистрация
фиксирует registered revision, время, следующий запуск и очищает typed error. Payload
содержит revision; устаревший tick игнорируется. Schedule tick получает стабильный
idempotency key из BullMQ job ID, а `crawl_runs.schedule_tick_id` уникален.
Существующий partial unique index одного active run на сайт закрывает гонку между
ручным и плановым запуском. Пропущенные во время простоя интервалы не догоняются.

## Последствия

PostgreSQL остаётся источником истины, Redis можно восстановить reconciliation-ом.
API не зависит от доступности Redis при сохранении настроек. Состояние `PENDING`,
`ACTIVE`, `ERROR` или `DISABLED`, следующая дата и typed error видимы пользователю.
