# Промпт для разработки Smart SEO — этап 1

Ты работаешь в существующем репозитории Smart SEO. Фундамент монорепозитория уже создан. Не пересоздавай проект и не заменяй существующий стек.

Не ограничивайся анализом или планом: реализуй задачу в репозитории, интегрируй backend и frontend, добавь миграцию и тесты, затем проверь результат.

## Цель текущего запуска

Полностью реализуй **этап 1 «Пользователь, workspace, проекты и сайты»** из `TECHNICAL_SPEC.md`.

Итоговый пользовательский сценарий:

1. Владелец создаётся idempotent seed-командой из переменных окружения.
2. Владелец открывает `/login` и авторизуется.
3. После входа он попадает в защищённую область приложения.
4. Он видит своё workspace.
5. Он создаёт проект.
6. Он добавляет сайт в проект.
7. Он просматривает и изменяет основные настройки проекта и сайта.
8. После перезагрузки страницы сессия и данные сохраняются.
9. Пользователь без membership не может получить доступ к чужому workspace, project или site.

Не переходи к этапу 2. Не реализовывай crawler, DNS-проверки и SSRF-защиту исходящих запросов, `robots.txt`, sitemap, BullMQ jobs, страницы сайта, snapshots, индексацию, OAuth поисковиков или rank tracking. На этом этапе сервер не должен выполнять HTTP-запросы к добавляемому сайту.

## Обязательный preflight

До изменений:

1. Полностью прочитай `AGENTS.md`, `TECHNICAL_SPEC.md`, этот промпт и конфигурации custom agents в `.codex/agents/`.
2. Изучи существующие `apps/`, `packages/`, root-конфигурации, README и текущие тесты.
3. Проверь `git status`. Все существующие tracked и untracked файлы считай пользовательской основой этапа 0: не удаляй и не перезаписывай их без необходимости.
4. Проверь версии `node --version` и `pnpm --version` относительно `package.json`.
5. Если runtime текущего терминала старее требований проекта, не понижай `engines` и не отключай проверки ради зелёного результата. Используй доступный совместимый runtime либо запроси разрешение на его установку. Не полагайся на результаты прошлых запусков: перепроверь фактическое состояние.
6. Запусти доступные проверки этапа 0 и зафиксируй исходный результат.
7. Сформируй короткий план, ownership файлов и критерии приёмки, затем продолжай реализацию без ожидания подтверждения очевидных деталей.

Если Docker недоступен, не подменяй PostgreSQL SQLite или in-memory базой. Реализуй всё, что можно проверить без Docker, а невозможность применить миграцию и выполнить PostgreSQL integration/E2E tests укажи как незакрытый блокер этапа.

## Приоритет требований

1. Этот промпт определяет границы текущего запуска.
2. `TECHNICAL_SPEC.md` определяет продукт, архитектуру, модель данных и критерии приёмки.
3. `AGENTS.md` определяет правила репозитория и оркестрацию custom agents.
4. Project skills задают методику реализации.

Если пример из skill конфликтует с проектом, следуй `TECHNICAL_SPEC.md`. В частности:

- NestJS API остаётся единственным business API;
- не создавай Next.js API routes вместо NestJS;
- используй Prisma и PostgreSQL, а не другой ORM или БД;
- используй Argon2id, а не bcrypt;
- архитектура остаётся модульным монолитом;
- workspace scope обязателен даже при одном владельце.

## Skills и зависимости

Используй минимальный применимый набор:

- `$database-design` — Prisma schema, индексы, ограничения, миграция и transaction boundaries;
- `$nodejs-backend` — NestJS modules, REST API, auth и repositories/services;
- `$nextjs-frontend` — App Router, защищённый layout, формы и UI;
- `$typescript-security` — Argon2id, cookies, CSRF, refresh rotation, rate limiting и tenant authorization;
- `$testing-framework` — unit, PostgreSQL integration, component и E2E tests;
- `$version-guard` — обязательно до добавления или обновления каждой зависимости;
- `$mono-repo-typescript` — только если меняются shared contracts или dependency graph.

До изменения dependency files проверь актуальные stable-версии по официальной документации и реестру. Не используй prerelease-пакеты без разрешения владельца. Не обновляй несвязанные зависимости. Сохрани согласованный lock-файл.

Все изменения зависимостей выполняет главный Codex последовательно. Custom agents должны сообщить главному Codex, какие зависимости им нужны и почему, но не должны параллельно изменять root `package.json`, `pnpm-workspace.yaml`, package manifests или `pnpm-lock.yaml`. Главный Codex применяет согласованный набор зависимостей через `$version-guard` до параллельной реализации либо в отдельной последовательной фазе.

Не запускай и не копируй scripts из сторонних skills без предварительного чтения и проверки.

## Оркестрация custom agents

Главный Codex является техническим лидом, владельцем shared contracts, всех dependency-файлов, lock-файла, root-файлов, интеграции и итоговых проверок.

Skills являются общей методикой работы, а не отдельными исполнителями. Не создавай отдельного агента на каждый skill и не запускай всех агентов только ради формального участия. Для этапа 1 перечисленные ниже агенты оправданы cross-stack объёмом, моделью данных, auth и tenant isolation.

Для этого этапа используй следующий порядок:

1. Запусти `architect` в read-only режиме. Попроси проверить:
   - границы этапа;
   - Prisma-модель и индексы;
   - auth/session flow;
   - API-контракты;
   - workspace authorization;
   - разделение backend/frontend;
   - порядок миграции и тестирования.
2. `architect` возвращает read-only decision memo и не меняет репозиторий. Главный Codex проверяет его вывод, принимает решения, при необходимости фиксирует ADR, затем замораживает API-контракты в `packages/contracts`, dependency plan и ownership файлов.
3. После фиксации контрактов можешь параллельно запустить:
   - `backend_engineer` для `apps/api`, backend-тестов и явно выделенной части `packages/database`;
   - `frontend_engineer` для `apps/web`, `packages/ui` и frontend-тестов.
4. `backend_engineer` и `frontend_engineer` не меняют `packages/contracts`, dependency-файлы, lock-файл, `AGENTS.md`, `TECHNICAL_SPEC.md` и этот промпт. При необходимости изменения контракта или зависимости они останавливают конфликтующую часть и передают запрос главному Codex.
5. Один агент должен быть единственным владельцем Prisma schema и первой миграции. Не допускай параллельного изменения миграции или shared contracts.
6. Дождись завершения write-агентов, проверь их изменения и интегрируй результат до начала независимых проверок.
7. После интеграции запусти `qa_engineer` для risk-based проверки критериев приёмки. Он может менять только тесты и тестовую конфигурацию в выделенной области, но не production-код.
8. Затем запусти `security_reviewer` read-only для независимой проверки auth, cookies, CSRF, token rotation, tenant isolation, site URL input, ошибок и логов.
9. Главный Codex проверяет findings по исходному коду и data flow, исправляет подтверждённые дефекты, добавляет regression tests и повторяет проверки. Critical и High findings должны быть устранены до завершения этапа; Medium должны быть исправлены в пределах этапа либо явно оформлены как принятый остаточный риск с обоснованием.
10. Только после закрытия quality gates главный Codex формирует единый отчёт.

Custom agents не должны создавать собственных subagents. Не разрешай двум агентам одновременно изменять один файл.

## 1. Модель данных и первая миграция

Расширь `packages/database/prisma/schema.prisma` и создай первую проверяемую Prisma migration.

Обязательные сущности:

### User

- `id` UUID;
- `email` unique, хранится в нормализованном виде;
- `passwordHash`;
- `name` nullable;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable.

### Workspace

- `id` UUID;
- `name`;
- `slug` unique;
- `timezone`, default `Europe/Moscow`;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable.

### WorkspaceMember

- `workspaceId`;
- `userId`;
- `role`: `OWNER | ADMIN | MEMBER | VIEWER`;
- `createdAt`;
- unique (`workspaceId`, `userId`);
- явные indexes для обоих FK и типичных workspace-scoped запросов.

### Project

- `id` UUID;
- `workspaceId`;
- `name`;
- `description` nullable;
- `status`: `ACTIVE | PAUSED | ARCHIVED`;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable;
- индекс для активных проектов workspace.

### Site

- `id` UUID;
- `workspaceId`;
- `projectId`;
- `name`;
- `baseUrl`;
- `normalizedHost`;
- `status`: `ACTIVE | PAUSED | ERROR`;
- `defaultScheme`: `HTTP | HTTPS`;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable;
- unique (`projectId`, `normalizedHost`);
- FK и indexes для workspace/project scope.

### SiteSettings

- `siteId` unique;
- поля и defaults из раздела 10.2 `TECHNICAL_SPEC.md`;
- настройки создаются атомарно вместе с Site;
- `respectRobotsTxt` нельзя отключить в production.

### AuthSession или RefreshSession

Добавь отдельную серверную сущность для безопасной ротации refresh token:

- `id` UUID;
- `userId`;
- hash высокоэнтропийного refresh token, не исходный token;
- `familyId` или эквивалент для обнаружения повторного использования;
- `expiresAt`;
- `createdAt`;
- `lastUsedAt` nullable;
- `revokedAt` nullable;
- `replacedBySessionId` nullable либо эквивалентная связь;
- необходимые indexes для lookup, user sessions и cleanup.

Точный нейминг может определить architect, но refresh token нельзя хранить открытым текстом.

Требования к схеме:

- все пользовательские сущности имеют явный workspace scope;
- все FK, частые фильтры и unique constraints индексированы осознанно;
- soft-deleted записи не возвращаются обычными запросами;
- timestamps хранятся как UTC-compatible `timestamptz`;
- контроллеры не обращаются к Prisma напрямую;
- миграция проверена на чистой PostgreSQL;
- Prisma Client генерируется и импортируется через `packages/database`;
- seed не является частью production startup.

## 2. Idempotent seed первого владельца

Создай отдельную команду seed, использующую:

- `INITIAL_OWNER_EMAIL`;
- `INITIAL_OWNER_PASSWORD`;
- при необходимости `INITIAL_OWNER_NAME`;
- при необходимости `INITIAL_WORKSPACE_NAME` и `INITIAL_WORKSPACE_SLUG`.

Seed должен в одной transaction:

1. Нормализовать email.
2. Хешировать пароль через Argon2id.
3. Создать первого владельца, если он отсутствует.
4. Создать workspace по умолчанию.
5. Создать membership с ролью `OWNER`.

Повторный запуск не должен создавать дубли и не должен молча менять пароль уже существующего владельца. Если существующий пользователь найден, seed проверяет и восстанавливает только недостающие workspace/membership связи. Смена пароля требует отдельного явного механизма, не скрытого поведения seed. Пароль, hash, cookies и tokens запрещено выводить в логи. Не создавай публичную регистрацию.

Добавь документированную root-команду для seed.

## 3. Auth backend

Реализуй NestJS-модули и endpoints:

- `POST /api/v1/auth/login`;
- `POST /api/v1/auth/logout`;
- `POST /api/v1/auth/refresh`;
- `GET /api/v1/auth/me`;
- дополнительный endpoint для получения CSRF token, если он требуется выбранной реализацией.

Требования:

- пароль проверяется через Argon2id;
- access token короткоживущий;
- refresh token высокоэнтропийный, ротируется при каждом refresh и хранится в БД только как hash;
- повторное использование уже заменённого refresh token отзывает соответствующую token family либо применяет равноценную безопасную реакцию;
- logout отзывает текущую session и очищает cookies;
- access и refresh передаются только через `HttpOnly` cookies;
- production cookies имеют `Secure`, явный `SameSite`, `Path=/` и не имеют широкого `Domain`;
- используй `__Host-` prefix в production, если выбранная схема cookies удовлетворяет его требованиям;
- development по HTTP должен работать без ослабления production-конфигурации;
- frontend никогда не получает и не хранит tokens в `localStorage`, `sessionStorage` или доступном JavaScript state;
- cookie-authenticated `POST`, `PATCH`, `DELETE`, включая refresh/logout и login при применимом login-CSRF риске, защищены проверяемым CSRF/origin механизмом;
- CORS разрешает только явно настроенный `WEB_URL` и credentials;
- login защищён rate limit;
- ошибки авторизации не позволяют определить, существует ли email;
- secrets валидируются при startup и не имеют небезопасных defaults;
- access/refresh/cookie secrets разделены;
- auth endpoints и cookies отражены в OpenAPI настолько, насколько это поддерживает выбранная схема.

Выбери и документируй конкретные TTL access и refresh tokens. Не изобретай собственную криптографию.

## 4. Authorization и общая API-инфраструктура

Добавь:

- `UsersModule`;
- `AuthModule`;
- `WorkspacesModule`;
- `ProjectsModule`;
- `SitesModule`;
- repository/application-service boundaries;
- authentication guard;
- workspace membership guard и/или policy service;
- role checks для mutations;
- единый exception filter;
- request ID middleware/interceptor;
- runtime validation входных данных через общие Zod contracts;
- безопасные security headers;
- ограничение размера JSON body;
- строгую env validation.

Каждый запрос к Project, Site и SiteSettings должен проверять доступ через workspace membership на сервере. Нельзя сначала получать сущность только по `id`, а потом забывать tenant check. Используй workspace-scoped repository methods или равноценный безопасный подход.

Правила ролей для этапа:

- `OWNER` и `ADMIN` могут создавать и изменять проекты и сайты;
- `MEMBER` и `VIEWER` имеют только read-доступ;
- отсутствие membership всегда возвращает недоступность ресурса без утечки существования чужого объекта.

Даже если seed пока создаёт только OWNER, все role checks должны быть реализованы и протестированы.

Единый формат ошибки:

```json
{
  "error": {
    "code": "STABLE_MACHINE_CODE",
    "message": "Понятное сообщение",
    "details": {},
    "requestId": "uuid"
  }
}
```

Не возвращай stack traces, Prisma errors, connection strings или сведения о существовании чужих объектов.

## 5. REST API этапа 1

Реализуй контракты и endpoints из `TECHNICAL_SPEC.md`:

- `GET /api/v1/workspaces`;
- `GET /api/v1/workspaces/:workspaceId/projects`;
- `POST /api/v1/workspaces/:workspaceId/projects`;
- `GET /api/v1/projects/:projectId`;
- `PATCH /api/v1/projects/:projectId`;
- `GET /api/v1/projects/:projectId/sites`;
- `POST /api/v1/projects/:projectId/sites`;
- `GET /api/v1/sites/:siteId`;
- `PATCH /api/v1/sites/:siteId`;
- `GET /api/v1/sites/:siteId/settings`;
- `PATCH /api/v1/sites/:siteId/settings`.

Если для полного CRUD предлагаются дополнительные soft-delete endpoints, сначала зафиксируй их в shared contract и явно укажи это архитектурное уточнение. Не выполняй hard delete пользовательских данных.

Общие требования:

- JSON и OpenAPI;
- shared Zod schemas и типы в `packages/contracts`;
- серверная cursor-based пагинация там, где список потенциально растёт;
- allowlisted sorting/filtering;
- ISO 8601 UTC;
- корректные HTTP status codes;
- стабильные machine-readable error codes;
- отсутствие N+1;
- transaction для создания Site + SiteSettings;
- idempotent защита от дубля сайта в одном проекте.

При добавлении Site:

- разрешай только `http` и `https`;
- отклоняй URL с credentials;
- требуй валидный hostname;
- сохраняй нормализованные scheme/host/base URL;
- не изменяй регистр path без основания;
- не выполняй network fetch или DNS lookup на этом этапе;
- подготовь чистую границу для полной URL normalization и SSRF guard этапа 2.

## 6. Frontend этапа 1

Замени smoke-экран этапа 0 на рабочий продуктовый контур.

Обязательные маршруты:

- `/login`;
- `/dashboard`;
- `/projects`;
- `/projects/new`;
- `/projects/[projectId]`;
- `/sites/[siteId]/overview`;
- `/sites/[siteId]/settings`.

Реализуй:

- защищённый dashboard layout;
- sidebar/header;
- отображение текущего пользователя и workspace;
- форму login;
- список проектов;
- форму создания проекта;
- карточку/страницу проекта со списком сайтов;
- форму добавления сайта;
- overview сайта;
- форму редактирования SiteSettings;
- logout.

Frontend-требования:

- русский интерфейс;
- существующий визуальный стиль Smart SEO развивать, а не заменять случайным шаблоном;
- Server Components по умолчанию, Client Components только для интерактивности;
- `apps/web` не импортирует Prisma Client и не обращается к PostgreSQL напрямую;
- Server Components и Server Actions при использовании обращаются к NestJS API и не превращаются во второй business API;
- React Hook Form + Zod для форм;
- TanStack Query для client-side server state, где он действительно нужен;
- API вызывается через единый typed client;
- `credentials: 'include'` для cookie auth;
- CSRF token автоматически добавляется к mutation requests;
- tokens недоступны frontend-коду;
- API errors преобразуются в понятные состояния формы;
- loading, empty, error и permission states;
- доступность с клавиатуры, labels, focus states и достаточный контраст;
- статус не передаётся только цветом;
- mobile layout не должен ломаться;
- защита маршрута на frontend является только UX-слоем, а не заменой server authorization.

Не создавай фиктивные dashboard-метрики и crawler-данные. Для ещё не реализованных модулей показывай честное состояние «будет доступно после подключения модуля», если они вообще отображаются.

## 7. Тестирование

Добавь risk-based тесты.

### Backend unit tests

- email normalization;
- password hashing/verification;
- token creation и expiry;
- refresh rotation;
- повторное использование старого refresh token;
- role/policy decisions;
- project/site validation;
- site URL normalization без network access;
- единый error mapping.

### PostgreSQL integration tests

- первая migration применяется к чистой базе;
- seed повторяется без дублей;
- login с реальным password hash;
- refresh session rotation и revocation;
- membership isolation;
- OWNER/ADMIN write access;
- MEMBER/VIEWER read-only;
- чужие project/site недоступны;
- unique constraints;
- Site и SiteSettings создаются атомарно;
- soft-deleted сущности не возвращаются.

Не мокай Prisma там, где тест должен доказать tenant isolation, transaction или constraint.

### Frontend component tests

- login success/error;
- validation errors;
- projects loading/empty/error/data states;
- создание project;
- добавление site;
- permission state;
- SiteSettings form;
- logout.

### E2E

Теперь существует содержательный пользовательский сценарий, поэтому настрой Playwright и проверь:

1. Вход владельца.
2. Создание проекта.
3. Добавление сайта.
4. Обновление настроек.
5. Перезагрузка страницы с сохранением сессии.
6. Logout и запрет доступа к защищённой странице.

Добавь отдельный security-oriented сценарий или integration tests для CSRF и попытки доступа к чужому workspace.

Тесты должны проверять поведение, а не внутренние вызовы. Не ослабляй assertions ради зелёного результата.

## 8. Env и документация

Актуализируй `.env.example` без реальных секретов:

- `COOKIE_SECRET`;
- `ACCESS_TOKEN_SECRET`;
- `REFRESH_TOKEN_SECRET`;
- при необходимости `CSRF_SECRET`;
- `INITIAL_OWNER_EMAIL`;
- `INITIAL_OWNER_PASSWORD`;
- опциональные owner/workspace name/slug;
- TTL и cookie-настройки, если они конфигурируются;
- разрешённый `WEB_URL`.

Development secrets в `.env.example` не должны выглядеть пригодными для production. Production startup должен fail fast при пустых, коротких или небезопасных secrets.

Обнови README:

- подготовка совместимого Node/pnpm runtime;
- запуск PostgreSQL и Redis;
- применение migration;
- генерация Prisma Client;
- seed владельца;
- запуск приложений;
- URL login/dashboard/Swagger;
- команды unit/integration/E2E tests;
- reset development database только как отдельная явно destructive команда, не выполняемая автоматически;
- ограничения этапа 1.

При необходимости добавь ADR для выбранной auth/session/CSRF схемы.

## 9. Ограничения

- Не реализовывай этап 2 и последующие этапы.
- Не создавай публичную регистрацию.
- Не храни plaintext passwords или refresh tokens.
- Не храни auth tokens в browser storage.
- Не доверяй frontend role checks.
- Не обращайся к Prisma из controllers.
- Не используй raw SQL с интерполяцией.
- Не отключай CSRF, CORS, security headers или rate limits ради локального удобства.
- Не используй `any`, `@ts-ignore` или ослабление strict TypeScript без доказанной причины.
- Не изменяй стек.
- Не обновляй несвязанные зависимости.
- Не выполняй destructive git-команды.
- Не делай commit, push или PR без отдельного поручения.
- Не объявляй этап завершённым без проверенной migration и ключевых security tests.

## 10. Обязательная проверка

После реализации:

1. Проверь форматирование.
2. Выполни `pnpm lint`.
3. Выполни `pnpm typecheck`.
4. Выполни unit tests.
5. Подними disposable PostgreSQL и Redis.
6. Примени migration к чистой базе.
7. Выполни seed дважды и докажи отсутствие дублей.
8. Выполни PostgreSQL integration tests.
9. Выполни frontend component tests.
10. Выполни Playwright E2E critical path.
11. Выполни `pnpm build`.
12. Smoke-проверь API, web и worker.
13. Повтори проверки после исправления findings `qa_engineer` и `security_reviewer`.

Если стандартные root-команды не запускаются из-за несовместимого runtime, сначала исправь runtime, а не обходи требования проекта. Если Docker недоступен и его нельзя установить в рамках разрешений, явно пометь migration/integration/E2E как непроверенные и не называй этап полностью завершённым.

## Формат итогового ответа

Верни один интегрированный отчёт:

1. Что реализовано.
2. Изменённые файлы и модули.
3. Итоговая Prisma-модель и migration.
4. Auth/session/CSRF схема и security guarantees.
5. Реализованные API endpoints.
6. Реализованные frontend routes и состояния.
7. Какие skills и custom agents использованы и зачем.
8. Результат каждой обязательной проверки.
9. Что не удалось проверить и почему.
10. Findings QA/security и как они исправлены.
11. Остаточные риски и технический долг.
12. Что относится к этапу 2 и намеренно не реализовано.

Критерий завершения: владелец из seed может войти, создать проект, добавить сайт, изменить его настройки и после перезагрузки продолжить работу; все запросы защищены server-side membership checks, refresh tokens ротируются, CSRF закрыт, а миграция и критические сценарии проверены на PostgreSQL.
