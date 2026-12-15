"use strict";

const ALLOWED_CALLBACKS = Object.freeze([
  "https://chatgpt.com/connector_platform_oauth_redirect",
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);
// ChatGPT gives each connector its own callback unless the authorization server
// supports RFC 9207 issuer identification, which Supabase does not advertise.
const CHATGPT_CONNECTOR_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,128}$/;
const AUTH_ID = /^[A-Za-z0-9_-]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function authId(search) {
  const ids = new URLSearchParams(search).getAll("authorization_id");
  return ids.length === 1 && AUTH_ID.test(ids[0]) ? ids[0] : null;
}

function callbackAllowed(uri) {
  return typeof uri === "string" &&
    (ALLOWED_CALLBACKS.includes(uri) || CHATGPT_CONNECTOR_CALLBACK.test(uri));
}

function allowedScope(scope) {
  if (typeof scope !== "string") return false;
  const scopes = scope.trim().split(/\s+/);
  return scopes.includes("openid") && new Set(scopes).size === scopes.length &&
    scopes.every(value => ["openid", "email", "offline_access"].includes(value));
}

function isUuid(value) {
  return typeof value === "string" && UUID.test(value);
}

function checkDetails(details, id, user) {
  return typeof id === "string" && AUTH_ID.test(id) && details?.authorization_id === id &&
    isUuid(details.client?.id) && callbackAllowed(details.redirect_uri) &&
    allowedScope(details.scope) && isUuid(user) && details.user?.id === user;
}

function safeRedirect(raw, callback) {
  if (!callbackAllowed(callback) || typeof raw !== "string" || raw.includes("#")) return null;
  try {
    const url = new URL(raw);
    const expected = new URL(callback);
    if (url.protocol !== expected.protocol || url.origin !== expected.origin ||
        url.pathname !== expected.pathname || url.username || url.password) return null;

    const state = url.searchParams.getAll("state");
    const code = url.searchParams.getAll("code");
    const error = url.searchParams.getAll("error");
    if (state.length !== 1 || !state[0]) return null;
    if (code.length === 1 && code[0] && error.length === 0) return url.href;
    if (error.length === 1 && error[0] && code.length === 0) return url.href;
    return null;
  } catch {
    return null;
  }
}

function existingConsentRedirect(details) {
  if (!details || Object.keys(details).length !== 1 || !Object.hasOwn(details, "redirect_url")) return null;
  if (typeof details.redirect_url !== "string") return null;
  let callback;
  try {
    const url = new URL(details.redirect_url);
    callback = url.origin + url.pathname;
  } catch {
    return null;
  }
  const target = safeRedirect(details.redirect_url, callback);
  return target && new URL(target).searchParams.has("code") ? target : null;
}

function emailAllowed(email) {
  if (typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 && !normalized.endsWith("@lalepro.example");
}

function sessionAllowed(session, email) {
  const token = session?.access_token;
  const user = session?.user;
  return typeof token === "string" && token.length > 0 && token.length <= 16384 &&
    isUuid(user?.id) && user.is_anonymous === false &&
    typeof user.email_confirmed_at === "string" && user.email_confirmed_at.trim().length > 0 &&
    emailAllowed(email) && emailAllowed(user.email) && user.email.toLowerCase() === email.trim().toLowerCase();
}
