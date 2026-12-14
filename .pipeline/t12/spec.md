# t12 — mcp/T8: страница согласия OAuth в личном приложении

Источник: issue #12 (эпик #4); решения: `docs/specs/2026-12-13-lalepro-mcp-design.md`, «Авторизация» и
«Анти-цели» (не ломать вход и синхронизацию приложения); план `docs/specs/2026-12-13-lalepro-mcp-plan.md`,
Task 8 и Global Constraints; тело задачи — `docs/specs/2026-12-13-mcp-issues.md`, «Задача T8».

## 1. Цель

OAuth 2.1-сервер Supabase личного проекта отправляет владельца на страницу согласия, которая живёт
в личном приложении (Cloudflare Pages, путь `/oauth-consent`). Задача добавляет эту страницу: владелец входит в личный
аккаунт, видит имя клиента (ChatGPT или Claude) и адрес возврата, нажимает «Разрешить» или
«Отклонить» и возвращается в клиент. Адрес возврата не из трёх разрешённых отклоняется, и страница
показывает этот адрес. Вход и синхронизация приложения не меняются: страница состоит из
трёх отдельных файлов, они попадают в `--personal`-сборку.

## 2. Критерии приёмки

Обозначения:
- `G` — глобальный объект контекста `node:vm`, в котором выполнен `personal/oauth/guards.js`.
  Контекст создаётся пустым (без `document`, `window`, `fetch`, `URL`, `URLSearchParams`) — в нём
  проверяется загрузка (AC-1). Перед вызовами функций (AC-3…AC-14) тест передаёт в `G` встроенные
  `URL` и `URLSearchParams` Node. Функции вызываются как свойства `G`; константа `ALLOWED_CALLBACKS`
  читается через `vm.runInContext("ALLOWED_CALLBACKS", G)`, потому что глобальный `const` не
  создаёт свойства `G`.
- `ID` = `ABCDEFGHIJKLMNOPQRSTUVWXYZ012345` — синтетический `authorization_id`.
- `A` = `11111111-1111-4111-8111-111111111111`, `B` = `22222222-2222-4222-8222-222222222222` —
  синтетические UUID.
- `CB` — каждый из трёх разрешённых callback:
  `https://chatgpt.com/connector_platform_oauth_redirect`,
  `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`.
- `D(cb)` — детали
  `{authorization_id: ID, client: {id: A, name: "ChatGPT"}, redirect_uri: cb, scope: "openid", user: {id: B}}`.

Сигнатуры функций `guards.js` — решение по умолчанию, см. раздел 6.

| ID | Вход или состояние | Ожидаемый результат | Где проверить |
|---|---|---|---|
| AC-1 | `guards.js` выполнен в пустом контексте `node:vm` (без `document`, `window`, `fetch`, `URL`, `URLSearchParams`) | выполнение без исключения; `typeof G[f] === "function"` для `authId`, `allowedScope`, `checkDetails`, `safeRedirect`, `existingConsentRedirect`, `emailAllowed`, `sessionAllowed`; `vm.runInContext("ALLOWED_CALLBACKS", G)` возвращает значение без исключения | `personal/oauth/consent.test.mjs` |
| AC-2 | `vm.runInContext("ALLOWED_CALLBACKS", G)` | `Array.isArray` — `true`; длина 3, элементы — три `CB` в порядке выше (сравнение по элементам: массив из другого realm); `Object.isFrozen(...) === true` | там же |
| AC-3 | `authId("?authorization_id="+ID)`; повтор параметра (`…&authorization_id=`+A); `../x`; UUID A; `ID+"x"`; пустая строка | `ID`; во всех остальных случаях `null` | там же |
| AC-4 | `allowedScope` с `"openid"`, `"openid email offline_access"`, `"offline_access email openid"`; с `"openid email email"`, `"email offline_access"`, `"openid profile"`, не-строкой (`undefined`, `["openid"]`) | `true` для первых трёх; `false` для остальных | там же |
| AC-5 | `checkDetails(D(cb), ID, B)` для каждого из трёх `CB`; то же со scope `"openid email offline_access"` | `true` | там же |
| AC-6 | `checkDetails(d, ID, B)`, где `d` — `D(CB[0])` с одной правкой: `redirect_uri` = `https://evil.test/callback`; `redirect_uri` = `CB[0]+"/extra"`; `redirect_uri` = `CB[0]+"?x=1"`; `redirect_uri` = `http://chatgpt.com/connector_platform_oauth_redirect`; `client: {id: "not-a-uuid"}`; `client` нет; scope `"openid profile"`; `user: {id: A}`; `authorization_id: A`. Также `checkDetails({redirect_url: CB[0]}, ID, B)`, `checkDetails(null, ID, B)`, `checkDetails(D(CB[0]), ID, "")` | `false` в каждом случае | там же |
| AC-7 | `safeRedirect(cb+"?code=test&state=state", cb)` для каждого `CB` | возвращает ту же строку | там же |
| AC-8 | `safeRedirect(x, CB[0])`, где `x`: `https://evil.test/callback?code=x&state=y`; `CB[0]+"/extra?code=x&state=y"`; `CB[0]+"?code=x"`; `CB[0]+"?code=x&state=y&code=z"`; `CB[0]+"?code=x&error=z&state=y"`; `CB[0]+"?code=test&state=state#secret"`; `CB[1]+"?code=x&state=y"` (другой разрешённый callback); `"not a url"` | `null` в каждом случае | там же |
| AC-9 | `safeRedirect("https://evil.test/callback?code=x&state=y", "https://evil.test/callback")` (callback не из `ALLOWED_CALLBACKS`) | `null` | там же |
| AC-10 | `existingConsentRedirect({redirect_url: cb+"?code=test&state=state"})` для каждого `CB` | возвращает `redirect_url` | там же |
| AC-11 | `existingConsentRedirect` с `{redirect_url: "https://evil.test/callback?code=x&state=y"}`; `{redirect_url: CB[0]+"?error=denied&state=y"}`; `{redirect_url: CB[0]+"?code=test&state=state", client: {id: A}}` (лишний ключ); `{redirect_url: 5}`; `null` | `null` в каждом случае | там же |
| AC-12 | `emailAllowed` с `"owner@example.test"`, `" Owner@Example.test "`; с `"pilot-qa-a@lalepro.example"`, `"X@LALEPRO.EXAMPLE "`, `""`, не-строкой | `true` для первых двух; `false` для остальных | там же |
| AC-13 | `sessionAllowed(s, "owner@example.test")`, где `s` = `{access_token: "t", user: {id: B, email: "owner@example.test", is_anonymous: false, email_confirmed_at: "2026-12-13T10:00:00Z"}}` | `true` | там же |
| AC-14 | `sessionAllowed` с `s` из AC-13 с одной правкой: `access_token: ""`; `access_token` длиной 16385; `user.id: "x"`; `user.is_anonymous: true`; `email_confirmed_at: null`; `user.email: "other@example.test"`; `user.email: "owner@lalepro.example"` при вводе `"owner@lalepro.example"` | `false` в каждом случае | там же |
| AC-15 | Файл `personal/oauth/consent.html` | каждый `<script>` имеет `src`; источники скриптов по порядку — `/oauth-guards.js`, затем `/oauth-consent.js`; нет `<script>` с телом, нет `<style>`, нет атрибутов `style=` и `on…=`; все `src`/`href` — пути от корня сайта (начинаются с `/`), без `http:`/`https:` | там же, статическая проверка файла |
| AC-16 | Файл `personal/oauth/consent.js` и значения `API`, `KEY` из `personal/learning/app.js` | `consent.js` содержит оба значения; в нём нет строки `mbciqpgsyxgamdxxlwtw` (DEV-проект) | там же |
| AC-17 | `node personal/learning/build.mjs <tmp> --personal` | код выхода 0, вывод начинается с `PASS personal learning build`; в `<tmp>` ровно 16 файлов: прежние 13 (`_headers`, `app.js`, `backup.js`, `catalog.js`, `core.js`, `engine.js`, `features.js`, `index.html`, `recovery.js`, `release.json`, `style.css`, `sw.js`, `SHA256SUMS`) плюс `oauth-consent.html`, `oauth-guards.js`, `oauth-consent.js` | тест в `personal/oauth/*.test.mjs` (сборка во временную папку) |
| AC-18 | Сборка из AC-17 | три новых файла побайтно равны `personal/oauth/consent.html`, `personal/oauth/guards.js`, `personal/oauth/consent.js`; в `SHA256SUMS` и в `release.json` → `assets_sha256` есть все три имени с SHA-256 их содержимого | там же |
| AC-19 | `sw.js` из сборки AC-17, объект `HASHES` | ключи — ровно прежние 9: `catalog.js`, `engine.js`, `core.js`, `recovery.js`, `features.js`, `backup.js`, `app.js`, `index.html`, `style.css`; трёх OAuth-файлов в нём нет | там же |
| AC-20 | `node personal/learning/build.mjs <tmp>` (QA-сборка, без `--personal`) | код выхода 0; ровно прежние 13 файлов; ни одного из трёх OAuth-имён нет ни в папке, ни в `SHA256SUMS`, ни в `release.json` | там же |
| AC-21 | ZIP всех файлов личной сборки AC-17; `python qa/v065-release.py <zip> <git rev-parse HEAD> <version из release.json>` | код выхода 0; в выведенном JSON `files` = 16, `worker_assets` = 9 | тест test-author (место выбирает он), команда в разделе 8 |
| AC-22 | Тот же ZIP без `oauth-consent.js`; ZIP личной сборки с прежним набором из 13 файлов | `qa/v065-release.py` завершается с ошибкой (код выхода ≠ 0) | там же |
| AC-23 | `git diff master -- personal/learning/app.js personal/learning/index.html personal/web/ personal/rc/ oauth-consent-dev/` | пусто: приложение, CSP (`_headers`), шаблон service worker и DEV-основа не меняются | ревью, гейт 2 |
| AC-24 | Код `personal/oauth/consent.js` | токен и пароль не записываются в `localStorage`, `sessionStorage`, `indexedDB`, cookie; страница не вызывает `/auth/v1/logout`; запросы к Supabase идут на `API` с `apikey: KEY`, `cache: "no-store"`, `redirect: "error"`, `credentials: "omit"`, таймаутом 15 с; ввод почты, не прошедший `emailAllowed`, не отправляет запрос к Supabase; при `redirect_uri` не из `ALLOWED_CALLBACKS` запрос согласия (`POST …/consent`) не отправляется, на экране текст «Адрес возврата не разрешён: <redirect_uri>» | ревью кода; ручной сценарий раздела 8 |
| AC-25 | Детали прошли `checkDetails` | на экране — имя клиента (`client.name`, через `textContent`), scope, адрес возврата и кнопки «Разрешить» и «Отклонить». Нажатие отправляет `POST /auth/v1/oauth/authorizations/<ID>/consent` с телом `{"action":"approve"}` или `{"action":"deny"}`. Переход — `location.replace` только на результат `safeRedirect(redirect_url, redirect_uri из деталей)`; если там `null` — переход не выполняется, на экране код `REDIRECT_DENIED` | ревью кода; полный поток — на поставке эпика (шаг 5) |

## 3. Что меняется

- Новая страница согласия: `personal/oauth/guards.js` — чистые проверки, классический скрипт без
  `import`/`export` и без обращения к DOM при загрузке; `personal/oauth/consent.js` — поток страницы,
  классический скрипт; `personal/oauth/consent.html` — разметка. Основа — `oauth-consent-dev/`
  (`guards.mjs`, `app.mjs`, `index.html`). Тот же поток: `authorization_id` → вход → детали →
  разрешить/отклонить → безопасный редирект, а также ветка «ранее выданное согласие». Отличия:
  - проект личный: константы `API` и `KEY` в `consent.js` равны значениям из `personal/learning/app.js`;
  - нет `config.mjs`, `configured()`, `clientId`, списков тестовых пользователей и почт. Разрешённые
    callback — `ALLOWED_CALLBACKS`. Клиент проверяется по формату (`client.id` — UUID), допуск
    клиента решает база (`agent_clients`, задача T1);
  - вход — как в личной сборке приложения (`build.mjs`, строки 36–37, и `app.js`, строки 93–94):
    `POST /auth/v1/token?grant_type=password`, запрет `@lalepro.example` до запроса и после ответа,
    почта в ответе совпадает с введённой, токен — непустая строка ≤ 16384, `user.id` — UUID,
    `is_anonymous === false`, `email_confirmed_at` задан. В отличие от приложения — без
    `logout?scope=others` (раздел 6);
  - тексты — для личного использования, без упоминаний DEV, синтетических аккаунтов и «только ChatGPT».
- `personal/learning/build.mjs`: только при `--personal` в сборку добавляются плоские файлы
  `oauth-consent.html` ← `personal/oauth/consent.html`, `oauth-guards.js` ← `personal/oauth/guards.js`,
  `oauth-consent.js` ← `personal/oauth/consent.js`. Они попадают в `release.json` (`assets_sha256`) и
  `SHA256SUMS`, проходят прежнюю проверку на запрещённые строки, но **не** попадают в `HASHES`
  service worker (раздел 6). QA-сборка не меняется.
- Проверено и не меняется: `personal/web/_headers` и `personal/rc/sw.template.js`.
  - CSP `script-src 'self'; style-src 'self'` — страница работает без inline-скриптов и стилей (AC-15).
  - `connect-src` уже разрешает `https://dlnvoxuvsrhbpygixhsa.supabase.co`.
  - `form-action 'none'` не мешает: форма входа отправляется скриптом с `preventDefault`, как в приложении.
  - Переход `location.replace` на callback CSP не ограничивает.
  - Страница открывается по адресу `/oauth-consent` (его владелец указывает в Supabase, раздел 6):
    Pages отдаёт по нему `oauth-consent.html` без редиректа. Скрипты и стили подключены путями от
    корня (AC-15), поэтому работают и на `/oauth-consent`, и на `/oauth-consent.html`.
  - Service worker не трогает запросы к адресам вне своего `HASHES`, поэтому страница и её скрипты
    идут из сети.
- Схема данных не меняется.
- Документация: задача её не меняет. Путь авторизации в Supabase (`/oauth-consent`, без `.html`) и
  публикацию описывает T9 (`mcp/README.md`); план эпика и задачу T9 (t13) под этот путь правит
  диспетчер.
- Существующий тест, который меняет test-author: `qa/v065-release.py` — ожидаемый набор файлов
  релиза плюс три OAuth-файла. Ожидание для `HASHES` service worker остаётся прежним (9 файлов).

```files
personal/oauth/guards.js
personal/oauth/consent.js
personal/oauth/consent.html
personal/oauth/consent.test.mjs
personal/learning/build.mjs
qa/v065-release.py
```

## 4. Вне рамок

- Изменения `personal/learning/app.js`, `index.html`, `_headers`, `sw.template.js`, `oauth-consent-dev/`.
- Номер версии сборки (`0.7.3`), публикация на Cloudflare Pages, включение OAuth-сервера и DCR,
  настройка пути авторизации `/oauth-consent` в Supabase — делает владелец на поставке эпика
  (шаги 2–3), описывает T9.
- Живые проверки опубликованного сайта (`qa/learning-live-integrity.mjs`: сейчас там 12 файлов и
  9 в `HASHES`) и workflow `v0xx-live-integrity`. Скрипт запускается на сборках зафиксированных
  старых коммитов; его ожидание для нового релиза обновит задача поставки.
- Отзыв выданного согласия, список согласий, управление клиентами (`agent_clients` — T1).
- Списки допустимых клиентов и владельцев на странице: допуск решает база.
- Стили: отдельного CSS нет, страница использует `/style.css` приложения.
- Автотест DOM-потока `consent.js` (поддельные `document`, `fetch`, `location`): поток проверяется
  ревью, ручным сценарием и приёмкой на поставке.

## 5. Данные пользователей

- Почта и пароль владельца: вводятся на странице и уходят только в Supabase Auth личного проекта
  (`/auth/v1/token`). Пароль стирается из поля сразу после чтения, как в приложении.
- Access token владельца: живёт только в памяти страницы. Он нужен для запроса деталей и согласия
  (`/auth/v1/oauth/authorizations/…`). Не сохраняется ни в каком браузерном хранилище, сбрасывается
  после решения и на `pagehide`.
- `user.id`, `client.id`, `client.name`, `redirect_uri`, `scope` из ответа Supabase: используются для
  проверки и показа на экране, никуда не отправляются.
- В репозитории и тестах — только синтетические UUID и почты (`example.test`). Реальных `client_id`,
  UUID и e-mail нет.

## 6. Решения по умолчанию — подтвердить на гейте 1

Владелец на гейте 1 (2026-12-13) принял все решения ниже как есть. Последние четыре строки — бывшие
открытые вопросы 1–4: на гейте 1 приняты предложения автора.

| Вопрос | Предлагаемое решение | Почему |
|---|---|---|
| Сигнатуры `guards.js` | `authId(search)`, `allowedScope(scope)` — как в основе; `checkDetails(d, id, user)`; `safeRedirect(raw, callback)` — `callback` обязан быть в `ALLOWED_CALLBACKS`, правила (origin и путь, один непустой `state`, ровно один из `code`/`error`, без `#` и userinfo) — как в основе; `existingConsentRedirect(d)`; `emailAllowed(email)`; `sessionAllowed(session, email)` | Конфигурации больше нет, остаются список callback и пользователь из сессии. Редирект привязан к callback, который владелец видел на экране, а не к любому из списка |
| Как проверять клиента | `client.id` — строка в формате UUID. Списка клиентов на странице нет | Клиенты регистрируются через DCR, их `client_id` заранее неизвестны и не должны попасть в репозиторий. Допуск к данным решает `agent_clients` в базе (дизайн, «Авторизация», «Доступ к данным»). В T1 `client_id` — `uuid` |
| Ветка «ранее выданное согласие» (`existingConsentRedirect`) | Сохранить, как в основе. Supabase в ответе на детали вернул только `{redirect_url}` с `code` для разрешённого callback → страница показывает «Ранее выданное согласие» и этот callback (без параметров запроса). Переход — только после нажатия «Продолжить»; «Отменить» — без перехода | Это часть потока основы. Дизайн принимает, что после входа в приложение коннектор авторизуется заново, и без этой ветки повторное подключение упрётся в отказ |
| Вход и выход | Вход — как в приложении (раздел 3). Ни `logout?scope=others`, ни `scope=global`: токен страницы просто отбрасывается | `scope=others` со страницы согласия разлогинил бы приложение и второй коннектор. Основа тоже не выходит |
| Проверки входа в `guards.js` (`emailAllowed`, `sessionAllowed`) | Вынести в чистые функции и покрыть тестом | Запрет `@lalepro.example` из задачи иначе проверяется только вручную |
| OAuth-файлы в `HASHES` service worker | Не включать: только `release.json` и `SHA256SUMS`, как сказано в задаче | Странице офлайн не нужен. Cloudflare Pages отвечает 308 на `*.html` (`qa/ACCEPTANCE-f3.2.md`: из-за этого `index.html` в SW идёт как `/`), а SW предзагружает файлы с `redirect: "error"`. `oauth-consent.html` в `HASHES` мог бы сорвать установку SW, а это ломает офлайн-оболочку приложения (анти-цель) |
| Неизвестный callback | После входа и чтения деталей: если `redirect_uri` нет в `ALLOWED_CALLBACKS`, показать «Адрес возврата не разрешён: <redirect_uri>», кнопок нет, запрос согласия не отправляется | Задача: «отказ с показом этого URI», чтобы владелец добавил его отдельной правкой. Детали доступны только с токеном владельца, поэтому проверка идёт после входа |
| `API` и `KEY` | Литералы в `consent.js`, равные значениям в `app.js` | `app.js` нельзя подключить на странице: он останавливается при `pathname` не `/`. Сборка ничего не подставляет |
| Тексты страницы | Заголовок «Подключение ассистента к LaLePro». Сообщения: «Нет действительного запроса авторизации. Начните подключение из ChatGPT или Claude.»; «Войдите в личный аккаунт LaLePro.»; «Проверьте запрос и выберите действие.»; «Запрос отклонён (<код>).» с кодами `AUTH_HTTP_<nnn>`, `ACCOUNT_DENIED`, `CALLBACK_DENIED`, `CLIENT_OR_REQUEST_DENIED`, `REDIRECT_DENIED`, `REQUEST_FAILED`; кнопки «Разрешить» / «Отклонить» | По-русски, как в приложении (сквозные правила эпика). Коды — как в основе плюс `CALLBACK_DENIED` |
| Список scope | Как в основе: обязателен `openid`, допустимы только `openid`, `email`, `offline_access`, без повторов | Задача: «те же случаи, что `guards.test.mjs`». Расширение списка — строка «Scope от ChatGPT и Claude» ниже |
| Путь авторизации на Cloudflare Pages (бывший вопрос 1) | В Supabase указывается путь `/oauth-consent` (без `.html`). Принято на гейте 1. Шаг 3 поставки эпика и `mcp/README.md` (T9, t13), где сейчас стоит `/oauth-consent.html`, правит диспетчер. Код этой задачи от пути не зависит: файл в сборке — `oauth-consent.html` (AC-17) | Pages отвечает 308 на `/oauth-consent.html` и перенаправляет на `/oauth-consent` (так было с `/index.html`, `qa/ACCEPTANCE-f3.2.md`). Сохраняет ли редирект `?authorization_id=…`, по документам не проверить. По `/oauth-consent` Pages отдаёт `oauth-consent.html` без редиректа |
| Scope от ChatGPT и Claude (бывший вопрос 2) | Оставить список основы. Если клиент попросит, например, `profile`, страница откажет (`CLIENT_OR_REQUEST_DENIED`); если на приёмке клиент запросит другой scope, список расширяется отдельной правкой. Принято на гейте 1 | Задача: «те же случаи, что `guards.test.mjs`». Расширять список без наблюдаемой потребности незачем |
| Ветка «ранее выданное согласие» без деталей клиента (бывший вопрос 3) | Оставить, как в основе: владелец видит только callback. Принято на гейте 1 | Доступ к данным всё равно решает `agent_clients`. Альтернатива — убрать ветку и переподключаться после отзыва согласия в Supabase |
| Сессия входа страницы на сервере (бывший вопрос 4) | Не завершать: сессия в `auth.sessions`, созданная входом по паролю, после решения остаётся (как в основе). Принято на гейте 1 | `logout` со страницы без проверки того, как он задевает выданное OAuth-согласие, рискованнее лишней сессии. Её отзовёт следующий вход в приложение (`scope=others`) |

## 7. Открытые вопросы

Пусто — значит «нет». Вопросы 1–4 прошлой редакции закрыты на гейте 1 и перенесены в раздел 6.

## 8. Сквозная проверка

ZIP создаётся и проверяется по одному абсолютному пути во временной папке (`$T/release.zip`).
`build.mjs` требует, чтобы папки сборки ещё не было, поэтому сборки идут в новые подпапки `$T`.

```bash
node --test personal/oauth/*.test.mjs
T="$(mktemp -d)"                                          # абсолютный путь временной папки
node personal/learning/build.mjs "$T/site" --personal     # затем просмотр "$T/site/SHA256SUMS"
node personal/learning/build.mjs "$T/qa"                  # QA-сборка: без oauth-*
(cd "$T/site" && zip -X "$T/release.zip" *)
python qa/v065-release.py "$T/release.zip" "$(git rev-parse HEAD)" 0.7.3
node scripts/pipeline/gate2.mjs
```

Ручной сценарий (локально, без включённого OAuth-сервера):
1. `python -m http.server 8000` в папке личной сборки. Открыть `http://localhost:8000/oauth-consent.html`
   без параметров (локальный сервер не отдаёт файлы без расширения; на Pages адрес — `/oauth-consent`) → текст «Нет действительного запроса авторизации…», формы входа нет.
2. `…/oauth-consent.html?authorization_id=ABCDEFGHIJKLMNOPQRSTUVWXYZ012345` → видна форма входа.
3. Ввести `x@lalepro.example` и любой пароль → «Запрос отклонён (ACCOUNT_DENIED).». На вкладке Network
   нет запроса к `dlnvoxuvsrhbpygixhsa.supabase.co`.
4. В консоли нет ошибок загрузки скриптов.

Полный поток проверяется на поставке эпика, шаги 2–5: вход, имя клиента и callback на экране,
«Разрешить», возврат в ChatGPT и Claude, повторная авторизация после входа в приложение. На опубликованном
сайте `/oauth-consent?authorization_id=…` открывается без редиректа, с CSP из `_headers`, в консоли нет
нарушений CSP.
