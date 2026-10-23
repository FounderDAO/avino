# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Avino — портал недвижимости для Узбекистана. Монорепо на pnpm workspaces (Node 22, pnpm 9).
Отвечать на русском; код, ветки, коммиты, роуты и enum'ы — на английском.

Подробные правила проекта (бизнес-правила, роли, статусы объявлений, формат ответа по задаче,
TASKS/DONE/ADR) — в `docs/CLAUDE.md`. Внимание: его §0 устарел («Greenfield, кода нет»),
код давно есть, актуальная структура описана ниже.

## Команды

```bash
pnpm install
cp .env.example .env            # JWT_ACCESS_SECRET / JWT_REFRESH_SECRET обязательны, иначе api не стартует
pnpm infra:up                   # только Postgres+PostGIS и Redis (docker compose)
pnpm --filter @avino/shared build   # обязательно до api/web/client: они импортят shared из dist/
pnpm --filter @avino/api prisma:generate
cd apps/api && set -a && . ../../.env && set +a && npx prisma migrate deploy && npx prisma db seed && node prisma/seed-admin.cjs
pnpm dev                        # shared build + api(:4000) + web(:3000) + client(:3001)
pnpm dev:api | dev:web | dev:client
pnpm stack:up                   # весь стек в Docker (профиль app), логи: pnpm stack:logs
```

Вход в dev: `admin@avino.uz` (роль ADMIN). EMAIL-OTP в dev не отправляется, а пишется в лог api
(`docker compose --profile app logs api | grep "код для входа"`). Prisma CLI сам `.env` не читает —
окружение экспортировать через `set -a && . .env && set +a`.

Проверки (то же, что гоняет CI `.github/workflows/ci.yml`):

```bash
pnpm --filter @avino/api build && pnpm --filter @avino/api test        # jest, *.spec.ts рядом с кодом
pnpm --filter @avino/api exec jest src/listings/listings.service.spec.ts   # один unit-тест
pnpm --filter @avino/api test:int                                      # *.int-spec.ts, нужен живой PostGIS
pnpm --filter @avino/api exec jest --config jest.int.config.js src/geo/districts.service.int-spec.ts --runInBand
pnpm --filter @avino/web --filter @avino/client lint
pnpm --filter @avino/client test                                       # vitest; у web тестов почти нет
pnpm --filter @avino/client exec vitest run src/lib/format.test.ts     # один тест
pnpm --filter @avino/web --filter @avino/client build                  # next build = tsc-гейт фронтов
pnpm format:check
```

- **OpenAPI drift-check:** CI пересобирает `apps/api/openapi.public.json` и `openapi.internal.json`
  и падает, если они отличаются от закоммиченных. После изменения контроллеров/DTO:
  `pnpm --filter @avino/api openapi:export` и закоммитить оба файла.
- Int-спеки делят одну БД и пересекаются гео-фикстурами — гонять по одному файлу, `--runInBand`.
- CI применяет все миграции начисто на `postgis/postgis:16-3.4`; обычный postgres не подходит
  (миграции создают расширение postgis).

## Архитектура

```
apps/api      @avino/api     NestJS + Prisma + PostgreSQL/PostGIS + Redis + BullMQ + S3/R2, порт 4000
apps/web      @avino/web     Next.js — АДМИНКА (/admin), порт 3000
apps/client   @avino/client  Next.js — ПУБЛИЧНЫЙ портал (next-intl, uz/ru/en), порт 3001
packages/shared @avino/shared  общие enum'ы/типы/константы; собирается в dist/
```

Мобильное приложение (Flutter) — отдельный репозиторий; API обязан оставаться совместимым
со старыми сборками, изменения API для мобилки описываются в `LAST_CHANGED_API.md` / `docs/MOBILE_API_CHANGES.md`.

**Границы задач:** одна задача — одна app-папка, кроме изменений общего контракта в `packages/shared`.
Публичный UI — только `apps/client`, админка — только `apps/web`.

### API (`apps/api`)
- Модуль на домен в `src/<domain>/` (listings, search, moderation, chat, auth, promotions, listing-imports…);
  админские контроллеры — `src/admin/` и `admin-*.controller.ts` внутри доменов.
- `main.ts`: Sentry (`instrument.ts`) импортируется первым; глобальный префикс `api` + URI-версионирование —
  все контроллеры объявляют `version: '1'`, неверсионированные роуты запрещены. Глобально: `ValidationPipe`
  с whitelist (лишнее поле → 400), `AllExceptionsFilter` (единый error-envelope), `RequestIdInterceptor`,
  helmet, CORS из env. Refresh-токен — httpOnly cookie `avino_rt`.
- Контракт API: snake_case в запросах/ответах (исключение — `GET /settings/public`, camelCase);
  деньги и площади — Decimal-строки. Swagger: `/api/docs` (public) и `/api/docs-internal`.
- Фоновые задачи — BullMQ в `src/queues/` (email, saved-search alerts, promotions, media-cleanup, импорт фото).
- Realtime — socket.io через `RedisIoAdapter` (`src/realtime/`), чтобы emit доходил до всех инстансов.
- Геопоиск только через PostGIS (raw SQL в миграциях/запросах). Схема — `prisma/schema.prisma`,
  миграции — `prisma/migrations/`, сиды — `prisma/seed*.cjs`.

### Фронты (`apps/web`, `apps/client`)
- Все запросы из компонентов — через RTK Query: `src/store/api/*Api.ts` поверх `baseApi.ts` и
  `baseQuery.ts` (reauth: Bearer access-токен + refresh по cookie). Никаких `fetch`/axios в компонентах.
- `apps/client/src/lib/api/*` — серверный (SSR) слой: base URL берётся из `API_INTERNAL_URL`
  (в Docker `http://api:4000`), иначе из `NEXT_PUBLIC_API_BASE_URL`, который инлайнится при сборке.
- `apps/client`: роуты под `src/app/[locale]/`, тексты — `messages/{uz,ru,en}.json`, UI фич — `src/features/<feature>/`.
- `NEXT_PUBLIC_*` задаются build-arg'ами Docker — смена значения требует пересборки образа.

### Деплой
- Compose-overlays: `docker-compose.yml` (dev) → `docker-compose.prod.yml` → `docker-compose.staging.yml`.
  Сервис `migrate` (migrate deploy + seed + seed-admin) отрабатывает до старта api.
- Прод: `deploy/deploy.sh [--ref <tag>]`; тест-стенд: `deploy/deploy-staging.sh` (api в dev-режиме,
  OTP в логах). Caddy с авто-TLS: `avino.uz` → client, `admin.avino.uz` → web, `api.avino.uz` → api.
  Подробнее — `deploy/README.md`.

## Документация
`docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DB_SCHEMA.md`, `docs/ENV.md`, `docs/adr/` (ADR-XXXX),
`docs/TASKS.md` (только незавершённое) и `docs/DONE.md` (только смерженное), `docs/GUIDE_*.md` по интеграциям.

## GitHub-авторизация

GitHub-операции (push, PR, gh) идут **по HTTPS**; креды отдаёт `gh`
(`credential.helper = gh auth git-credential`). **Токен-файл `~/.gh_token`
больше не используем.**

Если `gh auth status` показывает «not logged in» или невалидный токен —
авторизуйся интерактивно (device-flow в браузере):

```bash
gh auth login -h github.com -w
gh auth setup-git   # чтобы git брал креды у gh по HTTPS
```

- `origin` использует HTTPS (`https://github.com/FounderDAO/avino.git`); креды отдаёт gh.

## Прочее

- Источник правды дизайна — `apps/claudeDesign/`; редизайн на моках: `apps/client`
  (публичный портал) + `apps/web` (админка).
- `apps/*_old`, `apps/claudeDesign`, `apps/design_handoff_avino` — только на диске,
  в GitHub не пушим (см. `.gitignore`), из pnpm workspace исключены. В свежем клоне их нет.
- Суб-агенты `.claude/agents/avino-impl` (Sonnet, реализация) и `avino-chore` (Haiku, рутина)
  пишут только код и не трогают git — git и PR ведёт основная сессия.
