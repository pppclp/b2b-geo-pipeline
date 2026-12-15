// Client for the GEO backend (local Excel API now, Apps Script later).
// Exposes db.entities.<Entity>.list/get/filter/create/update/delete/bulkCreate/deleteMany,
// the same shape the pages used with the Base44 SDK.

const API_BASE = import.meta.env.VITE_GEO_API_URL || "/api";
const BACKEND_URL_MISSING = import.meta.env.PROD && !import.meta.env.VITE_GEO_API_URL;
const SESSION_KEY = "geo_session_token";
const SESSION_EXPIRED_EVENT = "geo-session-expired";
export const onSessionExpired = (listener) => {
  window.addEventListener(SESSION_EXPIRED_EVENT, listener);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
};

const LEGACY_USER_KEY = "geo_user_id";
const DEMO_KEY = "geo_demo_as";

const storage = {
  get(k) {
    try { return localStorage.getItem(k) || ""; } catch { return ""; }
  },
  set(k, v) {
    try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* storage unavailable */ }
  },
};

// Prefer sessionStorage so a UAT login is not retained across browser sessions.
// Do not use localStorage user IDs as authentication.
const tokenStorage = {
  get() {
    try { return sessionStorage.getItem(SESSION_KEY) || ""; } catch { return ""; }
  },
  set(token) {
    try { token ? sessionStorage.setItem(SESSION_KEY, token) : sessionStorage.removeItem(SESSION_KEY); } catch { /* unavailable */ }
  },
};
export const session = {
  token: () => tokenStorage.get(),
  setToken: (token) => { tokenStorage.set(token); storage.set(LEGACY_USER_KEY, ""); },
  clear: () => { tokenStorage.set(""); storage.set(LEGACY_USER_KEY, ""); storage.set(DEMO_KEY, ""); },
};

// VITE_GEO_API_URL ending in /exec = Apps Script web app; otherwise a REST base (default /api).
const IS_APPS_SCRIPT = /\/exec$/.test(API_BASE);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Apps Script answers { status, body }. Google sometimes redirects a call before
// running it and the request arrives as a bare GET (health-check reply, or an
// HTML error page): nothing ran, so it is safe to retry.
async function appsScript(method, payload) {
  for (let attempt = 1; ; attempt++) {
    const res =
      method === "GET"
        ? await fetch(`${API_BASE}?req=${encodeURIComponent(JSON.stringify(payload))}`)
        : await fetch(API_BASE, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => null);
    const health = data?.health || data?.body?.service === "B2B GEO Pipeline API";
    if (data && typeof data.status === "number" && "body" in data && !health) return data;
    if (attempt >= 4 || (data === null && method !== "GET")) {
      throw Object.assign(new Error("The backend did not answer properly — please try again"), { status: 503 });
    }
    await sleep(400 * attempt);
  }
}

async function request(method, path, { query, body } = {}) {
  // Vite bakes the API URL at build time. A Cloudflare Pages build with no
  // VITE_GEO_API_URL must never fall back to a fake /api and report a valid
  // password as invalid. Local dev retains the /api proxy.
  if (BACKEND_URL_MISSING) {
    throw Object.assign(new Error("This site was deployed without a backend API URL. Ask your system administrator to set VITE_GEO_API_URL and redeploy Cloudflare Pages."), {
      status: 503, code: "BACKEND_NOT_CONFIGURED",
    });
  }
  const q = Object.fromEntries(
    Object.entries(query || {})
      .filter(([, v]) => v != null)
      .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])
  );
  let status, data;
  if (IS_APPS_SCRIPT) {
    // Always POST to Apps Script, including reads: session tokens must not
    // appear in GET query strings, proxy logs, or browser URL history.
    ({ status, body: data } = await appsScript("POST", {
      method,
      path: path.replace(/^\//, ""),
      query: q,
      body,
      sessionToken: session.token(),
      demoAs: storage.get(DEMO_KEY),
    }));
  } else {
    const url = new URL(`${API_BASE}${path}`, window.location.origin);
    Object.entries(q).forEach(([k, v]) => url.searchParams.set(k, v));
    const headers = { "Content-Type": "application/json" };
    if (session.token()) headers.Authorization = `Bearer ${session.token()}`;
    if (storage.get(DEMO_KEY)) headers["X-Demo-As"] = storage.get(DEMO_KEY);
    const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    status = res.status;
    data = await res.json().catch(() => ({}));
  }
  if (status >= 400) {
    // Keep the current route and any unsaved form mounted during re-auth.
    // Login itself must not trigger the expired-session dialog.
    if (status === 401 && path !== "/session/login" && path !== "/session/me" &&
        !path.startsWith("/auth/activation/") && !path.startsWith("/auth/temporary-password/")) {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    const err = new Error(data?.message || `${method} ${path} failed (${status})`);
    err.status = status;
    err.code = typeof data?.code === "string" ? data.code : "API_ERROR";
    err.errorId = typeof data?.error_id === "string" ? data.error_id : "";
    throw err;
  }
  return data;
}

function entity(name) {
  const base = `/entities/${name}`;
  return {
    list: (sort, limit) => request("GET", base, { query: { sort, limit } }),
    filter: (q, sort, limit) => request("GET", base, { query: { q, sort, limit } }),
    get: (id) => request("GET", `${base}/${encodeURIComponent(id)}`),
    create: (data) => request("POST", base, { body: data }),
    bulkCreate: (items) => request("POST", `${base}/bulk`, { body: items }),
    update: (id, data) => request("PUT", `${base}/${encodeURIComponent(id)}`, { body: data }),
    delete: (id) => request("DELETE", `${base}/${encodeURIComponent(id)}`),
    deleteMany: (q) => request("DELETE", base, { query: { q } }),
  };
}

export const db = {
  entities: new Proxy({}, { get: (_, name) => entity(String(name)) }),
  session: {
    users: () => request("GET", "/session/users"),
    login: (username, password) => request("POST", "/session/login", { body: { username, password } }),
    me: () => request("GET", "/session/me"),
  },
  temporaryPassword: {
    complete: (password_setup_ticket, new_password, confirm_password) =>
      request("POST", "/auth/temporary-password/complete", {
        body: { password_setup_ticket, new_password, confirm_password },
      }),
  },
  activation: {
    verify: (email, code) => request("POST", "/auth/activation/verify", { body: { email, code } }),
    complete: (activation_ticket, new_password, confirm_password) =>
      request("POST", "/auth/activation/complete", {
        body: { activation_ticket, new_password, confirm_password },
      }),
  },
  access: () => request("GET", "/access"),
  targets: {list:(query={})=>request("GET","/targets",{query}),save:body=>request("POST","/targets",{body})},
  leads: {
    list: (query={})=>request("GET","/leads",{query}),
    create: (body)=>request("POST","/leads",{body}),
    update: (id,body)=>request("PUT","/leads/"+encodeURIComponent(id),{body}),
  },
  activity: {
    list: (filters = {}) => request("GET", "/activity-log", { query: filters }),
  },
  leadTrash: {
    list:()=>request("GET","/lead-trash"),
    delete:(id,reason,expected_updated_at)=>request("POST","/lead-trash/"+encodeURIComponent(id)+"/delete",{body:{reason,expected_updated_at}}),
    restore:(id,reason,expected_updated_at)=>request("POST","/lead-trash/"+encodeURIComponent(id)+"/restore",{body:{reason,expected_updated_at}}),
  },
  pipelineTrash: {
    list: () => request("GET", "/pipeline-trash"),
    delete: (id, reason, expected_updated_at) =>
      request("POST", `/pipeline-trash/${encodeURIComponent(id)}/delete`, {
        body: { reason, expected_updated_at },
      }),
    restore: (id, reason, expected_updated_at) =>
      request("POST", `/pipeline-trash/${encodeURIComponent(id)}/restore`, {
        body: { reason, expected_updated_at },
      }),
  },
  exports: {
    pipelines: () => request("GET", "/exports/pipelines"),
  },
  imports: {
    customerTypes: () => request("GET", "/imports/customer-types"),
    resolveOwners: (codes) => request("POST", "/imports/resolve-owners", { body: { codes } }),
    opportunities: (batch_id, items) =>
      request("POST", "/imports/opportunities", { body: { batch_id, items } }),
  },
  snapshots: {
    capture: (snapshot_period) => request("POST", "/snapshots/capture", { body: { snapshot_period } }),
  },
  tasks: {
    list: (opportunityId = "") => request("GET", opportunityId ? `/tasks/${encodeURIComponent(opportunityId)}` : "/tasks"),
    update: (opportunityId, taskId, status, expected_updated_at) =>
      request("POST", `/tasks/${encodeURIComponent(opportunityId)}/${encodeURIComponent(taskId)}`, {
        body: { status, expected_updated_at },
      }),
  },
  notifications: {
    list: () => request("GET", "/notifications"),
    markRead: (id) => request("POST", `/notifications/${encodeURIComponent(id)}/read`),
  },
  // Several reads in one round trip: [{ path, query }] -> [{ status, body }]
  batch: (requests) => request("POST", "/batch", { body: { requests } }),
  // Raw row editor over the source sheets bound in access_control.
  sheets: {
    list: () => request("GET", "/sheets"),
    read: (file, sheet) => request("GET", sheetPath(file, sheet)),
    create: (file, sheet, row) => request("POST", sheetPath(file, sheet), { body: row }),
    update: (file, sheet, id, changes) => request("PUT", sheetPath(file, sheet, id), { body: changes }),
    remove: (file, sheet, id) => request("DELETE", sheetPath(file, sheet, id)),
  },
};

function sheetPath(file, sheet, id) {
  return ["/sheets", file, sheet, id].filter((p) => p !== undefined).map((p, i) => (i ? encodeURIComponent(p) : p)).join("/");
}
