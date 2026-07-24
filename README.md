# Smart SEO

Smart SEO — платформа для технического SEO-аудита. В текущем этапе реализован
продуктовый контур пользователя: вход владельца, workspace, проекты, сайты и основные
настройки сайта. Crawler, страницы, индексация, поисковые интеграции и позиции относятся
к следующим этапам и пока не запускаются.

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
| Swagger UI    | <http://localhost:3001/api/docs>            |
| API liveness  | <http://localhost:3001/api/v1/health/live>  |
| API readiness | <http://localhost:3001/api/v1/health/ready> |

Для локального входа используются `INITIAL_OWNER_EMAIL` и
`INITIAL_OWNER_PASSWORD` из `.env`. Не публикуйте development credentials.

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

Integration tests ожидают уже применённую Stage 1 migration:

```bash
DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm db:migrate
TEST_DATABASE_URL=postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test pnpm test:integration
```

PowerShell:

```powershell
$env:DATABASE_URL = 'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test'
pnpm db:migrate
$env:TEST_DATABASE_URL = 'postgresql://smartseo:smartseo_local@127.0.0.1:5432/smartseo_test'
pnpm test:integration
```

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
  worker/               NestJS context без Stage 2 jobs
packages/
  contracts/            Zod schemas и общие типы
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
только к NestJS API; API использует contracts/database; Prisma никогда не импортируется
в web; worker пока не содержит очередей или jobs.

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

## Граница Stage 1

В текущем этапе намеренно отсутствуют crawler и исходящие HTTP/DNS-запросы, SSRF
guard, `robots.txt`, sitemap, BullMQ queues/jobs, crawl runs, страницы и snapshots,
аудит/сравнение, Google/Yandex OAuth, индексация, keywords, ranks и SERP providers.
Добавление сайта выполняет только детерминированную локальную URL-нормализацию и
запись в PostgreSQL.
