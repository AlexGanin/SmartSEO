# Smart SEO — техническое задание

> Версия: 0.2
>
> Статус: актуализированное ТЗ для поэтапной разработки MVP
>
> Основной язык продукта: русский
>
> Рабочее название: Smart SEO

## 1. Назначение документа

Этот документ является основным техническим заданием для Codex и разработчиков Smart SEO.

При реализации необходимо:

1. Следовать этапам из раздела «План реализации».
2. Не менять согласованный стек без отдельного решения владельца проекта.
3. Не подменять реальные интеграции фиктивными результатами.
4. После каждого этапа выполнять проверки из раздела «Definition of Done».
5. Поддерживать этот документ в актуальном состоянии при изменении требований.

Приоритет источников требований:

1. Текущая явная задача владельца проекта.
2. Этот документ — продукт, архитектура, границы MVP и критерии приёмки.
3. `AGENTS.md` — постоянные правила работы в репозитории и оркестрации агентов.
4. Применимые project skills — методика выполнения конкретного вида работы.

Примеры, рекомендуемый стек и версии из стороннего skill не переопределяют это ТЗ. При реальном конфликте Codex должен остановить конфликтующую часть работы, кратко описать расхождение и запросить решение владельца.

## 2. Описание продукта

Smart SEO — веб-сервис для управления SEO-проектами и мониторинга сайтов. Первая версия предназначена для одного владельца, но архитектура должна позволять в дальнейшем превратить продукт в multi-tenant SaaS без полной переработки базы данных и бизнес-логики.

Первый модуль продукта должен:

- принимать сайт пользователя;
- обнаруживать доступные внутренние страницы;
- регулярно повторно сканировать сайт;
- фиксировать техническое и SEO-состояние каждой страницы;
- показывать изменения между сканированиями;
- получать доступные сведения об индексации из Google Search Console и Яндекс Вебмастера;
- хранить поисковые запросы и историю позиций;
- получать точные позиции через подключаемого SERP-провайдера, когда он настроен.

## 3. Цели MVP

MVP считается успешным, если владелец может:

1. Авторизоваться в системе.
2. Создать проект и добавить сайт.
3. Запустить сканирование сайта вручную.
4. Увидеть прогресс сканирования.
5. Получить список обнаруженных страниц и их основные SEO-параметры.
6. Повторно просканировать сайт и увидеть изменения.
7. Подключить Google Search Console и Яндекс Вебмастер.
8. Увидеть доступные статусы индексации и поисковую аналитику.
9. Добавить отслеживаемые запросы с указанием поисковика, региона и устройства.
10. Увидеть историю средней позиции из официальных источников и/или точной позиции из настроенного SERP-провайдера.

## 4. Термины и разграничение данных

В системе необходимо разделять три независимых вида данных.

### 4.1. Обнаруженная страница

URL, найденный собственным crawler Smart SEO через главную страницу, sitemap или внутреннюю ссылку. Наличие URL в crawler не означает, что страница находится в индексе поисковика.

### 4.2. Индексация

Состояние URL по данным Google Search Console или Яндекс Вебмастера. Данные доступны только для сайтов, права на которые подтверждены владельцем в соответствующем сервисе.

### 4.3. Позиция

Положение URL в поисковой выдаче по конкретному запросу. Позиция всегда имеет контекст:

- поисковик;
- запрос;
- регион;
- язык;
- тип устройства;
- дата и время;
- источник данных.

Средняя позиция из Webmaster/Search Console и точная позиция из SERP-снимка должны храниться как разные метрики и не смешиваться в интерфейсе.

## 5. Границы MVP

### 5.1. Входит в MVP

- локальная авторизация владельца;
- модель рабочих пространств с одним workspace по умолчанию;
- проекты и сайты;
- HTTP-сканирование HTML-страниц;
- поддержка `robots.txt`, sitemap и sitemap index;
- плановые и ручные запуски;
- история сканирований и сравнение результатов;
- Google Search Console;
- Яндекс Вебмастер;
- ключевые слова и история позиций;
- провайдерный интерфейс для точного SERP-мониторинга;
- базовый dashboard и таблицы;
- журнал ошибок фоновых заданий.

### 5.2. Не входит в первый MVP

- биллинг и тарифы;
- приглашение нескольких пользователей;
- клиентская CRM и продажи;
- генерация SEO-текстов;
- закупка и мониторинг внешних ссылок;
- полноценный JavaScript-rendering всех страниц;
- мобильное приложение;
- белая метка и кастомные домены;
- автоматическое исправление сайта;
- распределённый crawler на нескольких серверах;
- собственная инфраструктура обхода выдачи с прокси и обходом CAPTCHA.

## 6. Технологический стек

### 6.1. Общие технологии

- Node.js 24 LTS.
- TypeScript в строгом режиме.
- pnpm workspaces.
- Turborepo.
- Docker Compose для локальной инфраструктуры.
- ESLint и Prettier.

Перед добавлением или обновлением любой зависимости необходимо использовать `$version-guard` и проверить актуальную stable-версию по официальной документации и реестру пакетов. Alpha, beta, rc, canary, experimental и другие prerelease-версии без разрешения владельца запрещены.

Указанные ниже major-версии задают целевое поколение стека на момент подготовки ТЗ. При первоначальном создании проекта следует выбирать последние стабильные взаимно совместимые версии. Если текущая latest stable major-версия отличается от указанной в ТЗ, её нельзя ни принимать, ни отклонять молча: Codex должен проверить migration guide и compatibility matrix, описать влияние и согласовать архитектурно значимое отклонение с владельцем. В lock-файле должны быть зафиксированы реально проверенные версии.

### 6.2. Frontend

- Next.js 16, App Router.
- React 19.
- Tailwind CSS 4.
- shadcn/ui.
- React Hook Form.
- Zod.
- TanStack Query для server state.
- TanStack Table для больших таблиц.
- Recharts для базовых графиков.

### 6.3. Backend

- NestJS 11.
- REST API.
- Swagger/OpenAPI.
- Zod-схемы для валидации внешних данных и общих контрактов.
- Prisma ORM.
- PostgreSQL.
- Redis.
- BullMQ через официальную интеграцию NestJS.

### 6.4. Crawler

- стандартный `fetch`/Undici для HTTP-запросов;
- Cheerio для разбора HTML;
- библиотека разбора `robots.txt`;
- `fast-xml-parser` либо эквивалент для sitemap;
- Playwright только как отдельный будущий fallback для страниц, требующих JavaScript.

### 6.5. Тестирование

- unit-тесты backend: Jest;
- unit/component-тесты frontend: Vitest и Testing Library;
- E2E интерфейса: Playwright;
- интеграционные тесты PostgreSQL/Redis: Testcontainers либо отдельные test-сервисы Docker Compose.

## 7. Структура монорепозитория

```text
smart-seo/
├── apps/
│   ├── web/                 # Next.js приложение
│   ├── api/                 # NestJS REST API
│   └── worker/              # NestJS application context + BullMQ consumers
├── packages/
│   ├── contracts/           # общие Zod-схемы, DTO и типы
│   ├── database/            # Prisma schema, client, migrations, seed
│   ├── ui/                  # общие UI-компоненты поверх shadcn/ui
│   ├── eslint-config/
│   └── typescript-config/
├── infrastructure/
│   └── docker/
├── TECHNICAL_SPEC.md
├── README.md
├── pnpm-workspace.yaml
└── turbo.json
```

API и worker должны использовать общие доменные сервисы, но запускаться как отдельные процессы. На первом сервере они могут разворачиваться совместно.

## 8. Архитектурные принципы

1. Модульный монолит, не микросервисы.
2. Все пользовательские сущности должны быть привязаны к `workspaceId`.
3. HTTP API не выполняет долгие операции синхронно: он создаёт задание и возвращает его идентификатор.
4. Фоновые задания должны быть идемпотентными и безопасными для повторного запуска.
5. Исторические измерения не перезаписываются.
6. Секреты интеграций не возвращаются клиенту и не пишутся в логи.
7. Внешние поисковые источники реализуются через адаптеры.
8. Время хранится в UTC, в интерфейсе показывается в выбранном часовом поясе; значение по умолчанию — `Europe/Moscow`.
9. Удаление пользовательских сущностей по умолчанию мягкое (`deletedAt`), если это не служебные временные данные.

### 8.1. Модель выполнения работы в Codex

- Главный Codex является техническим лидом: определяет границы задачи, утверждает контракты, интегрирует изменения и отвечает за итоговые проверки.
- Skills задают повторяемую методику работы. Они применяются по предметной области и не являются отдельными исполнителями.
- Custom agents из `.codex/agents/` являются временными специализированными исполнителями. Они запускаются только для ограниченной задачи, когда разделение действительно повышает качество или скорость.
- Нельзя автоматически запускать всех агентов и нельзя создавать соответствие «один skill — один agent».
- Небольшие локальные изменения главный Codex выполняет самостоятельно с минимальным набором skills.
- `architect` используется для крупных cross-stack изменений, новых модулей, схемы данных, API-контрактов, интеграций и ADR; он работает read-only.
- `backend_engineer` используется для `apps/api`, `apps/worker`, `packages/database` и backend-части контрактов.
- `frontend_engineer` используется для `apps/web`, `packages/ui` и frontend-потребления контрактов.
- `qa_engineer` используется после существенной реализации для risk-based проверки критериев приёмки и тестовой инфраструктуры; он не исправляет production-код.
- `security_reviewer` используется независимо и read-only для crawler, SSRF, OAuth, cookies, credentials, tenant isolation и внешнего HTTP.
- Backend и frontend допускается реализовывать параллельно только после фиксации API-контракта и только в непересекающихся областях файлов.
- Один файл, миграция или общий контракт не должны одновременно изменяться двумя агентами.
- Итоговый отчёт пользователю всегда формирует главный Codex после проверки результатов агентов.

## 9. Доменные модули backend

NestJS-приложение должно содержать модули:

- `AuthModule`;
- `UsersModule`;
- `WorkspacesModule`;
- `ProjectsModule`;
- `SitesModule`;
- `CrawlerModule`;
- `PagesModule`;
- `CrawlRunsModule`;
- `IntegrationsModule`;
- `GoogleSearchConsoleModule`;
- `YandexWebmasterModule`;
- `KeywordsModule`;
- `RankTrackingModule`;
- `JobsModule`;
- `HealthModule`;
- `AuditLogModule`.

Модули не должны обращаться к Prisma напрямую из контроллеров. Контроллер вызывает application service, а транзакции и запросы инкапсулируются в сервисах/репозиториях.

## 10. Модель данных

Ниже указана логическая модель. Точные имена полей могут уточняться, но смысл и связи должны сохраняться.

### 10.1. Пользователи и рабочие пространства

#### `User`

- `id` UUID;
- `email` unique;
- `passwordHash`;
- `name` nullable;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable.

#### `Workspace`

- `id` UUID;
- `name`;
- `slug` unique;
- `timezone`, по умолчанию `Europe/Moscow`;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable.

#### `WorkspaceMember`

- `workspaceId`;
- `userId`;
- `role`: `OWNER | ADMIN | MEMBER | VIEWER`;
- `createdAt`;
- unique (`workspaceId`, `userId`).

Даже при одном пользователе доступ к данным должен проверяться через membership.

### 10.2. Проекты и сайты

#### `Project`

- `id`;
- `workspaceId`;
- `name`;
- `description` nullable;
- `status`: `ACTIVE | PAUSED | ARCHIVED`;
- `createdAt`;
- `updatedAt`;
- `deletedAt` nullable.

#### `Site`

- `id`;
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
- unique (`projectId`, `normalizedHost`).

#### `SiteSettings`

- `siteId` unique;
- `crawlEnabled`;
- `scheduleCron` nullable;
- `maxPages`, значение по умолчанию 10 000;
- `maxDepth`, значение по умолчанию 20;
- `requestsPerSecond`, значение по умолчанию 2;
- `concurrency`, значение по умолчанию 3;
- `requestTimeoutMs`, значение по умолчанию 20 000;
- `respectRobotsTxt`, всегда `true` в production;
- `followSubdomains`, по умолчанию `false`;
- `allowedHosts` JSON;
- `excludedPathPatterns` JSON;
- `ignoredQueryParams` JSON, по умолчанию известные рекламные метки (`utm_*`, `gclid`, `yclid`);
- `userAgent`;
- `updatedAt`.

### 10.3. Сканирования и страницы

#### `CrawlRun`

- `id`;
- `workspaceId`;
- `siteId`;
- `trigger`: `MANUAL | SCHEDULED | API`;
- `status`: `QUEUED | RUNNING | CANCELLING | CANCELLED | COMPLETED | FAILED`;
- `startedAt` nullable;
- `finishedAt` nullable;
- `discoveredCount`;
- `queuedCount`;
- `processedCount`;
- `successCount`;
- `errorCount`;
- `skippedCount`;
- `limitReached` boolean;
- `errorMessage` nullable;
- `createdAt`.

#### `Page`

- `id`;
- `workspaceId`;
- `siteId`;
- `url`;
- `normalizedUrl`;
- `path`;
- `firstDiscoveredAt`;
- `lastDiscoveredAt`;
- `lastCheckedAt` nullable;
- `removedAt` nullable;
- unique (`siteId`, `normalizedUrl`).

#### `PageSnapshot`

- `id`;
- `workspaceId`;
- `siteId`;
- `pageId`;
- `crawlRunId`;
- `fetchedUrl`;
- `finalUrl`;
- `httpStatus` nullable;
- `contentType` nullable;
- `responseTimeMs` nullable;
- `sizeBytes` nullable;
- `redirectChain` JSON;
- `title` nullable;
- `description` nullable;
- `h1` JSON;
- `canonicalUrl` nullable;
- `metaRobots` JSON;
- `xRobotsTag` JSON;
- `language` nullable;
- `wordCount` nullable;
- `internalLinksCount`;
- `externalLinksCount`;
- `crawlDepth`;
- `discoverySource`: `ROOT | SITEMAP | LINK | REDIRECT | MANUAL`;
- `robotsAllowed` nullable;
- `isIndexable`;
- `indexabilityReasons` JSON;
- `contentHash` nullable;
- `seoHash` nullable;
- `fetchErrorCode` nullable;
- `fetchErrorMessage` nullable;
- `createdAt`;
- unique (`crawlRunId`, `pageId`).

#### `PageLink`

- `crawlRunId`;
- `sourcePageId`;
- `targetPageId` nullable;
- `targetUrl`;
- `type`: `INTERNAL | EXTERNAL`;
- `rel` JSON;
- `anchorText` nullable;
- индекс по (`sourcePageId`) и (`targetPageId`).

Если объём ссылок становится слишком большим, допускается хранить только агрегаты и ограниченную выборку ссылок. Такое изменение должно быть оформлено отдельным ADR.

### 10.4. Интеграции и индексация

#### `SearchIntegration`

- `id`;
- `workspaceId`;
- `siteId`;
- `provider`: `GOOGLE_SEARCH_CONSOLE | YANDEX_WEBMASTER | SERP_PROVIDER`;
- `status`: `CONNECTED | EXPIRED | ERROR | DISABLED`;
- `externalPropertyId` nullable;
- `encryptedCredentials`;
- `scopes` JSON;
- `lastSyncAt` nullable;
- `lastError` nullable;
- `createdAt`;
- `updatedAt`.

#### `IndexStatusCheck`

- `id`;
- `workspaceId`;
- `siteId`;
- `pageId`;
- `provider`: `GOOGLE | YANDEX`;
- `status`: нормализованный внутренний статус;
- `providerStatus` nullable;
- `verdict` nullable;
- `lastCrawlTime` nullable;
- `canonicalByProvider` nullable;
- `robotsState` nullable;
- `rawData` JSON;
- `checkedAt`;
- индекс (`pageId`, `provider`, `checkedAt`).

#### `SearchPerformanceMetric`

- `id`;
- `workspaceId`;
- `siteId`;
- `provider`;
- `date`;
- `query` nullable;
- `pageUrl` nullable;
- `country` nullable;
- `device` nullable;
- `clicks`;
- `impressions`;
- `ctr`;
- `averagePosition`;
- unique по набору измерений.

### 10.5. Ключевые слова и позиции

#### `KeywordTarget`

- `id`;
- `workspaceId`;
- `siteId`;
- `query`;
- `searchEngine`: `GOOGLE | YANDEX`;
- `regionCode`;
- `languageCode`;
- `device`: `DESKTOP | MOBILE`;
- `targetUrl` nullable;
- `isActive`;
- `createdAt`;
- `updatedAt`;
- unique (`siteId`, `query`, `searchEngine`, `regionCode`, `languageCode`, `device`).

#### `RankCheck`

- `id`;
- `workspaceId`;
- `siteId`;
- `keywordTargetId`;
- `source`: `GOOGLE_SEARCH_CONSOLE | YANDEX_WEBMASTER | SERP_PROVIDER`;
- `positionType`: `AVERAGE | EXACT`;
- `position` decimal nullable;
- `foundUrl` nullable;
- `serpFeatures` JSON;
- `checkedAt`;
- `rawData` JSON nullable;
- индекс (`keywordTargetId`, `checkedAt`).

## 11. URL-нормализация

Нормализация должна быть детерминированной и покрыта unit-тестами.

Обязательные правила:

- разрешены только `http` и `https`;
- hostname и protocol приводятся к нижнему регистру;
- IDN приводится к одному каноническому представлению;
- fragment удаляется;
- стандартные порты `80` и `443` удаляются;
- пустой path превращается в `/`;
- относительные URL разрешаются относительно фактически загруженного документа;
- рекламные query-параметры удаляются согласно настройкам сайта;
- остальные query-параметры и их значения сохраняются;
- path нельзя безусловно приводить к нижнему регистру;
- trailing slash не удаляется автоматически: `/page` и `/page/` могут быть разными ресурсами;
- canonical не заменяет исходную страницу, а сохраняется как отдельное отношение;
- редирект не удаляет исходный URL из истории.

## 12. Алгоритм сканирования

### 12.1. Запуск

1. API проверяет доступ пользователя к workspace и site.
2. Если активное полное сканирование уже есть, повторный запуск не создаётся.
3. Создаётся `CrawlRun` со статусом `QUEUED`.
4. В BullMQ добавляется задача оркестрации.
5. API возвращает `202 Accepted` и `crawlRunId`.

### 12.2. Получение начальных URL

Crawler должен:

1. Загрузить главную страницу.
2. Загрузить `/robots.txt`.
3. Получить sitemap из директив `Sitemap`.
4. При отсутствии директив проверить `/sitemap.xml`.
5. Поддержать обычный sitemap, sitemap index и gzip.
6. Добавить URL из sitemap и корневой URL в очередь.

### 12.3. Обход

- обходить только разрешённые host;
- соблюдать `robots.txt`;
- соблюдать лимиты параллельности и запросов в секунду на host;
- использовать условные запросы (`ETag`, `If-Modified-Since`) при наличии сохранённых значений;
- следовать максимум 10 редиректам;
- проверять каждый redirect target на SSRF до перехода;
- разбирать только поддерживаемые content type;
- извлекать внутренние ссылки из HTML;
- не добавлять одинаковый нормализованный URL повторно;
- остановить добавление новых URL после `maxPages`;
- сохранять понятную причину для пропущенных URL;
- повторять временные ошибки с exponential backoff и jitter;
- не повторять постоянные 4xx, кроме явно разрешённых случаев;
- корректно реагировать на отмену запуска.

### 12.4. Определение индексируемости

`isIndexable = true`, только если выполняются все применимые условия:

- HTTP-статус 2xx;
- content type является индексируемым HTML;
- URL не запрещён `robots.txt`;
- отсутствует `noindex` в meta robots;
- отсутствует запрещающий `X-Robots-Tag`;
- страница не является редиректом;
- canonical отсутствует либо указывает на этот URL.

Причины должны храниться как массив кодов, а не как одна строка. Например:

- `HTTP_NOT_2XX`;
- `ROBOTS_DISALLOWED`;
- `META_NOINDEX`;
- `X_ROBOTS_NOINDEX`;
- `CANONICAL_TO_OTHER_URL`;
- `UNSUPPORTED_CONTENT_TYPE`;
- `FETCH_FAILED`.

### 12.5. Завершение

После обработки очереди:

1. Рассчитать итоговые счётчики.
2. Сформировать изменения относительно последнего успешно завершённого полного запуска.
3. Пометить как потенциально удалённые только URL, отсутствующие в успешно завершённом полном обходе.
4. Не считать страницу удалённой из-за одного сетевого сбоя или отменённого запуска.
5. Обновить `CrawlRun.status`.

## 13. Сравнение сканирований

Для каждой страницы интерфейс должен уметь показать:

- новый URL;
- URL больше не обнаружен;
- изменение HTTP-статуса;
- изменение redirect target;
- изменение indexability;
- изменение title;
- изменение description;
- изменение H1;
- изменение canonical;
- изменение robots directives;
- значительное изменение контента по hash.

Сравнение строится только между завершёнными запусками одного сайта.

## 14. Интеграции с поисковиками

### 14.1. Google Search Console

Интеграция должна использовать OAuth 2.0 и официальное API.

Функции:

- подключение Google-аккаунта;
- получение доступных properties;
- привязка property к Site;
- синхронизация Search Analytics;
- группировка по date/query/page/country/device;
- получение URL Inspection для приоритетных страниц;
- хранение provider response для диагностики;
- соблюдение квот и кеширование результатов;
- отображение времени последней синхронизации.

Нельзя использовать Google Indexing API для обычных страниц: он предназначен только для поддерживаемых специальных типов контента.

### 14.2. Яндекс Вебмастер

Интеграция должна использовать OAuth и официальный API Яндекс Вебмастера.

Функции:

- подключение аккаунта;
- получение доступных hosts;
- привязка host к Site;
- статистика индексирования;
- поисковые запросы и показатели;
- события появления и удаления URL из поиска;
- причины исключения страниц;
- хранение времени последней синхронизации и ошибок.

### 14.3. Планирование синхронизаций

- аналитические данные синхронизируются ежедневно;
- последние несколько дней пересчитываются повторно из-за задержек источников;
- URL Inspection ставится в отдельную rate-limited очередь;
- приоритет имеют новые, изменившиеся и вручную выбранные страницы;
- повторный запрос не выполняется, пока актуален кеш;
- ошибки OAuth переводят интеграцию в `EXPIRED` или `ERROR`, но не удаляют историю.

## 15. Отслеживание позиций

Необходимо определить интерфейс:

```ts
interface RankProvider {
  readonly name: string;
  check(input: RankCheckInput): Promise<RankCheckResult>;
  validateCredentials(): Promise<void>;
}
```

Минимальный `RankCheckInput`:

- query;
- searchEngine;
- regionCode;
- languageCode;
- device;
- targetDomain;
- depth, по умолчанию top 100.

Минимальный `RankCheckResult`:

- found;
- position nullable;
- foundUrl nullable;
- checkedAt;
- serpFeatures;
- providerRequestId nullable;
- rawData nullable.

Требования:

- точные проверки выполняются только через настроенный и разрешённый SERP-provider;
- отсутствие provider должно явно показываться как `NOT_CONFIGURED`;
- запрещено генерировать фиктивные позиции;
- прямой несанкционированный scraping Google/Яндекса не входит в MVP;
- задания группируются и ограничиваются по квотам;
- стоимость/квота запроса должна быть доступна для будущего биллинга;
- повторная задача за тот же интервал не создаёт дубликат измерения.

Выбор конкретного коммерческого SERP-провайдера и передача его credentials являются внешним решением владельца проекта. До этого должны быть реализованы доменная модель, очередь, интерфейс адаптера и понятное состояние UI.

## 16. REST API

Базовый префикс: `/api/v1`.

### 16.1. Общие требования

- JSON;
- OpenAPI-документация;
- единый формат ошибок;
- пагинация cursor-based для потенциально больших таблиц;
- фильтры и сортировка валидируются;
- request ID передаётся через все слои и фоновые задания;
- даты передаются в ISO 8601 UTC;
- mutation endpoints защищены от CSRF при cookie-аутентификации.

Формат ошибки:

```json
{
  "error": {
    "code": "SITE_ALREADY_EXISTS",
    "message": "Сайт уже добавлен в проект",
    "details": {},
    "requestId": "uuid"
  }
}
```

### 16.2. Минимальные endpoints

```text
POST   /auth/login
POST   /auth/logout
POST   /auth/refresh
GET    /auth/me

GET    /workspaces
GET    /workspaces/:workspaceId/projects
POST   /workspaces/:workspaceId/projects
GET    /projects/:projectId
PATCH  /projects/:projectId

GET    /projects/:projectId/sites
POST   /projects/:projectId/sites
GET    /sites/:siteId
PATCH  /sites/:siteId
GET    /sites/:siteId/settings
PATCH  /sites/:siteId/settings

POST   /sites/:siteId/crawl-runs
GET    /sites/:siteId/crawl-runs
GET    /crawl-runs/:crawlRunId
POST   /crawl-runs/:crawlRunId/cancel
GET    /crawl-runs/:crawlRunId/changes

GET    /sites/:siteId/pages
GET    /pages/:pageId
GET    /pages/:pageId/snapshots
GET    /pages/:pageId/index-status

GET    /sites/:siteId/integrations
POST   /sites/:siteId/integrations/:provider/connect
DELETE /integrations/:integrationId
POST   /integrations/:integrationId/sync

GET    /sites/:siteId/keywords
POST   /sites/:siteId/keywords
PATCH  /keywords/:keywordId
DELETE /keywords/:keywordId
GET    /keywords/:keywordId/ranks
POST   /keywords/:keywordId/check

GET    /health/live
GET    /health/ready
```

## 17. Авторизация и безопасность аккаунта

Для MVP реализовать email/password:

- пароль хешируется Argon2id;
- access token короткоживущий;
- refresh token ротируется;
- токены хранятся в `HttpOnly`, `Secure`, `SameSite` cookie;
- refresh token в базе хранится только в хешированном виде;
- login ограничен rate limit;
- все запросы проверяют workspace membership;
- seed-команда создаёт первого владельца из переменных окружения;
- публичная регистрация в MVP отключена.

## 18. Безопасность crawler

Crawler обрабатывает URL, задаваемые пользователем, поэтому защита от SSRF обязательна.

Требования production:

- блокировать loopback, link-local, private, multicast и служебные диапазоны IP;
- разрешать только HTTP/HTTPS;
- по умолчанию разрешать только порты 80 и 443;
- проверять DNS до запроса;
- повторно проверять каждый redirect target;
- учитывать DNS rebinding;
- ограничивать размер ответа;
- ограничивать время соединения и чтения;
- не передавать cookies между разными host;
- не загружать исполняемые файлы;
- не исполнять JavaScript в HTTP-crawler;
- экранировать пользовательские значения в логах;
- не отображать сохранённый HTML как доверенный контент.

В development допускается отдельный флаг для локальных тестовых сайтов. Он должен быть выключен по умолчанию и недоступен в production.

## 19. Очереди и фоновые задачи

Минимальный набор очередей:

- `crawl-orchestration`;
- `crawl-pages`;
- `crawl-finalization`;
- `google-sync`;
- `yandex-sync`;
- `url-inspection`;
- `rank-checks`;
- `maintenance`.

Для каждого типа job определить:

- версионированный payload;
- уникальный idempotency key;
- timeout;
- число повторов;
- backoff;
- список retryable ошибок;
- dead-letter/failed состояние;
- структурированный результат.

Scheduler не должен зависеть от открытого браузера пользователя.

## 20. Пользовательский интерфейс

### 20.1. Основные маршруты

```text
/login
/dashboard
/projects
/projects/new
/projects/[projectId]
/sites/[siteId]/overview
/sites/[siteId]/pages
/sites/[siteId]/pages/[pageId]
/sites/[siteId]/crawls
/sites/[siteId]/crawls/[crawlRunId]
/sites/[siteId]/indexing
/sites/[siteId]/keywords
/sites/[siteId]/integrations
/sites/[siteId]/settings
```

### 20.2. Dashboard сайта

Показать:

- время и статус последнего обхода;
- количество известных страниц;
- количество индексируемых собственным анализатором страниц;
- страницы с 2xx/3xx/4xx/5xx;
- страницы с `noindex`;
- страницы, запрещённые robots;
- страницы с canonical на другой URL;
- изменения после прошлого обхода;
- доступные данные Google и Яндекса;
- динамику видимости/позиций;
- состояние интеграций и фоновых задач.

### 20.3. Таблица страниц

Обязательные функции:

- серверная пагинация;
- сортировка;
- полнотекстовый поиск по URL;
- фильтры по HTTP-статусу, indexability, источнику и наличию ошибок;
- выбор колонок;
- переход в карточку страницы;
- сохранение фильтров в URL;
- состояния loading, empty и error;
- экспорт текущей выборки в CSV допускается как post-MVP.

### 20.4. UX-требования

- русский интерфейс;
- desktop-first, но без поломок на мобильных экранах;
- доступность с клавиатуры;
- контрастные статусы, статус нельзя передавать только цветом;
- подтверждение опасных действий;
- фоновые процессы показывают актуальный статус после перезагрузки страницы;
- длинные URL корректно сокращаются визуально, но доступны целиком.

## 21. Нефункциональные требования

### 21.1. Надёжность

- перезапуск API или worker не теряет задания;
- повторная доставка job не создаёт дубли;
- незавершённый crawl можно диагностировать;
- одна ошибка страницы не останавливает весь обход;
- миграции базы обратимы там, где это практически возможно.

### 21.2. Производительность

- API для обычных CRUD-операций должен отвечать без выполнения crawler-работы;
- списки страниц всегда пагинируются на сервере;
- индексы базы создаются для tenant scope, URL, статусов и временных рядов;
- dashboard использует агрегаты и не сканирует всю таблицу snapshots при каждом открытии;
- лимиты crawler настраиваются для каждого сайта;
- первоначальная целевая ёмкость: 100 сайтов, до 100 000 известных URL суммарно.

### 21.3. Наблюдаемость

- структурированные JSON-логи;
- уровни log level через env;
- request ID и job ID;
- health checks PostgreSQL и Redis;
- метрики длительности job и количества ошибок;
- секреты, cookies, пароли и OAuth tokens в логах запрещены.

## 22. Переменные окружения

Минимальный набор:

```dotenv
NODE_ENV=
APP_URL=
WEB_URL=
API_URL=
DATABASE_URL=
REDIS_URL=
COOKIE_SECRET=
ACCESS_TOKEN_SECRET=
REFRESH_TOKEN_SECRET=
CREDENTIALS_ENCRYPTION_KEY=
INITIAL_OWNER_EMAIL=
INITIAL_OWNER_PASSWORD=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=
YANDEX_CLIENT_ID=
YANDEX_CLIENT_SECRET=
YANDEX_REDIRECT_URI=
SERP_PROVIDER=
SERP_PROVIDER_API_KEY=
LOG_LEVEL=
ALLOW_PRIVATE_CRAWL_TARGETS=false
```

В репозитории хранится только `.env.example` без секретных значений.

## 23. План реализации

Этапы выполняются последовательно. Один запуск Codex должен реализовывать один этап либо явно ограниченную часть этапа. Завершение этапа не означает автоматическое разрешение начинать следующий: переход выполняется только по новой явной задаче владельца.

### Этап 0. Основа монорепозитория

- создать pnpm workspace и Turborepo;
- создать `web`, `api`, `worker` и общие packages;
- настроить TypeScript strict, lint, format, test и build;
- добавить Docker Compose с PostgreSQL и Redis;
- добавить `.env.example`, README и health endpoints;
- настроить CI-команды локально.

Результат: чистый checkout устанавливается, проверяется и собирается корневыми командами; `web`, `api` и `worker` запускаются как отдельные приложения; Docker Compose конфигурация PostgreSQL и Redis валидна.

На этапе 0 не реализовывать функции этапа 1: production-модель пользователей, auth flow, бизнес-CRUD, crawler и внешние интеграции. Допускается только инфраструктурный каркас, необходимый для запуска и проверок.

### Этап 1. Пользователь, workspace, проекты и сайты

- Prisma schema и первая миграция;
- seed первого владельца;
- login/logout/refresh/me;
- workspace membership guard;
- CRUD проектов;
- добавление и настройка сайта;
- базовый layout интерфейса.

Результат: владелец может войти, создать проект и добавить сайт.

### Этап 2. Crawler

- URL normalization;
- SSRF guard;
- robots и sitemap;
- очереди BullMQ;
- загрузка и анализ HTML;
- страницы, snapshots и ссылки;
- прогресс, отмена, retry и финализация;
- unit/integration tests crawler.

Результат: сайт сканируется в фоне, а результаты переживают перезапуск процессов.

### Этап 3. Интерфейс аудита и сравнение

- dashboard сайта;
- список и карточка страниц;
- история сканирований;
- сравнение двух завершённых запусков;
- фильтры, сортировка и пагинация;
- плановый запуск по cron.

Результат: пользователь видит текущее состояние сайта и изменения.

### Этап 4. Google и Яндекс

- безопасное хранение credentials;
- OAuth Google и Яндекс;
- выбор property/host;
- daily sync;
- Search Performance;
- URL Inspection и статусы индексации;
- quota-aware queues;
- интерфейс интеграций и индексации.

Результат: crawler-данные сопоставляются с официальными данными поисковиков.

### Этап 5. Ключевые слова и позиции

- CRUD ключевых слов;
- нормализованная история средних позиций;
- RankProvider contract;
- очередь точных проверок;
- адаптер выбранного провайдера после передачи credentials;
- графики и таблица позиций.

Результат: позиции хранятся с источником, регионом, устройством и историей.

## 24. Критерии приёмки MVP

1. Чистый checkout запускается по инструкции README.
2. Миграции и seed выполняются без ручного изменения базы.
3. Владелец может авторизоваться и не имеет доступа к чужому workspace.
4. Невалидный или небезопасный URL сайта отклоняется.
5. Сканирование выполняется worker-процессом, а API сразу возвращает идентификатор запуска.
6. Crawler обнаруживает URL из sitemap и внутренних ссылок.
7. Crawler соблюдает robots, лимиты, max pages и границы host.
8. После перезапуска worker незавершённые задания восстанавливаются либо завершаются диагностируемой ошибкой.
9. Для каждой HTML-страницы доступны последний status, title, description, H1, canonical и indexability.
10. Повторный обход показывает добавленные, исчезнувшие и изменившиеся страницы.
11. Ошибка одной страницы не делает весь запуск неуспешным.
12. Подключённая Search Console показывает аналитику и результаты доступных URL inspections.
13. Подключённый Яндекс Вебмастер показывает доступную аналитику индексации и запросов.
14. Пользователь может создать ключевое слово с регионом и устройством.
15. Каждое измерение позиции содержит источник и тип `AVERAGE` или `EXACT`.
16. Без SERP credentials интерфейс показывает «провайдер не настроен», а не выдуманные данные.
17. В логах отсутствуют пароли, cookies и OAuth credentials.
18. Проходят lint, typecheck, unit tests, integration tests и production build.

## 25. Definition of Done для каждого этапа

Этап считается завершённым, только если:

- реализованы все обязательные пункты этапа;
- добавлены миграции для изменений схемы;
- добавлены тесты на новую бизнес-логику и критические ошибки;
- проходят `lint`, `typecheck`, `test` и `build`;
- API-контракты отражены в OpenAPI;
- обработаны loading/empty/error states интерфейса;
- новые env-переменные добавлены в `.env.example`;
- README содержит команды запуска и проверки;
- не осталось заглушек, которые выглядят как работающая интеграция;
- технический долг и отложенные решения явно записаны в документации.

## 26. Правила работы Codex

При выполнении данного ТЗ Codex должен:

1. Полностью прочитать применимый `AGENTS.md`, этот документ, существующий код и конфигурации выбранных custom agents.
2. Использовать минимальный набор skills, соответствующий текущей части работы; `$version-guard` обязателен перед любым изменением зависимостей.
3. Реализовывать один этап или явно ограниченную часть этапа за раз и не переходить к следующему этапу автоматически.
4. Перед изменениями проверить состояние репозитория, сохранить пользовательские правки и сформировать короткий план с проверяемым результатом.
5. Для крупной задачи использовать только необходимых custom agents согласно `AGENTS.md`; главный Codex сохраняет ответственность за общий контракт, shared-файлы и интеграцию.
6. Не выполнять масштабную переработку соседних модулей без необходимости.
7. Не удалять пользовательские изменения и не применять destructive git-команды.
8. Использовать миграции, а не ручное изменение production-схемы.
9. Не обходить типизацию через необоснованные `any`, `@ts-ignore` или отключение strict checks.
10. Не считать работу завершённой без запуска релевантных `lint`, `typecheck`, `test` и `build`.
11. При невозможности проверить внешнюю интеграцию реализовать контракт и тестовый adapter, но явно сообщить, что реальная интеграция не проверена.
12. Не использовать mock-данные в production-пути.
13. Фиксировать существенные архитектурные решения в `docs/adr/`.
14. После выполнения сообщать:
    - что реализовано;
    - какие файлы изменены;
    - какие версии зависимостей выбраны и как они были проверены;
    - какие проверки прошли;
    - какие проверки не удалось выполнить и почему;
    - что осталось и какие внешние данные нужны.

## 27. Внешние зависимости и решения владельца

До полной проверки этапов 4–5 владелец должен предоставить или выбрать:

- OAuth application Google;
- OAuth application Яндекс;
- подтверждённые сайты в Search Console и Яндекс Вебмастере;
- конкретного SERP-провайдера;
- API key и допустимый бюджет SERP-провайдера;
- production-домен и среду размещения;
- политику хранения исторических snapshots.

Отсутствие этих данных не блокирует этапы 0–3.

## 28. Официальные источники

- Node.js release schedule: https://nodejs.org/en/about/previous-releases
- NestJS queues: https://docs.nestjs.com/techniques/queues
- NestJS migration guide: https://docs.nestjs.com/migration-guide
- Next.js releases: https://nextjs.org/blog
- shadcn/ui documentation: https://ui.shadcn.com/docs
- Google Search Console API: https://developers.google.com/webmaster-tools
- Google Search Console limits: https://developers.google.com/webmaster-tools/limits
- Google Indexing API limitations: https://developers.google.com/search/apis/indexing-api/v3/quota-pricing
- Яндекс Вебмастер API: https://yandex.com/dev/webmaster/doc/ru/

---

Конец технического задания версии 0.2.
