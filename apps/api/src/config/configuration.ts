import { registerAs } from '@nestjs/config';
import { parseCorsOrigins } from '../common/cors/cors.options';
import { resolveSwaggerEnabled } from '../common/openapi/swagger.gating';

/**
 * Типизированные namespaced-конфиги (TASK-022).
 *
 * Доступ через ConfigService:
 *   configService.get('database.url')
 *   configService.get<AppConfig>('app')
 *
 * Значения уже провалидированы в env.validation.ts на этапе старта.
 */

export const appConfig = registerAs('app', () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.API_PORT ?? '4000', 10),
  // Базовый URL публичного портала для deep-link в email/push (ADR-0102).
  publicUrl: process.env.APP_PUBLIC_URL ?? 'https://avino.uz',
}));

// CORS allowlist (TASK-024, ENV.md §15). Origin-список НЕ хардкодится — берётся
// из CORS_ORIGINS (CSV). Без переменной — dev-дефолт http://localhost:3000
// (origin самой админки в dev); в prod значение обязательно задаётся явно.
export const corsConfig = registerAs('cors', () => ({
  origins: parseCorsOrigins(
    process.env.CORS_ORIGINS ?? 'http://localhost:3000',
  ),
}));

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL,
}));

export const redisConfig = registerAs('redis', () => ({
  url: process.env.REDIS_URL,
}));

export const s3Config = registerAs('s3', () => ({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? 'us-east-1',
  bucket: process.env.S3_BUCKET,
  accessKeyId: process.env.S3_ACCESS_KEY_ID,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  // S3-compatible (MinIO/Spaces) обычно требует path-style. Дефолт true;
  // явный "false" нужен для нативного AWS S3 с virtual-hosted-style.
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  // Базовый публичный URL/CDN. Если задан — getObjectUrl возвращает публичный
  // URL (объекты заливаются с public-read ACL). Если пуст — возвращается
  // presigned GET URL (приватный bucket). См. ARCHITECTURE §14, ENV §9.
  publicBaseUrl: process.env.S3_PUBLIC_BASE_URL,
  signedUrlTtl: parseInt(process.env.S3_SIGNED_URL_TTL ?? '3600', 10),
  // Окно, внутри которого presigned URL одного ключа не меняется (кеш фото у
  // браузера/приложения). Дефолт — сутки. Срок URL = окно + TTL (≤ 7 суток).
  signedUrlWindow: parseInt(process.env.S3_SIGNED_URL_WINDOW ?? '86400', 10),
  // Корень-неймспейс ключей media для ИЗОЛЯЦИИ сред на общем бакете (dev|staging|
  // prod). Пусто → плоский `listings/...` (back-compat, одна среда = один бакет).
  keyPrefix: (process.env.S3_KEY_PREFIX ?? '').replace(/^\/+|\/+$/g, ''),
}));

export const mapsConfig = registerAs('maps', () => ({
  yandexApiKey: process.env.YANDEX_MAPS_API_KEY,
}));

export const smsConfig = registerAs('sms', () => ({
  eskizEmail: process.env.ESKIZ_EMAIL,
  eskizPassword: process.env.ESKIZ_PASSWORD,
  eskizBaseUrl: process.env.ESKIZ_BASE_URL,
  eskizFrom: process.env.ESKIZ_FROM,
  // Master-флаг отправки SMS по умолчанию: явное ESKIZ_ENABLED → оно; иначе
  // true (SMS — основной канал логина). Перебивается runtime-строкой в
  // app_settings (admin-тоггл), как у telegram.notificationStateDefault.
  enabled:
    process.env.ESKIZ_ENABLED != null
      ? process.env.ESKIZ_ENABLED === 'true'
      : true,
}));

export const translateConfig = registerAs('translate', () => ({
  provider: process.env.TRANSLATE_PROVIDER ?? 'yandex',
  apiKey: process.env.TRANSLATE_API_KEY,
  folderId: process.env.TRANSLATE_FOLDER_ID,
  // Перевод при одобрении модератором (SEO AUD-14): платный провайдер, поэтому
  // включается явно — решение владельца. Без него перевод — кнопкой в админке.
  onApprove: process.env.TRANSLATE_ON_APPROVE === 'true',
}));

// Фоновое истечение промо VIP/TOP (TASK-123, ENV.md). expiryCron — расписание
// repeatable-джобы (по умолчанию каждую минуту); concurrency воркера и размер
// батча sweep'а ограничивают нагрузку на БД. Поиск и так time-guard'ит истёкшую
// промо в SQL (ADR-0004 §4), джоба лишь приводит ledger/read-cache в покой.
export const promotionConfig = registerAs('promotion', () => ({
  // Master-флаг ДОСТУПНОСТИ продвижения для клиентов (ADR-0100). По умолчанию
  // ВЫКЛЮЧЕНО (ранний этап — кнопку «Продвинуть» прячем). Явный
  // PROMOTION_ENABLED=true → true. Перебивается runtime-строкой
  // promotions_enabled в app_settings (admin-тоггл). НЕ путать с expiry* ниже —
  // те про cron истечения промо.
  enabled:
    process.env.PROMOTION_ENABLED != null
      ? process.env.PROMOTION_ENABLED === 'true'
      : false,
  expiryCron: process.env.PROMOTION_EXPIRY_CRON ?? '* * * * *',
  expiryConcurrency: parseInt(
    process.env.PROMOTION_EXPIRY_CONCURRENCY ?? '1',
    10,
  ),
  expiryBatchSize: parseInt(process.env.PROMOTION_EXPIRY_BATCH_SIZE ?? '100', 10),
}));

export const activeListingLimitConfig = registerAs('activeListingLimit', () => ({
  // Лимит числа активных (ACTIVE + на модерации NEW) объявлений обычного
  // клиента. По умолчанию 2. ACTIVE_LISTING_LIMIT=N → N. Перебивается
  // runtime-строкой active_listing_limit в app_settings (admin-настройка).
  // `0` = без лимита. Профессионалов (AGENT/AGENCY) не касается.
  default: parseInt(process.env.ACTIVE_LISTING_LIMIT ?? '2', 10),
}));

export const mapHoverRecenterConfig = registerAs('mapHoverRecenter', () => ({
  // Центрирование карты к пину при наведении на карточку в /search (поведение
  // «карта едет»). По умолчанию ВЫКЛЮЧЕНО — карта стоит на месте (Zillow-режим).
  // MAP_HOVER_RECENTER_ENABLED=true → true. Перебивается runtime-строкой
  // map_hover_recenter в app_settings (admin-тоггл).
  enabled:
    process.env.MAP_HOVER_RECENTER_ENABLED != null
      ? process.env.MAP_HOVER_RECENTER_ENABLED === 'true'
      : false,
}));

export const legalConsentConfig = registerAs('legalConsent', () => ({
  // Требовать согласие с Правилами/Политикой при первом входе. По умолчанию
  // ВЫКЛЮЧЕНО (fail-safe, как promotions/mapHoverRecenter). Явный
  // LEGAL_CONSENT_REQUIRED=true → true. Перебивается runtime-строкой
  // legal_consent_required в app_settings (admin-тоггл).
  required:
    process.env.LEGAL_CONSENT_REQUIRED != null
      ? process.env.LEGAL_CONSENT_REQUIRED === 'true'
      : false,
  // Текущая версия юр-документов. При изменении текстов админ поднимает версию
  // (app_settings legal_consent_version) → пользователи соглашаются заново.
  version: parseInt(process.env.LEGAL_CONSENT_VERSION ?? '1', 10),
}));

// Фоновая чистка осиротевших фото в R2 (ADR-0099). Деструктивно → по умолчанию
// ВЫКЛЮЧЕНО (явный MEDIA_CLEANUP_ENABLED=true в deploy env включает). cron —
// расписание (по умолчанию ежедневно 04:00); graceHours — не трогать объекты
// моложе N часов (защита от гонки с только что загруженным фото, чья DB-строка
// могла ещё коммититься); batchSize — потолок объектов на запуск.
export const mediaCleanupConfig = registerAs('mediaCleanup', () => ({
  enabled: process.env.MEDIA_CLEANUP_ENABLED === 'true',
  cron: process.env.MEDIA_CLEANUP_CRON ?? '0 4 * * *',
  graceHours: parseInt(process.env.MEDIA_CLEANUP_GRACE_HOURS ?? '24', 10),
  batchSize: parseInt(process.env.MEDIA_CLEANUP_BATCH_SIZE ?? '500', 10),
  // Наблюдательный режим: логировать, что удалили БЫ, но НЕ удалять. Default true
  // (безопаснее — первое включение наблюдательное; явный `false` включает удаление).
  dryRun: process.env.MEDIA_CLEANUP_DRY_RUN !== 'false',
  // Автостоп: если доля «сирот» среди осмотренной выборки выше — прерваться (не та/
  // пустая база, чужой бакет). Default 0.5.
  maxDeleteRatio: parseFloat(process.env.MEDIA_CLEANUP_MAX_DELETE_RATIO ?? '0.5'),
}));

// Ежедневное обновление курса USD/UZS с сайта ЦБ Узбекистана (cbu.uz). Ключ API
// не требуется — данные публичны. cron определяет расписание repeatable-джобы
// (по умолчанию 06:00 ежедневно, Ташкентское время); cbuBaseUrl — базовый адрес
// API ЦБ (меняется редко, но может потребоваться переопределение в prod).
export const exchangeRateConfig = registerAs('exchangeRate', () => ({
  cron: process.env.EXCHANGE_RATE_CRON ?? '0 6 * * *',
  timezone: process.env.EXCHANGE_RATE_TZ ?? 'Asia/Tashkent',
  cbuBaseUrl: process.env.CBU_BASE_URL ?? 'https://cbu.uz',
}));

// Polling-матчер saved-search алертов (TASK-102, ENV.md). alertCron — расписание
// repeatable-джобы check_saved_searches (по умолчанию каждые 5 минут — алерты не
// требуют минутной срочности); concurrency воркера, alertBatchSize — число
// поисков за прогон, alertMaxListings — потолок алертов на один поиск за прогон
// (защита от широкого поиска; остаток подхватывается следующим прогоном).
export const savedSearchConfig = registerAs('savedSearch', () => ({
  alertCron: process.env.SAVED_SEARCH_ALERT_CRON ?? '*/5 * * * *',
  alertConcurrency: parseInt(
    process.env.SAVED_SEARCH_ALERT_CONCURRENCY ?? '1',
    10,
  ),
  alertBatchSize: parseInt(
    process.env.SAVED_SEARCH_ALERT_BATCH_SIZE ?? '100',
    10,
  ),
  alertMaxListings: parseInt(
    process.env.SAVED_SEARCH_ALERT_MAX_LISTINGS ?? '50',
    10,
  ),
}));

// SMTP / email-доставка (TASK-041, TASK-101, ENV.md §13). host/креды опциональны
// на старте (в dev письмо логируется). queueAttempts/queueConcurrency — ретраи и
// параллелизм воркера `email_queue` (по аналогии с translate.*). from имеет
// non-secret дефолт.
export const mailConfig = registerAs('mail', () => ({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT ?? '587', 10),
  user: process.env.SMTP_USER,
  password: process.env.SMTP_PASSWORD,
  from: process.env.SMTP_FROM ?? 'no-reply@avino.uz',
  queueAttempts: parseInt(process.env.EMAIL_QUEUE_ATTEMPTS ?? '3', 10),
  queueConcurrency: parseInt(process.env.EMAIL_QUEUE_CONCURRENCY ?? '2', 10),
}));

// OTP-параметры (TASK-041, ENV.md §8). maxAttempts используется при verify
// (TASK-042) — заводим весь namespace сразу, чтобы не переописывать конфиг.
export const otpConfig = registerAs('otp', () => ({
  ttl: parseInt(process.env.OTP_TTL ?? '300', 10),
  maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS ?? '5', 10),
  resendCooldown: parseInt(process.env.OTP_RESEND_COOLDOWN ?? '60', 10),
  // Тест-стенд: доставлять OTP по телефону через Telegram (admin-чат), минуя
  // Eskiz, — как локально. Default OFF (прод не затрагивается); явный
  // OTP_TELEGRAM_DELIVERY=true включает на staging. В этом режиме SMS-канал
  // не шлёт SMS и не требует включённого SMS-тоггла (см. OtpService).
  telegramDelivery: process.env.OTP_TELEGRAM_DELIVERY === 'true',
  // Обход OTP для номеров-ревьюверов App Store/Play (config-gated, default OFF).
  // bypassEnabled включает приём ЛЮБОГО кода для bypassPhones; bypassPhones —
  // CSV в E.164 (нормализуем пробелы/дефисы/скобки, отбрасываем невалидные).
  bypassEnabled: process.env.OTP_BYPASS_ENABLED === 'true',
  bypassPhones: (process.env.OTP_BYPASS_PHONES ?? '')
    .split(',')
    .map((s) => s.replace(/[\s\-()]/g, ''))
    .filter((s) => /^\+[1-9]\d{7,14}$/.test(s)),
}));

// Общий per-IP rate-limit (TASK-041, ENV.md §8).
export const rateLimitConfig = registerAs('rateLimit', () => ({
  window: parseInt(process.env.RATE_LIMIT_WINDOW ?? '60', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX ?? '100', 10),
  // Лимиты верификации OTP — отдельные оси (H-1, ADR security hardening).
  // verifyWindowS — окно счётчиков per-IP/per-dest (секунды).
  verifyWindowS: parseInt(process.env.OTP_VERIFY_WINDOW_S ?? '60', 10),
  // Максимум verify-запросов per-IP за окно.
  verifyMaxPerIp: parseInt(process.env.OTP_VERIFY_MAX_PER_IP ?? '10', 10),
  // Максимум verify-запросов per-destination за окно.
  verifyMaxPerDest: parseInt(process.env.OTP_VERIFY_MAX_PER_DEST ?? '10', 10),
  // Кумулятивный порог неудачных верификаций до блокировки destination.
  verifyFailThreshold: parseInt(process.env.OTP_VERIFY_FAIL_THRESHOLD ?? '15', 10),
  // TTL кумулятивного счётчика неудач (секунды) — должен перекрывать несколько TTL кода.
  verifyFailTtlS: parseInt(process.env.OTP_VERIFY_FAIL_TTL_S ?? '3600', 10),
  // Время блокировки destination после превышения порога (секунды).
  verifyLockS: parseInt(process.env.OTP_VERIFY_LOCK_S ?? '900', 10),
}));

// JWT / auth-токены (TASK-042, ENV.md §7). access и refresh подписываются
// РАЗНЫМИ секретами; refresh хранится хешированным и ротируется (ADR-0010).
// Секреты обязательны и провалидированы в env.validation.ts — дефолтов нет
// (CLAUDE.md §3 «никаких дефолтов для секретов»).
export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET,
  refreshSecret: process.env.JWT_REFRESH_SECRET,
  accessTtl: parseInt(process.env.JWT_ACCESS_TTL ?? '900', 10),
  refreshTtl: parseInt(process.env.JWT_REFRESH_TTL ?? '604800', 10),
  // Лимит одновременных активных сессий (session families) на пользователя;
  // при логине сверх лимита старейшая по активности family отзывается (ADR-0143).
  maxSessions: parseInt(process.env.AUTH_MAX_SESSIONS ?? '5', 10),
}));

// Refresh-cookie `avino_rt` (ADR-0153, TASK-256). Web-клиенты хранят refresh в
// httpOnly cookie вместо localStorage; mobile по-прежнему шлёт токен в теле.
// НЕ хардкодим prod-домен: пусто → host-only cookie (текущий хост), что и нужно
// на staging (test-api.avino.uz / голый IP, где `.avino.uz` не сядет). В prod
// AUTH_COOKIE_DOMAIN=.avino.uz шарит cookie между порталом и api.avino.uz.
export const authCookieConfig = registerAs('authCookie', () => ({
  // Пустая строка → undefined (host-only cookie). Явный домен уходит как есть.
  domain: process.env.AUTH_COOKIE_DOMAIN || undefined,
  // Secure (cookie только по HTTPS). Булева как строка. Явный AUTH_COOKIE_SECURE
  // → оно; иначе prod=true / dev-staging=false (staging часто по HTTP).
  secure:
    process.env.AUTH_COOKIE_SECURE != null
      ? process.env.AUTH_COOKIE_SECURE === 'true'
      : process.env.NODE_ENV === 'production',
  // Max-Age cookie (сек). По умолчанию = TTL refresh-токена (JWT_REFRESH_TTL),
  // чтобы cookie и токен истекали синхронно. В Express res.cookie ждёт мс.
  maxAgeSec: parseInt(
    process.env.AUTH_COOKIE_MAX_AGE_SEC ??
      process.env.JWT_REFRESH_TTL ??
      '604800',
    10,
  ),
}));

// Google Sign-In (passwordless вход публичного портала). clientIds опциональны
// на старте — без них /auth/google отдаёт 503 AUTH_PROVIDER_UNAVAILABLE. CSV
// разрешённых audience (web-клиент сайта; web-/iOS-клиенты Firebase-проекта
// мобильного приложения — aud мобильных id_token отличается от клиента сайта).
export const googleConfig = registerAs('google', () => ({
  clientIds: (process.env.GOOGLE_CLIENT_ID ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
}));

// Sign in with Apple (passwordless вход публичного портала). clientIds опциональны
// на старте — без них /auth/apple отдаёт 503 AUTH_PROVIDER_UNAVAILABLE. CSV
// разрешённых audience (Service ID веба; в будущем + bundle ID нативного app).
export const appleConfig = registerAs('apple', () => ({
  clientIds: (process.env.APPLE_CLIENT_ID ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
}));

// Swagger / OpenAPI UI (config-gated). enabled определяется resolveSwaggerEnabled:
// явный SWAGGER_ENABLED env → его значение; иначе dev=true / prod=false.
export const swaggerConfig = registerAs('swagger', () => ({
  enabled: resolveSwaggerEnabled(process.env.SWAGGER_ENABLED, process.env.NODE_ENV),
  basicAuthUser: process.env.SWAGGER_USER,
  basicAuthPass: process.env.SWAGGER_PASS,
}));

// Telegram admin-алерты (config-gated, как sms/email). Булевы хранятся строкой
// в env (class-transformer привёл бы любую непустую к true) и парсятся здесь.
export const telegramConfig = registerAs('telegram', () => ({
  botToken: process.env.TELEGRAM_BOT_TOKEN,
  adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID,
  // Включать ли сам OTP-код в сообщение (MVP). Default false — безопаснее
  // (M-5, ADR security hardening). Включить только в dev/staging: =true
  includeOtpCode: process.env.TELEGRAM_INCLUDE_OTP_CODE === 'true',
  // Master-флаг по умолчанию: явное значение → оно; иначе dev=true / prod=false.
  // Перебивается runtime-строкой в app_settings (admin-тоггл).
  notificationStateDefault:
    process.env.TELEGRAM_NOTIFICATION_STATE != null
      ? process.env.TELEGRAM_NOTIFICATION_STATE === 'true'
      : process.env.NODE_ENV !== 'production',
}));

// Настройки слоя доставки уведомлений (email + push, ADR-0102). Master-флаги
// перебиваются runtime-строками в app_settings (admin-тоггл, как SMS/Telegram).
// dispatchCron — расписание BullMQ repeatable job; прочие параметры ограничивают
// нагрузку на БД и антиспам.
export const notificationsConfig = registerAs('notifications', () => ({
  // Master-флаги доступности доставки (env-дефолт true, переб. app_settings).
  emailEnabled:
    process.env.NOTIFICATIONS_EMAIL_ENABLED != null
      ? process.env.NOTIFICATIONS_EMAIL_ENABLED === 'true'
      : true,
  pushEnabled:
    process.env.NOTIFICATIONS_PUSH_ENABLED != null
      ? process.env.NOTIFICATIONS_PUSH_ENABLED === 'true'
      : true,
  // BullMQ repeatable job — расписание диспетчера (по умолчанию каждую минуту).
  dispatchCron: process.env.NOTIFICATION_DISPATCH_CRON ?? '*/1 * * * *',
  // Ретроспектива fan-out: обрабатывать уведомления за последние N минут.
  dispatchLookbackMin: parseInt(
    process.env.NOTIFICATION_DISPATCH_LOOKBACK_MIN ?? '60',
    10,
  ),
  // Максимальное число доставок за один прогон диспетчера.
  dispatchBatch: parseInt(
    process.env.NOTIFICATION_DISPATCH_BATCH ?? '200',
    10,
  ),
  // Параллелизм воркера.
  dispatchConcurrency: parseInt(
    process.env.NOTIFICATION_DISPATCH_CONCURRENCY ?? '1',
    10,
  ),
  // Тротлинг email для NEW_CHAT_MESSAGE: не слать повторное письмо если уже
  // было в течение этого числа минут (30 мин = рекомендуемый антиспам-порог).
  emailChatThrottleMin: parseInt(
    process.env.EMAIL_CHAT_THROTTLE_MIN ?? '30',
    10,
  ),
}));

// Firebase Admin SDK (config-gated). Без кредов FcmService.isConfigured()=false;
// FIREBASE_PRIVATE_KEY хранится с литеральными \n — заменяем перед передачей
// в cert().
export const firebaseConfig = registerAs('firebase', () => ({
  projectId: process.env.FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
}));

// Расписание sweep'а созревших рассылок (ADR-0103). По умолчанию каждую
// минуту — компромисс между задержкой доставки и нагрузкой на БД. Переопределяется
// через BROADCAST_DISPATCH_CRON в deploy env.
export const broadcastsConfig = registerAs('broadcasts', () => ({
  // Расписание sweep'а запланированных рассылок (по умолчанию каждую минуту).
  dispatchCron: process.env.BROADCAST_DISPATCH_CRON ?? '*/1 * * * *',
  // Максимально допустимое число получателей рассылки (M-4, защита от fat-finger /
  // компрометированной сессии админа). Превышение → 422. Default 5000.
  maxRecipients: parseInt(process.env.BROADCAST_MAX_RECIPIENTS ?? '5000', 10),
}));

// Глобальный HTTP throttler (@nestjs/throttler, M-3/H-1). In-memory storage
// (одиночный VPS). THROTTLE_DISABLED=true — выключить (в тест-окружении).
// Значения: глобальный дефолт + два override'а — auth и otp.
export const throttlerConfig = registerAs('throttler', () => ({
  // Полностью выключить гард (для тестов / локального dev без ограничений).
  disabled: process.env.THROTTLE_DISABLED === 'true',
  // Глобальный лимит: N запросов за TTL секунд (per IP, in-memory).
  // Дефолт щедрый (300/60s ≈ 5 rps): нормальный браузинг SPA не ловит 429
  // (за CGNAT/корп-NAT много реальных юзеров делят один публичный IP); DoS-защита
  // остаётся, а auth/otp перекрыты жёсткими override'ами (20/10 за 60s).
  limit: parseInt(process.env.THROTTLE_LIMIT ?? '300', 10),
  ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
  // Auth-роуты (/auth/google, /auth/apple, /auth/refresh, /auth/logout).
  authLimit: parseInt(process.env.THROTTLE_AUTH_LIMIT ?? '20', 10),
  authTtl: parseInt(process.env.THROTTLE_AUTH_TTL ?? '60', 10),
  // OTP-роуты (/auth/otp/request, /auth/otp/verify).
  otpLimit: parseInt(process.env.THROTTLE_OTP_LIMIT ?? '10', 10),
  otpTtl: parseInt(process.env.THROTTLE_OTP_TTL ?? '60', 10),
}));

/**
 * Синхронизация с сайтом после изменения объявления (SEO AUD-11): backend зовёт
 * `POST https://avino.uz/api/seo/sync` — сайт сбрасывает кэш страниц и
 * отправляет URL в IndexNow. Пустой `SEO_SYNC_URL` — синхронизация выключена.
 */
export const seoSyncConfig = registerAs('seoSync', () => ({
  url: process.env.SEO_SYNC_URL ?? '',
  secret: process.env.SEO_SYNC_SECRET ?? '',
  // Задержка схлопывает серию правок одного объявления в один вызов.
  delayMs: parseInt(process.env.SEO_SYNC_DELAY_MS ?? '60000', 10),
}));

export const configurations = [
  appConfig,
  corsConfig,
  databaseConfig,
  redisConfig,
  s3Config,
  mapsConfig,
  smsConfig,
  translateConfig,
  promotionConfig,
  activeListingLimitConfig,
  mapHoverRecenterConfig,
  legalConsentConfig,
  savedSearchConfig,
  mailConfig,
  otpConfig,
  rateLimitConfig,
  jwtConfig,
  authCookieConfig,
  googleConfig,
  appleConfig,
  telegramConfig,
  swaggerConfig,
  exchangeRateConfig,
  mediaCleanupConfig,
  notificationsConfig,
  firebaseConfig,
  broadcastsConfig,
  throttlerConfig,
  seoSyncConfig,
];
