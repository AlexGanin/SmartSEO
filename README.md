# Smart SEO

Smart SEO — будущая платформа для технического SEO-аудита, мониторинга индексации и
истории позиций. Сейчас реализован только этап 0: запускаемый фундамент монорепозитория
без авторизации, бизнес-CRUD, crawler, очередей и внешних интеграций.

## Что входит в этап 0

- `apps/web` — Next.js App Router и минимальный русский smoke-экран;
- `apps/api` — NestJS REST API, Swagger и честные health checks;
- `apps/worker` — отдельный долгоживущий Nest application context без business jobs;
- `packages/contracts` — независимые от фреймворков Zod-контракты health API;
- `packages/database` — Prisma 7/PostgreSQL client factory без моделей и миграций;
- `packages/ui` — минимальный shadcn-style UI foundation;
- общие строгие TypeScript и ESLint-конфигурации;
- PostgreSQL и Redis в Docker Compose.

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
```

Node.js 24 выбран как LTS-поколение из технического задания. Точная версия pnpm
зафиксирована в `packageManager`, поэтому менеджеры версий и Corepack-совместимые
инструменты могут выбрать её автоматически.

## Первый запуск

1. Создайте локальный env-файл. Значения в примере предназначены только для разработки:

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   Bash:

   ```bash
   cp .env.example .env
   ```

2. Установите строго зафиксированные зависимости:

   ```bash
   pnpm install --frozen-lockfile
   ```

3. Проверьте Compose-конфигурацию и поднимите инфраструктуру:

   ```bash
   pnpm infra:config
   pnpm infra:up
   docker compose ps
   ```

   `postgres` и `redis` должны перейти в состояние `healthy`. Порты публикуются только
   на `127.0.0.1`.

4. Запустите приложения в отдельных терминалах:

   ```bash
   pnpm dev:web
   pnpm dev:api
   pnpm dev:worker
   ```

   Либо запустите весь workspace одной командой:

   ```bash
   pnpm dev
   ```

## Адреса

| Назначение    | URL                                         |
| ------------- | ------------------------------------------- |
| Web           | <http://127.0.0.1:3000>                     |
| API liveness  | <http://127.0.0.1:3001/api/v1/health/live>  |
| API readiness | <http://127.0.0.1:3001/api/v1/health/ready> |
| Swagger UI    | <http://127.0.0.1:3001/api/docs>            |

`live` подтверждает, что API-процесс работает. `ready` выполняет реальные `SELECT 1` в
PostgreSQL и `PING` в Redis: он возвращает `200`, только если обе обязательные
зависимости доступны, и `503` с состояниями `down`, если хотя бы одна недоступна или
не настроена. Текст внутренних ошибок и connection strings в ответ не попадают.

## Проверки

Полный локальный CI-набор:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Или одной командой без проверки форматирования:

```bash
pnpm check
```

Тестовый фундамент использует Jest + Supertest для API/worker и Vitest + Testing
Library для web. Playwright пока не добавлен: на этапе 0 нет содержательного
пользовательского E2E-сценария, а фиктивная E2E-конфигурация запрещена.

Prisma Client генерируется автоматически при сборке database package. Отдельный запуск:

```bash
pnpm db:generate
```

Команда генерации не требует работающей базы. Команды будущих миграций потребуют
настоящий `DATABASE_URL`; моделей и миграций этапа 1 сейчас нет.

## Остановка инфраструктуры

```bash
pnpm infra:down
```

Именованные volumes сохраняют локальные данные. Чтобы удалить volumes, разработчик
должен отдельно и осознанно выполнить `docker compose down --volumes`; корневой script
этого не делает.

## Структура

```text
apps/
  api/                  NestJS REST API
  web/                  Next.js App Router
  worker/               NestJS application context
packages/
  contracts/            Zod-схемы и общие типы
  database/             Prisma/PostgreSQL foundation
  eslint-config/        Flat ESLint configs
  typescript-config/    Strict TypeScript configs
  ui/                   Общие React-компоненты
infrastructure/
  docker/               Материалы локальной инфраструктуры
compose.yaml
pnpm-workspace.yaml
turbo.json
```

Dependency graph однонаправленный: web использует только UI, API использует contracts
и database, а worker пока не имеет внутренних runtime-зависимостей. Shared packages не
импортируют приложения.

## Проверенные версии и решения

Актуальные stable-версии сверены с официальной документацией и npm registry перед
созданием lock-файла. Полный список находится в `pnpm-workspace.yaml`.

- Node.js `24.18.0` — актуальный LTS релиз ветки 24;
- pnpm `11.16.0`, Turborepo `2.10.6`;
- Next.js `16.2.11`, React `19.2.8`, Tailwind CSS `4.3.3`;
- NestJS `11.1.28`;
- Prisma `7.9.0` с обязательным в Prisma 7 adapter `@prisma/adapter-pg`;
- PostgreSQL image `18.4-alpine`, Redis image `8.8.0-alpine`;
- Jest `30.4.2`, Vitest `4.1.10`;
- TypeScript `6.0.3`: TypeScript 7 уже опубликован, но текущие стабильные
  `typescript-eslint` и `ts-jest` ограничивают совместимость веткой `<6.1`;
- ESLint `9.39.5`: ESLint 10 уже опубликован, но стабильные React/JSX plugins,
  входящие во frontend toolchain, ещё не объявляют совместимость с major 10.

Основные источники:

- [Node.js releases](https://nodejs.org/en/about/previous-releases)
- [pnpm settings](https://pnpm.io/settings)
- [Next.js 16.2](https://nextjs.org/blog/next-16-2)
- [NestJS 11 migration guide](https://docs.nestjs.com/migration-guide)
- [TypeScript 6.0 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html)
- [Prisma ORM 7 upgrade guide](https://docs.prisma.io/docs/guides/upgrade-prisma-orm/v7)
- [PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/)
- [Postgres official image](https://hub.docker.com/_/postgres)
- [Redis official releases](https://github.com/redis/redis/releases)
- [Redis official image](https://hub.docker.com/_/redis)

## Следующий этап

Этап 1 должен добавить production-схему Prisma, первую миграцию, владельца, workspace,
auth flow и CRUD проектов/сайтов. Эти функции намеренно не реализованы в текущем этапе.
