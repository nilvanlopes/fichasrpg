import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { renewSession, sessionLoginUrl } from "./sessionRenewal.js";

const appUrl = "https://fichasrpg.example/sistemas/vampiro/123?view=full#notes";
let originalWindow;
let originalDocument;
let originalFetch;
let frames;
let fetchCalls;

beforeEach(() => {
  originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  frames = [];
  fetchCalls = 0;
  globalThis.window = {
    location: { origin: new URL(appUrl).origin, href: appUrl },
    setTimeout,
    clearTimeout,
  };
  globalThis.document = {
    createElement: () => ({
      style: {},
      attributes: {},
      contentWindow: { location: { href: "" } },
      setAttribute(name, value) { this.attributes[name] = value; },
      remove() { this.removed = true; },
    }),
    body: { appendChild: frame => frames.push(frame) },
  };
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return { ok: true, type: "basic", json: async () => ({ user: { uid: "account-1" } }) };
  };
});

afterEach(() => {
  for (const [key, descriptor] of [["window", originalWindow], ["document", originalDocument], ["fetch", originalFetch]]) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

test("renewal is deduplicated and returns the verified session user", async () => {
  const first = renewSession();
  const second = renewSession();
  assert.equal(first, second);
  assert.equal(frames.length, 1);
  const frame = frames[0];
  assert.equal(frame.attributes.sandbox, "allow-same-origin");
  assert.equal(new URL(frame.src).searchParams.get("rd"), `${new URL(appUrl).origin}/api/session`);

  frame.contentWindow.location.href = `${new URL(appUrl).origin}/api/session`;
  await frame.onload();
  assert.deepEqual(await first, { uid: "account-1" });
  assert.deepEqual(await second, { uid: "account-1" });
  assert.equal(fetchCalls, 1);
  assert.equal(frame.removed, true);
});

test("interactive cross-origin destination fails without fetching the session", async () => {
  const renewal = renewSession();
  const frame = frames[0];
  frame.contentWindow.location.href = "https://login.example/if/flow/default/";
  await frame.onload();
  assert.equal(await renewal, null);
  assert.equal(fetchCalls, 0);
  assert.equal(frame.removed, true);
});

test("failed session validation returns null", async () => {
  globalThis.fetch = async () => ({ ok: false, type: "basic" });
  const renewal = renewSession();
  const frame = frames[0];
  frame.contentWindow.location.href = `${new URL(appUrl).origin}/api/session`;
  await frame.onload();
  assert.equal(await renewal, null);
});

test("user-initiated login returns to the same sheet", () => {
  const url = new URL(sessionLoginUrl());
  assert.equal(url.pathname, "/outpost.goauthentik.io/start");
  assert.equal(url.searchParams.get("rd"), appUrl);
});
