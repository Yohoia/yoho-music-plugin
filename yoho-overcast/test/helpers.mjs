import { createHash } from "node:crypto";

// A fake `host` as MyGo Music gives a plugin, over a plain object.
export function makeHost({ storage = {}, language = "en", settings = {} } = {}) {
  return {
    platform: "darwin",
    arch: "arm64",
    storage: {
      get: (key) => (key in storage ? structuredClone(storage[key]) : undefined),
      set: (key, value) => {
        storage[key] = structuredClone(value);
      },
      remove: (key) => {
        delete storage[key];
      },
    },
    setting: (key) => settings[key] ?? "",
    t: (s) => s,
    language: () => language,
    crypto: { md5: (text) => createHash("md5").update(String(text)).digest("hex") },
    openURL() {},
    webSignIn: async () => {
      throw new Error("webSignIn not stubbed");
    },
    _storage: storage,
  };
}

// Installs globalThis.fetch answering from routes: { [urlPrefix]: response | (url, init) => response }
// where response is { status = 200, headers = {}, body = "" }. Returns the calls made.
export function installFakeFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const key = Object.keys(routes).find((p) => String(url).startsWith(p));
    if (!key) return response({ status: 404, body: "not found" });
    let r = routes[key];
    if (typeof r === "function") r = await r(String(url), init);
    if (r instanceof Promise) r = await r;
    return response(r);
  };
  return calls;
}

function response({ status = 200, headers = {}, body = "" }) {
  const h = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k) => h.get(k.toLowerCase()) ?? null },
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

let n = 0;
// Fresh module instance with host and fetch installed.
export async function loadPlugin({ storage = {}, language = "en", routes = {}, settings = {} } = {}) {
  const host = makeHost({ storage, language, settings });
  globalThis.host = host;
  const calls = installFakeFetch(routes);
  const mod = await import(new URL(`../index.js?t=${++n}`, import.meta.url));
  return { mod, host, calls, storage };
}
