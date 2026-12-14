"use strict";

(() => {
  const API = "https://dlnvoxuvsrhbpygixhsa.supabase.co";
  const KEY = "sb_publishable_OVfXi2fHNCTmqv_aUJZQ8w_t5Zy6yIs";
  const $ = id => document.getElementById(id);
  const status = $("status");
  const login = $("login");
  const loginButton = $("login-button");
  const consent = $("consent");
  const approve = $("approve");
  const deny = $("deny");
  const id = authId(location.search);

  if (!id) {
    status.textContent = "Нет действительного запроса авторизации. Начните подключение из ChatGPT или Claude.";
    return;
  }

  const authorizationPath = "/oauth/authorizations/" + encodeURIComponent(id);
  let token = null;
  let callback = null;
  let existingTarget = null;
  let busy = false;
  let pageClosed = false;

  function reset() {
    token = null;
    callback = null;
    existingTarget = null;
    login.reset();
    consent.hidden = true;
  }

  function setBusy(value) {
    busy = value;
    loginButton.disabled = approve.disabled = deny.disabled = value;
  }

  async function request(path, method = "GET", body) {
    const headers = { apikey: KEY, Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(API + "/auth/v1" + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("AUTH_HTTP_" + response.status);
    const data = await response.json();
    if (pageClosed) throw Error("REQUEST_FAILED");
    return data;
  }

  function rejection(code) {
    const allowed = /^(AUTH_HTTP_[1-5][0-9]{2}|ACCOUNT_DENIED|CALLBACK_DENIED|CLIENT_OR_REQUEST_DENIED|REDIRECT_DENIED)$/;
    return `Запрос отклонён (${allowed.test(code) ? code : "REQUEST_FAILED"}).`;
  }

  function showConsent(details) {
    const existing = existingTarget !== null;
    $("consent-title").textContent = existing ? "Ранее выданное согласие" : "Запрос на подключение";
    $("client-details").hidden = existing;
    if (existing) {
      const { origin, pathname } = new URL(existingTarget);
      $("redirect").textContent = origin + pathname;
    } else {
      $("client").textContent = details.client.name || "Клиент OAuth";
      $("scope").textContent = details.scope;
      $("redirect").textContent = callback;
    }
    approve.textContent = existing ? "Продолжить" : "Разрешить";
    deny.textContent = existing ? "Отменить" : "Отклонить";
    login.hidden = true;
    consent.hidden = false;
    status.textContent = "Проверьте запрос и выберите действие.";
  }

  login.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || pageClosed || login.hidden) return;

    setBusy(true);
    try {
      const email = login.elements.email.value.trim().toLowerCase();
      const password = login.elements.password.value;
      login.elements.password.value = "";
      if (!emailAllowed(email)) throw Error("ACCOUNT_DENIED");
      const session = await request("/token?grant_type=password", "POST", { email, password });
      if (!sessionAllowed(session, email)) throw Error("ACCOUNT_DENIED");

      token = session.access_token;
      const details = await request(authorizationPath);
      const redirectUri = details?.redirect_uri;
      if (typeof redirectUri === "string" && !ALLOWED_CALLBACKS.includes(redirectUri)) {
        reset();
        login.hidden = true;
        status.textContent = rejection("CALLBACK_DENIED") + " Адрес возврата не разрешён: " + redirectUri;
        return;
      }
      if (checkDetails(details, id, session.user.id)) {
        callback = redirectUri;
      } else {
        existingTarget = existingConsentRedirect(details);
        if (!existingTarget) throw Error("CLIENT_OR_REQUEST_DENIED");
      }
      showConsent(details);
    } catch (error) {
      reset();
      if (!pageClosed) status.textContent = rejection(error?.message);
    } finally {
      setBusy(false);
    }
  });

  async function decide(action) {
    if (busy || pageClosed || !token || consent.hidden) return;
    setBusy(true);
    try {
      if (existingTarget) {
        const target = existingTarget;
        reset();
        if (action === "approve") location.replace(target);
        else status.textContent = "Повторная авторизация отменена.";
        return;
      }

      const data = await request(authorizationPath + "/consent", "POST", { action });
      const target = safeRedirect(data?.redirect_url, callback);
      if (!target) throw Error("REDIRECT_DENIED");
      reset();
      location.replace(target);
    } catch (error) {
      reset();
      if (!pageClosed) status.textContent = rejection(error?.message);
    } finally {
      setBusy(false);
    }
  }

  approve.addEventListener("click", () => decide("approve"));
  deny.addEventListener("click", () => decide("deny"));
  window.addEventListener("pagehide", () => {
    pageClosed = true;
    reset();
    login.hidden = true;
    status.textContent = "Начните новый запрос авторизации из ChatGPT или Claude.";
  });
  login.hidden = false;
  status.textContent = "Войдите в личный аккаунт LaLePro.";
})();
