// t12: страница согласия OAuth в личном приложении (AC-1…AC-20 из spec.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Корень репозитория — ближайшая папка вверх, где есть сборщик личного приложения.
let root = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(root, "personal/learning/build.mjs")) && dirname(root) !== root) {
  root = dirname(root);
}

const ID = "ABCDEFGHIJKLMNOPQRSTUVWXYZ012345";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CB = [
  "https://chatgpt.com/connector_platform_oauth_redirect",
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];
// ChatGPT без RFC 9207 у сервера авторизации даёт каждому коннектору свой адрес возврата.
// Идентификатор синтетический.
const GPT = "https://chatgpt.com/connector/oauth/Ab_9-xYz01";
const EMAIL = "owner@example.test";
const OLD_FILES = [
  "_headers", "app.js", "backup.js", "catalog.js", "core.js", "engine.js", "features.js",
  "index.html", "recovery.js", "release.json", "style.css", "sw.js", "SHA256SUMS",
];
const OAUTH_FILES = {
  "oauth-consent.html": "personal/oauth/consent.html",
  "oauth-guards.js": "personal/oauth/guards.js",
  "oauth-consent.js": "personal/oauth/consent.js",
};
const WORKER_FILES = [
  "catalog.js", "engine.js", "core.js", "recovery.js", "features.js", "backup.js", "app.js",
  "index.html", "style.css",
];

const read = (path) => readFileSync(join(root, path), "utf8");
const sha = (data) => createHash("sha256").update(data).digest("hex");

function load() {
  const G = vm.createContext({});
  vm.runInContext(read("personal/oauth/guards.js"), G, { filename: "guards.js" });
  return G;
}

// Входные объекты создаются в realm контекста, как результат res.json() на странице.
function guards() {
  const G = load();
  G.URL = URL;
  G.URLSearchParams = URLSearchParams;
  const parse = vm.runInContext("JSON.parse", G);
  const js = (value) => (value === undefined ? undefined : parse(JSON.stringify(value)));
  return { G, js };
}

const details = (cb) => ({
  authorization_id: ID,
  client: { id: A, name: "ChatGPT" },
  redirect_uri: cb,
  scope: "openid",
  user: { id: B },
});

const session = () => ({
  access_token: "t",
  user: { id: B, email: EMAIL, is_anonymous: false, email_confirmed_at: "2026-12-13T10:00:00Z" },
});

function build(t, ...mode) {
  const tmp = mkdtempSync(join(tmpdir(), "t12-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, "out");
  const stdout = execFileSync(
    process.execPath,
    ["personal/learning/build.mjs", out, ...mode],
    { cwd: root, encoding: "utf8" },
  );
  return { out, stdout };
}

// Значение атрибута так, как его видит браузер: сущности раскрыты, крайние пробелы убраны.
const ENTITIES = {
  amp: "&", quot: '"', apos: "'", sol: "/", period: ".", colon: ":", lowbar: "_", quest: "?",
};
const attrValue = (raw) => raw
  .replace(/&(?:#x([0-9a-f]+);?|#(\d+);?|([a-z]+);)/gi, (entity, hex, dec, name) => {
    if (name) return ENTITIES[name] ?? entity;
    return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec));
  })
  .trim();

// Значение строкового литерала в объявлении `NAME = "…"` (кавычки и пробелы любые).
const literal = (source, name) => new RegExp(
  "(?:^|[;,{}]|\\b(?:const|let|var)\\b)\\s*" + name + "\\s*=\\s*([\"'`])([^\"'`\\n]*)\\1", "m",
).exec(source)?.[2];

function assertHasOauthFiles(out) {
  for (const name of Object.keys(OAUTH_FILES)) {
    assert.ok(existsSync(join(out, name)), "в личной сборке нет " + name);
  }
}

test("AC-1 guards.js загружается в пустом контексте", () => {
  const G = load();
  for (const name of [
    "authId", "allowedScope", "callbackAllowed", "checkDetails", "safeRedirect",
    "existingConsentRedirect", "emailAllowed", "sessionAllowed",
  ]) {
    assert.equal(typeof G[name], "function", name);
  }
  vm.runInContext("ALLOWED_CALLBACKS", G);
});

test("AC-2 ALLOWED_CALLBACKS: три callback, заморожен", () => {
  const list = vm.runInContext("ALLOWED_CALLBACKS", load());
  assert.equal(Array.isArray(list), true);
  assert.equal(list.length, 3);
  CB.forEach((cb, i) => assert.equal(list[i], cb));
  assert.equal(Object.isFrozen(list), true);
});

test("AC-3 authId принимает только один корректный authorization_id", () => {
  const { G } = guards();
  assert.equal(G.authId("?authorization_id=" + ID), ID);
  for (const search of [
    "?authorization_id=" + ID + "&authorization_id=" + A,
    "?authorization_id=../x",
    "?authorization_id=" + A,
    "?authorization_id=" + ID + "x",
    "",
  ]) {
    assert.equal(G.authId(search), null, JSON.stringify(search));
  }
});

test("AC-4 allowedScope", () => {
  const { G, js } = guards();
  for (const scope of ["openid", "openid email offline_access", "offline_access email openid"]) {
    assert.equal(G.allowedScope(scope), true, scope);
  }
  for (const scope of [
    "openid email email", "email offline_access", "openid profile", undefined, ["openid"],
  ]) {
    assert.equal(G.allowedScope(js(scope)), false, JSON.stringify(scope));
  }
});

test("AC-5 checkDetails принимает каждый разрешённый callback", () => {
  const { G, js } = guards();
  for (const cb of CB) {
    assert.equal(G.checkDetails(js(details(cb)), ID, B), true, cb);
    const wide = { ...details(cb), scope: "openid email offline_access" };
    assert.equal(G.checkDetails(js(wide), ID, B), true, cb);
  }
});

test("AC-6 checkDetails отклоняет чужие callback, клиента, scope, пользователя и запрос", () => {
  const { G, js } = guards();
  const noClient = details(CB[0]);
  delete noClient.client;
  const edits = [
    { redirect_uri: "https://evil.test/callback" },
    { redirect_uri: CB[0] + "/extra" },
    { redirect_uri: CB[0] + "?x=1" },
    { redirect_uri: "http://chatgpt.com/connector_platform_oauth_redirect" },
    { client: { id: "not-a-uuid" } },
    { scope: "openid profile" },
    { user: { id: A } },
    { authorization_id: A },
  ];
  for (const edit of edits) {
    const d = { ...details(CB[0]), ...edit };
    assert.equal(G.checkDetails(js(d), ID, B), false, JSON.stringify(edit));
  }
  assert.equal(G.checkDetails(js(noClient), ID, B), false, "нет client");
  assert.equal(G.checkDetails(js({ redirect_url: CB[0] }), ID, B), false, "только redirect_url");
  assert.equal(G.checkDetails(null, ID, B), false, "null");
  assert.equal(G.checkDetails(js(details(CB[0])), ID, ""), false, "пустой user");
});

test("AC-7 safeRedirect пропускает ответ на разрешённый callback", () => {
  const { G } = guards();
  for (const cb of CB) {
    const valid = cb + "?code=test&state=state";
    assert.equal(G.safeRedirect(valid, cb), valid);
  }
});

test("AC-8 safeRedirect отклоняет всё остальное", () => {
  const { G } = guards();
  for (const raw of [
    "https://evil.test/callback?code=x&state=y",
    CB[0] + "/extra?code=x&state=y",
    CB[0] + "?code=x",
    CB[0] + "?code=x&state=y&code=z",
    CB[0] + "?code=x&error=z&state=y",
    CB[0] + "?code=test&state=state#secret",
    CB[1] + "?code=x&state=y",
    "not a url",
  ]) {
    assert.equal(G.safeRedirect(raw, CB[0]), null, raw);
  }
});

test("AC-9 safeRedirect не принимает callback вне списка", () => {
  const { G } = guards();
  assert.equal(
    G.safeRedirect("https://evil.test/callback?code=x&state=y", "https://evil.test/callback"),
    null,
  );
});

test("AC-10 existingConsentRedirect возвращает разрешённый redirect_url", () => {
  const { G, js } = guards();
  for (const cb of CB) {
    const redirect_url = cb + "?code=test&state=state";
    assert.equal(G.existingConsentRedirect(js({ redirect_url })), redirect_url);
  }
});

test("AC-11 existingConsentRedirect отклоняет чужой ответ", () => {
  const { G, js } = guards();
  for (const d of [
    { redirect_url: "https://evil.test/callback?code=x&state=y" },
    { redirect_url: CB[0] + "?error=denied&state=y" },
    { redirect_url: CB[0] + "?code=test&state=state", client: { id: A } },
    { redirect_url: 5 },
    null,
  ]) {
    assert.equal(G.existingConsentRedirect(js(d)), null, JSON.stringify(d));
  }
});

test("AC-12 emailAllowed запрещает тестовый домен и не-строки", () => {
  const { G } = guards();
  for (const email of [EMAIL, " Owner@Example.test "]) {
    assert.equal(G.emailAllowed(email), true, email);
  }
  for (const email of [
    "pilot-qa-a@lalepro.example", "X@LALEPRO.EXAMPLE ", "", undefined, null, 5,
  ]) {
    assert.equal(G.emailAllowed(email), false, String(email));
  }
});

test("AC-13 sessionAllowed принимает подтверждённого владельца", () => {
  const { G, js } = guards();
  assert.equal(G.sessionAllowed(js(session()), EMAIL), true);
});

test("AC-14 sessionAllowed отклоняет каждую порченую сессию", () => {
  const { G, js } = guards();
  const bad = [
    ["пустой токен", (s) => { s.access_token = ""; }],
    ["токен длиной 16385", (s) => { s.access_token = "a".repeat(16385); }],
    ["user.id не UUID", (s) => { s.user.id = "x"; }],
    ["аноним", (s) => { s.user.is_anonymous = true; }],
    ["почта не подтверждена", (s) => { s.user.email_confirmed_at = null; }],
    ["чужая почта", (s) => { s.user.email = "other@example.test"; }],
  ];
  for (const [label, edit] of bad) {
    const s = session();
    edit(s);
    assert.equal(G.sessionAllowed(js(s), EMAIL), false, label);
  }
  const qa = session();
  qa.user.email = "owner@lalepro.example";
  assert.equal(G.sessionAllowed(js(qa), "owner@lalepro.example"), false, "тестовый домен");
});

test("AC-15 consent.html работает под CSP script-src/style-src 'self'", () => {
  const html = read("personal/oauth/consent.html").replace(/<!--[\s\S]*?-->/g, "");
  const scripts = [];
  for (const found of html.matchAll(/<[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
    const tag = found[0];
    const tagName = /^<([^\s/>]+)/.exec(tag)[1].toLowerCase();
    assert.notEqual(tagName, "style", "есть <style>");
    const attrs = new Map();
    const rest = tag.slice(tagName.length + 1, -1);
    for (const m of rest.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? "");
    }
    for (const [name, value] of attrs) {
      assert.notEqual(name, "style", "атрибут style в " + tag);
      assert.ok(!name.startsWith("on"), "обработчик в " + tag);
      if (name === "src" || name === "href") {
        const path = attrValue(value);
        assert.ok(path.startsWith("/") && !path.startsWith("//"), "не путь от корня: " + tag);
      }
    }
    if (tagName === "script") {
      assert.ok(attrs.has("src"), "script без src: " + tag);
      scripts.push(attrValue(attrs.get("src")));
      // Тело — от конца открывающего тега (с учётом кавычек) до </script, </script > тоже.
      const rest = html.slice(found.index + tag.length);
      const end = rest.search(/<\/script[\s/>]/i);
      assert.ok(end >= 0, "script не закрыт: " + tag);
      assert.equal(rest.slice(0, end).trim(), "", "script с телом");
    }
  }
  assert.deepEqual(scripts, ["/oauth-guards.js", "/oauth-consent.js"]);
});

test("AC-16 consent.js настроен на личный проект", () => {
  const app = read("personal/learning/app.js");
  const api = literal(app, "API");
  const key = literal(app, "KEY");
  assert.ok(api && key, "в app.js не найдены API и KEY");
  const consent = read("personal/oauth/consent.js");
  assert.equal(literal(consent, "API"), api, "API не личного проекта");
  assert.equal(literal(consent, "KEY"), key, "KEY не личного проекта");
  assert.ok(!consent.includes("mbciqpgsyxgamdxxlwtw"), "есть DEV-проект");
});

test("AC-17 личная сборка: 16 файлов", (t) => {
  const { out, stdout } = build(t, "--personal");
  assert.ok(stdout.startsWith("PASS personal learning build"), stdout);
  assert.deepEqual(readdirSync(out).sort(), [...OLD_FILES, ...Object.keys(OAUTH_FILES)].sort());
});

test("AC-18 OAuth-файлы скопированы побайтно и учтены в SHA256SUMS и release.json", (t) => {
  const { out } = build(t, "--personal");
  assertHasOauthFiles(out);
  const sums = new Map(
    readFileSync(join(out, "SHA256SUMS"), "utf8").trim().split(/\r?\n/)
      .map((line) => line.split("  ").reverse()),
  );
  const assets = JSON.parse(readFileSync(join(out, "release.json"), "utf8")).assets_sha256;
  for (const [name, source] of Object.entries(OAUTH_FILES)) {
    const built = readFileSync(join(out, name));
    assert.ok(built.equals(readFileSync(join(root, source))), name + " не равен " + source);
    assert.equal(sums.get(name), sha(built), "SHA256SUMS: " + name);
    assert.equal(assets[name], sha(built), "release.json: " + name);
  }
});

test("AC-19 service worker не предзагружает OAuth-файлы", (t) => {
  const { out } = build(t, "--personal");
  assertHasOauthFiles(out);
  const worker = readFileSync(join(out, "sw.js"), "utf8");
  const hashes = JSON.parse(/const HASHES=(\{[^\n]*?\}), PREFIX=/.exec(worker)[1]);
  assert.deepEqual(Object.keys(hashes).sort(), [...WORKER_FILES].sort());
});

test("AC-20 QA-сборка без OAuth-файлов", (t) => {
  const { out } = build(t);
  assert.deepEqual(readdirSync(out).sort(), [...OLD_FILES].sort());
  const sums = readFileSync(join(out, "SHA256SUMS"), "utf8");
  const release = readFileSync(join(out, "release.json"), "utf8");
  for (const name of Object.keys(OAUTH_FILES)) {
    assert.ok(!sums.includes(name), "SHA256SUMS: " + name);
    assert.ok(!release.includes(name), "release.json: " + name);
  }
});

test("AC-21 callbackAllowed: точные адреса и адрес коннектора ChatGPT", () => {
  const { G, js } = guards();
  for (const cb of [...CB, GPT, "https://chatgpt.com/connector/oauth/Zz9Yy8Xx7Ww6"]) {
    assert.equal(G.callbackAllowed(cb), true, cb);
  }
  for (const cb of [
    "https://chatgpt.com/connector/oauth/",
    "https://chatgpt.com/connector/oauth",
    GPT + "/",
    GPT + "/extra",
    GPT + "?x=1",
    GPT + "#x",
    "https://chatgpt.com/connector/oauth/a.b",
    "https://chatgpt.com/connector/oauth/..",
    "https://chatgpt.com/connector/oauth/a%2Fb",
    "https://chatgpt.com/connector/oauth/" + "a".repeat(129),
    "http://chatgpt.com/connector/oauth/Ab_9-xYz01",
    "https://CHATGPT.com/connector/oauth/Ab_9-xYz01",
    "https://chatgpt.com.evil.test/connector/oauth/Ab_9-xYz01",
    "https://evil.chatgpt.com/connector/oauth/Ab_9-xYz01",
    "https://chatgpt.com:8443/connector/oauth/Ab_9-xYz01",
    "https://user@chatgpt.com/connector/oauth/Ab_9-xYz01",
    "https://evil.test/connector/oauth/Ab_9-xYz01",
    " " + GPT,
    GPT + "\n",
    undefined,
    ["https://claude.ai/api/mcp/auth_callback"],
  ]) {
    assert.equal(G.callbackAllowed(js(cb)), false, JSON.stringify(cb));
  }
});

test("AC-22 адрес коннектора ChatGPT проходит весь путь согласия", () => {
  const { G, js } = guards();
  assert.equal(G.checkDetails(js(details(GPT)), ID, B), true);
  const valid = GPT + "?code=test&state=state";
  assert.equal(G.safeRedirect(valid, GPT), valid);
  assert.equal(G.existingConsentRedirect(js({ redirect_url: valid })), valid);
  for (const raw of [
    GPT + "/extra?code=x&state=y",
    GPT + "?code=x",
    GPT + "?code=test&state=state#secret",
    "https://chatgpt.com/connector/oauth/Other1?code=x&state=y",
  ]) {
    assert.equal(G.safeRedirect(raw, GPT), null, raw);
  }
  for (const d of [
    { redirect_url: "https://chatgpt.com/connector/oauth/a.b?code=x&state=y" },
    { redirect_url: "https://chatgpt.com.evil.test/connector/oauth/Ab_9-xYz01?code=x&state=y" },
    { redirect_url: GPT + "?error=denied&state=y" },
    { redirect_url: "https://user@chatgpt.com/connector/oauth/Ab_9-xYz01?code=x&state=y" },
  ]) {
    assert.equal(G.existingConsentRedirect(js(d)), null, JSON.stringify(d));
  }
});

test("AC-23 consent.js проверяет адрес возврата через callbackAllowed", () => {
  const source = read("personal/oauth/consent.js");
  assert.match(source, /!callbackAllowed\(redirectUri\)/);
  assert.doesNotMatch(source, /ALLOWED_CALLBACKS\.includes/);
});
