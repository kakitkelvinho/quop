import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const PAGE = "https://site.test/quop/builder/tabletop/";
const asset = (name: string) => `https://site.test/quop/_next/static/${name}`;
const pageNaming = (...names: string[]) => names.map((name) => `<script src="/quop/_next/static/${name}"></script>`).join("");

/** The worker over a make-believe site and cache; `site` maps an address to its body, and one not in it is a 404. */
function startWorker(site: Map<string, string>) {
  const saved = new Map<string, Response>();
  const handlers = new Map<string, (event: unknown) => void>();
  const addressOf = (request: string | { url: string }) => typeof request === "string" ? request : request.url;
  const fetch = async (request: string | { url: string }) => {
    const body = site.get(addressOf(request).split("#")[0]);
    return body === undefined ? new Response("", { status: 404 }) : new Response(body);
  };
  const match = async (request: string | { url: string }) => saved.get(addressOf(request))?.clone();
  const cache = {
    match,
    keys: async () => [...saved.keys()].map((url) => ({ url })),
    put: async (request: string, response: Response) => { saved.set(request, response); },
    delete: async (url: string) => saved.delete(url),
    addAll: async (urls: string[]) => {
      const responses = await Promise.all(urls.map(fetch));
      if (responses.some((response) => !response.ok)) throw new TypeError("a file is missing");
      urls.forEach((url, index) => saved.set(url, responses[index]));
    },
  };
  const self = {
    registration: { scope: PAGE }, location: new URL(PAGE), skipWaiting() {}, clients: { claim: async () => {} },
    addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, handler),
  };
  vm.runInNewContext(readFileSync(new URL("../../../public/tabletop-worker.js", import.meta.url), "utf8"),
    { self, caches: { open: async () => cache, match }, fetch, URL, Response, Error });
  /** Runs an event to the end of everything it waits for; `answer` is the body it responded with, if it did. */
  const send = async (type: string, request?: { url: string; mode: string }) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers.get(type)!({
      request: { method: "GET", ...request },
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
      respondWith: (promise: Promise<Response>) => { answer = promise; },
    });
    const body = answer && await (await answer).text();
    await Promise.all(waits);
    return body;
  };
  return { saved, send, visit: (hash = "") => send("fetch", { url: PAGE + hash, mode: "navigate" }) };
}

test("a release is saved behind the old version, which is shown once more", async () => {
  const site = new Map([[PAGE, pageNaming("one.js", "shared.js")], [asset("one.js"), "1"], [asset("shared.js"), "s"]]);
  const { saved, send, visit } = startWorker(site);
  await send("install");
  site.set(PAGE, pageNaming("two.js", "shared.js")).set(asset("two.js"), "2").delete(asset("one.js"));
  assert.equal(await visit(), pageNaming("one.js", "shared.js"));
  assert.ok(saved.has(asset("one.js")), "the version still starting keeps its scripts");
  assert.equal(await visit(), pageNaming("two.js", "shared.js"));
  site.set(PAGE, pageNaming("three.js")).set(asset("three.js"), "3");
  await visit();
  assert.deepEqual([...saved.keys()].sort(), [PAGE, asset("shared.js"), asset("three.js"), asset("two.js")].sort());
});

test("a release that cannot be saved whole leaves the old version working", async () => {
  const site = new Map([[PAGE, pageNaming("one.js")], [asset("one.js"), "1"]]);
  const { send, visit } = startWorker(site);
  await send("install");
  site.set(PAGE, pageNaming("missing.js"));
  assert.equal(await visit(), pageNaming("one.js"));
  assert.equal(await visit(), pageNaming("one.js"));
  assert.equal(await send("fetch", { url: asset("one.js"), mode: "no-cors" }), "1");
});

test("a shared setup opens in the newest version", async () => {
  const site = new Map([[PAGE, pageNaming("one.js")], [asset("one.js"), "1"], [asset("two.js"), "2"]]);
  const { send, visit } = startWorker(site);
  await send("install");
  site.set(PAGE, pageNaming("two.js"));
  assert.equal(await visit("#s=abc"), pageNaming("two.js"));
});

test("other addresses are left to the browser", async () => {
  const { send } = startWorker(new Map([[PAGE, ""]]));
  await send("install");
  for (const url of ["https://site.test/quop/", "https://elsewhere.test/_next/static/a.js"]) {
    assert.equal(await send("fetch", { url, mode: "navigate" }), undefined);
  }
});
