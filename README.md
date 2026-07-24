# Smart SEO

Smart SEO — платформа для технического SEO-аудита. В текущем этапе реализованы
продуктовый контур пользователя и безопасный асинхронный crawler: вход владельца,
workspace, проекты, сайты, настройки, запуски обхода, прогресс, страницы и неизменяемые
snapshots. Stage 3 добавляет реальный dashboard аудита, пагинируемые страницы и историю,
сравнение полных обходов и периодические запуски. Поисковые интеграции, фактическая
индексация и позиции относятся к следующим этапам.

## Что реализовано в Stage 1

- `apps/web` — Next.js App Router, русский адаптивный интерфейс и защищённая область;
- `apps/api` — NestJS REST API, OpenAPI, cookie-auth, CSRF и tenant authorization;
- `apps/worker` — отдельный долгоживущий Nest application context без business jobs;
- `packages/contracts` — framework-free Zod-контракты API;
- `packages/database` — Prisma/PostgreSQL schema, первая migration и seed владельца;
- `packages/ui` — общие доступные React-компоненты;
- PostgreSQL и Redis в Docker Compose;
- unit, PostgreSQL integration, component и Playwright E2E tests.

Публичной регистрации нет. Первый владелец и его workspace создаются отдельной
idempotent seed-командой.

## Что реализовано в Stage 2

- `apps/api` создаёт и отменяет `CrawlRun`, сразу отвечает `202 Accepted` и предоставляет
  tenant-scoped cursor pagination для запусков, страниц и snapshots;
- `apps/worker` обрабатывает три BullMQ-очереди: `crawl-orchestration`, `crawl-pages` и
  `crawl-finalization`;
- `packages/crawler` содержит единственную реализацию URL-нормализации, scope policy,
  DNS-pinned Undici transport, SSRF guard, `robots.txt`, sitemap/gzip и HTML extraction;
- PostgreSQL хранит источник истины: durable frontier, счётчики, статусы, страницы,
  неизменяемые snapshots и ссылки;
- стабильные job ID, идемпотентные database transitions и periodic recovery закрывают
  разрыв между commit в PostgreSQL и enqueue в Redis;
- страница сайта запускает и отменяет сканирование, восстанавливает прогресс после
  перезагрузки и показывает итоговую сводку;
- crawler не исполняет JavaScript и не передаёт cookies или Authorization на целевые сайты.

## Что реализовано в Stage 3

- dashboard сайта читает сохранённую сводку последнего завершённого обхода и не
  пересчитывает все snapshots при открытии;
- список известных страниц использует server-side cursor pagination, индексируемый поиск
  URL, фильтры и стабильную сортировку; воспроизводимое состояние хранится в query string;
- карточка страницы показывает последнюю попытку, последнее успешное SEO-состояние и
  пагинируемую историю snapshots;
- история CrawlRun и детали запуска содержат прогресс, безопасные диагностики и
  append-only сравнение с предыдущим пригодным полным обходом;
- `PageAuditState`, `CrawlRunSummary` и `CrawlRunChange` образуют read model для объёма до
  100 000 известных URL без N+1 и client-side загрузки всех страниц;
- worker регистрирует периодические обходы официальным BullMQ Job Scheduler, восстанавливает
  регистрации после restart и использует обычный безопасный crawler flow;
- cron хранится в настройках сайта, исполняется в timezone workspace и не может запускаться
  чаще одного раза в час.

## Требования

| Инструмент | Поддерживаемая версия              |
| ---------- | ---------------------------------- |
| Node.js    | `>=24.18.0 <25`                    |
| pnpm       | `>=11.16.0 <12`                    |
| Docker     | Docker Engine/Desktop с Compose v2 |

Проверьте окружение:

```bash
node --version
pnpm --version
docker compose version
docker info
```

Не понижайте `engines`: Node.js и pnpm зафиксированы для воспроизводимой сборки.

## Первый запуск

1. Создайте локальный env-файл:

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   Bash:

   ```bash
   cp .env.example .env
   ```

   Значения `.env.example` предназначены только для локальной разработки. Перед
   production-запуском замените все четыре auth/CSRF secrets случайными независимыми
   значениями длиной не менее 32 байт и задайте реальные данные первого владельца.
   Production startup отклоняет пустые, короткие, совпадающие и `dev-only` secrets.
   Для production `WEB_URL` обязан использовать HTTPS. Если API находится за reverse
   proxy, задайте точное число доверенных hop в `TRUST_PROXY_HOPS`; значение `0` не
   доверяет клиентскому `X-Forwarded-For` и безопасно для прямого локального запуска.

2. Установите зафиксированные зависимости:

   ```bash
   pnpm install --frozen-lockfile
   ```

3. Поднимите PostgreSQL и Redis:

   ```bash
   pnpm infra:config
   pnpm infra:up
   docker compose ps
   ```

   Оба сервиса должны перейти в состояние `healthy`; порты публикуются только на
   `127.0.0.1`.

4. Примените migration, сгенерируйте Prisma Client и выполните seed:

   ```bash
   pnpm db:migrate
   pnpm db:generate
   pnpm db:seed
   ```

   `db:seed` можно безопасно повторять: существующий пароль не меняется, дубли
   пользователя/workspace/membership не создаются. Смена пароля не спрятана в seed.

5. Запустите приложения:

   ```bash
   pnpm dev
   ```

   Или в отдельных терминалах:

   ```bash
   pnpm dev:web
   pnpm dev:api
   pnpm dev:worker
   ```

## Адреса

| Назначение    | URL                                         |
| ------------- | ------------------------------------------- |
| Login         | <http://localhost:3000/login>               |
| Dashboard     | <http://localhost:3000/dashboard>           |
| Projects      | <http://localhost:3000/projects>            |
| Site overview | `/sites/{siteId}/overview`                  |
| Site pages    | `/sites/{siteId}/pages`                     |
| Crawl history | `/sites/{siteId}/crawls`                    |
| Site settings | `/sites/{siteId}/settings`                  |
| Swagger UI    | <http://localhost:3001/api/docs>            |
| API liveness  | <http://localhost:3001/api/v1/health/live>  |
| API readiness | <http://localhost:3001/api/v1/health/ready> |

Для локального входа используются `INITIAL_OWNER_EMAIL` и
`INITIAL_OWNER_PASSWORD` из `.env`. Не публикуйте development credentials.

## Crawler и локальная проверка

Production crawler разрешает только `http`/`https` на портах `80` и `443`. Каждый
исходный URL и каждый redirect заново проходит DNS-разрешение и проверку всех A/AAAA
адресов. Loopback, private, link-local, multicast, unspecified, documentation/service
и metadata ranges, включая IPv4-mapped IPv6, блокируются до соединения. Проверенный IP
закрепляется за socket, а исходные `Host` и TLS SNI сохраняются.
Redirect дополнительно обязан оставаться в разрешённом crawl scope; для page-запросов
каждый redirect target проверяется по `robots.txt` его фактического origin до перехода.
При загрузке самого `robots.txt` redirect сохраняет исходный origin и путь `/robots.txt`.

`ALLOW_PRIVATE_CRAWL_TARGETS=true` предназначен только для контролируемых development и
test HTTP fixtures. Значение по умолчанию — `false`; production startup отклоняет
включённый escape hatch. Таймауты и лимиты размера находятся в `.env.example`.

После запуска PostgreSQL и Redis примените все migrations, запустите API, web и worker,
затем откройте страницу сайта:

```bash
pnpm infra:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Кнопка «Запустить сканирование» создаёт фоновый запуск. API не загружает сайт и не
анализирует HTML в HTTP request lifecycle.

Плановые запуски также выполняются только worker-процессом. API валидирует и сохраняет
желаемое расписание, а worker reconciles его с BullMQ по стабильному scheduler ID. Для
работы расписаний Redis и worker должны быть постоянно доступны; открытый браузер не нужен.

## Audit API и сравнение

Основные Stage 3 endpoints:

- `GET /api/v1/sites/:siteId/dashboard`;
- `GET /api/v1/sites/:siteId/pages`;
- `GET /api/v1/pages/:pageId`;
- `GET /api/v1/pages/:pageId/snapshots`;
- `GET /api/v1/sites/:siteId/crawl-runs`;
- `GET /api/v1/crawl-runs/:crawlRunId`;
- `GET /api/v1/crawl-runs/:crawlRunId/changes`.

Все списки ограничены сервером и используют непрозрачный cursor. Membership проверяется до
чтения данных; чужие site/page/run не раскрываются.

Сравнение материализуется один раз при финализации. Baseline — предыдущий завершённый
полный и removal-safe CrawlRun того же сайта. Fetch error, достижение `maxPages`/`maxDepth`,
усечённый sitemap/набор ссылок или другая неполнота переводят сравнение в `PARTIAL` и
полностью подавляют `REMOVED`. Failed и cancelled runs не становятся baseline.

Migration Stage 3 включает `pg_trgm` и GIN-индекс для substring-поиска URL. В production
роль, применяющая migrations, должна иметь право выполнить
`CREATE EXTENSION IF NOT EXISTS pg_trgm`.

## Auth и безопасность

- Пароли хешируются Argon2id (`64 MiB`, три итерации, одна lane).
- Access JWT живёт 15 минут; opaque refresh token — 30 дней.
- Access и refresh передаются только host-only `HttpOnly` cookies.
- В PostgreSQL хранится только HMAC digest refresh token.
- Refresh token ротируется при каждом refresh; повторное использование старого token
  отзывает всю его family.
- Logout отзывает server session, поэтому связанный access token перестаёт работать
  сразу.
- Каждая mutation требует signed double-submit CSRF token и точное совпадение
  `Origin` с `WEB_URL`.
- Production cookies используют `Secure`, `SameSite=Lax`, `Path=/`, без `Domain` и с
  `__Host-` prefix.
- Production API принимает только HTTPS `WEB_URL`; доверие к адресу клиента за reverse
  proxy включается только явным целым `TRUST_PROXY_HOPS`, а не произвольным forwarded
  header.
- Любой доступ к project/site/settings проверяет workspace membership на сервере.
  `OWNER`/`ADMIN` могут изменять данные, `MEMBER`/`VIEWER` имеют read-only доступ.

Архитектурное решение описано в
[`docs/adr/0001-cookie-auth-refresh-rotation-and-csrf.md`](docs/adr/0001-cookie-auth-refresh-rotation-and-csrf.md).

## Проверки

Статические проверки, unit/component tests и build:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:component
pnpm build
```

PostgreSQL integration и E2E tests используют отдельную disposable database, имя
которой содержит `test`. После `pnpm infra:up` создайте её один раз:

```bash
docker compose exec postgres createdb -U smartseo smartseo_test
```

Integration tests ожидают уже применённые Stage 1–3 migrations:

```bash
DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm db:migrate
TEST_DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm test:integration
TEST_DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm --filter @smart-seo/worker test
TEST_DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test TEST_REDIS_URL=redis://127.0.0.1:6379/15 pnpm --filter @smart-seo/worker test
```

PowerShell:

```powershell
$env:DATABASE_URL = 'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test'
pnpm db:migrate
$env:TEST_DATABASE_URL = 'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test'
pnpm test:integration
pnpm --filter @smart-seo/worker test
$env:TEST_REDIS_URL = 'redis://127.0.0.1:6379/15'
pnpm --filter @smart-seo/worker test
```

Без `TEST_REDIS_URL` Redis/BullMQ integration suite безопасно пропускается; для полной
проверки очередей нужен отдельный disposable Redis database.

Установите Chromium один раз и запустите критический E2E-сценарий. Global setup сам
применяет migration и дважды выполняет idempotent seed в указанной test database:

```bash
pnpm test:e2e:install
PLAYWRIGHT_DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm test:e2e
```

PowerShell:

```powershell
pnpm test:e2e:install
$env:PLAYWRIGHT_DATABASE_URL = 'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test'
pnpm test:e2e
```

Полный workspace test script остаётся доступен:

```bash
pnpm test
pnpm check
```

## Остановка и явный reset development database

Обычная остановка сохраняет данные:

```bash
pnpm infra:down
```

Следующая команда **необратимо удаляет локальные PostgreSQL и Redis volumes**. Она
намеренно не включена ни в один автоматический script:

```bash
docker compose --env-file .env down --volumes
```

Выполняйте её только когда действительно нужен чистый development database, затем
повторите `pnpm infra:up`, `pnpm db:migrate` и `pnpm db:seed`.

## Структура

```text
apps/
  api/                  NestJS business API
  web/                  Next.js App Router
  worker/               BullMQ crawl processors, audit finalization и scheduler
packages/
  contracts/            Zod schemas и общие типы
  crawler/              Backend-only crawler и безопасный HTTP transport
  database/             Prisma schema, migration, seed, client factory
  eslint-config/        Flat ESLint configs
  typescript-config/    Strict TypeScript configs
  ui/                   Общие React-компоненты
docs/adr/               Зафиксированные архитектурные решения
compose.yaml
pnpm-workspace.yaml
turbo.json
```

Dependency graph остаётся однонаправленным: web использует contracts/UI и обращается
только к NestJS API; API использует contracts/database/crawler только для DTO и queue
delivery, но не выполняет HTTP crawling; worker использует crawler/contracts/database.
Prisma и backend-only crawler никогда не импортируются в web.

## Проверенные stable-версии Stage 1

Перед изменением manifests версии сверены с npm registry и официальной документацией:

- Argon2 `0.45.1`, JOSE `6.2.4`;
- Helmet `8.3.0`, cookie-parser `1.4.7`, csrf-csrf `4.0.3`;
- NestJS Throttler `6.5.0`;
- React Hook Form `7.82.0`, resolvers `5.4.0`, TanStack Query `5.101.4`;
- Playwright `1.61.1`, axe-core Playwright `4.12.1`.

Остальные exact-версии находятся в `pnpm-workspace.yaml`.
`lucide-react` зафиксирован на стабильной `1.25.0`: стабильная `1.26.0` была опубликована
в день реализации и ещё не прошла настроенное pnpm окно supply-chain quarantine.

## Проверенные stable-версии Stage 2

Перед изменением manifests версии сверены с npm registry и официальной документацией:

- NestJS BullMQ `11.0.4`;
- BullMQ `5.80.10`;
- Undici `8.8.0`, Cheerio `1.2.0`;
- fast-xml-parser `5.10.1`, robots-parser `3.0.1`, ipaddr.js `2.4.0`.

BullMQ `5.80.10` выбран вместо опубликованной в день реализации стабильной `5.81.1`,
потому что новая версия ещё не прошла настроенное pnpm окно supply-chain quarantine.

## Проверенные stable-версии Stage 3

Перед изменением manifests версии сверены с npm registry и официальной документацией:

- TanStack React Table `8.21.3`;
- cron-parser `5.6.2`.

BullMQ остаётся на совместимой стабильной `5.80.10`; используется официальный Job
Scheduler API версии 5, а deprecated repeatable jobs не используются.

## Граница Stage 3

Stage 3 намеренно не содержит фактическую индексацию в поисковиках, Google Search Console,
Яндекс Вебмастер, OAuth поисковиков, keywords, rank tracking, SERP providers, CSV export
или JavaScript rendering. Поле `isIndexable` — результат собственного технического
анализа и не означает присутствие страницы в Google или Яндексе. Crawler не является
браузерным: JavaScript не исполняется, а сохранённый HTML не отображается как доверенный
UI-контент.
