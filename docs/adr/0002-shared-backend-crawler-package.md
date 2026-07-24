# ADR 0002: единая backend-граница crawler

- Статус: принято
- Дата: 2026-07-24

## Контекст

API и worker должны одинаково нормализовать URL, а worker дополнительно выполняет сетевую
валидацию, robots/sitemap и HTML-анализ. Две реализации нормализации создадут расхождение
идентичности `Page`, job ID и crawl scope.

## Решение

Создать Node-only пакет `@smart-seo/crawler`. Он владеет:

- детерминированной URL-нормализацией и host scope;
- SSRF policy, DNS resolver и закреплённым за проверенным IP Undici transport;
- robots.txt, sitemap/gzip и HTML extraction;
- безопасными типизированными ошибками crawler.

`apps/api` использует только чистую нормализацию и queue constants. Сетевой transport вызывается
только из `apps/worker`. Framework-free REST и job payload schemas остаются в
`@smart-seo/contracts`; Prisma остаётся в `@smart-seo/database`.

Граф зависимостей однонаправленный: `contracts/database/crawler -> api|worker`, а web зависит
только от contracts/UI.

## Последствия

Один набор table-driven тестов фиксирует идентичность URL для API и worker. Пакет не экспортирует
NestJS, Prisma или React и не может запускать crawler из API.
