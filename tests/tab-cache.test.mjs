import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { TabCache } from "../lib/tab-cache.ts";

const day = "2026-12-13";
const entry = { title: "Private meeting", owner: "calendar" };
const storage = new Map();
const key = "ink-and-iron-tab-v1:google";
const noop = () => {};
beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: name => storage.get(name) ?? null,
    setItem: (name, value) => storage.set(name, value),
    removeItem: name => storage.delete(name),
  } });
});

async function seed() {
  const cache = new TabCache("alice", "session-secret");
  await cache.read("google", day, "dec", false, async () => entry, noop);
  for (let i = 0; i < 100 && !storage.has(key); i++) await delay(5);
  assert.ok(storage.has(key));
  return cache;
}

test("reload shows encrypted fallback and every reader receives the shared refresh", async () => {
  await seed();
  assert.doesNotMatch(storage.get(key), /Private meeting|session-secret/);
  const cache = new TabCache("alice", "session-secret");
  const a = [], b = [];
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  const first = cache.read("google", day, "dec", false, () => {
    started.resolve();
    return pending.promise;
  }, value => a.push(value));
  await started.promise;
  const second = cache.read("google", day, "dec", false, assert.fail, value => b.push(value));
  assert.deepEqual(b, [entry]);
  pending.resolve("changed");
  await Promise.all([first, second]);
  assert.deepEqual(a, [entry, "changed"]);
  assert.deepEqual(b, a);
  await cache.read("google", day, "dec", false, assert.fail, value => assert.equal(value, "changed"));
});

test("wrong account, session, day, range, provider or damaged bytes never restore", async () => {
  await seed();
  const raw = storage.get(key);
  for (const [user, token, date, range, source] of [
    ["bob"], ["alice","other-token"], ["alice",undefined,"2026-12-14"],
    ["alice",undefined,day,"jan"], ["alice",undefined,day,"dec","daily"], ["alice"],
  ]) {
    const name = source ?? "google";
    storage.set("ink-and-iron-tab-v1:" + name, user === "alice" && !date && !token ? "bad" + raw : raw);
    const seen = [];
    await new TabCache(user, token ?? "session-secret").read(name, date ?? day, range ?? "dec", false,
      async () => "new", value => seen.push(value));
    assert.deepEqual(seen, ["new"]);
  }
});

test("disconnect and logout prevent a late response from restoring cleared data", async () => {
  for (const closing of [false,true]) {
    const cache = await seed();
    const wait = Promise.withResolvers();
    const seen = [];
    const request = cache.read("google", day, "dec", true, () => wait.promise, value => seen.push(value));
    await delay(0);
    if (closing) cache.close();
    else cache.invalidate("google");
    wait.resolve("late");
    await request;
    await delay(5);
    assert.deepEqual(seen, [entry]);
    assert.equal(storage.size, 0);
  }
});

test("failed refresh retains data and the next day forces fresh results", async () => {
  const cache = await seed();
  const seen = [];
  await assert.rejects(cache.read("google", day, "dec", true, async () => { throw Error("offline"); }, value => seen.push(value)));
  await cache.read("google", day, "dec", false, assert.fail, value => seen.push(value));
  await cache.read("google", "2026-12-14", "dec", false, async () => "tomorrow", value => seen.push(value));
  assert.deepEqual(seen, [entry,entry,"tomorrow"]);
});

test("a provider identity change discards other ranges", async () => {
  const cache = await seed();
  const read = (range, value, show) => cache.read("google", day, range, true, async () => value, show, data => data.owner);
  await read("dec", entry, noop);
  await read("jan", {owner:"replacement"}, noop);
  const seen = [];
  await read("dec", {owner:"replacement"}, value => seen.push(value));
  assert.deepEqual(seen, [{owner:"replacement"}]);
});

test("denied storage still permits in-memory hits", async () => {
  Object.defineProperty(globalThis, "sessionStorage", {configurable:true, get() { throw Error("disabled"); }});
  const cache = new TabCache("alice", "session-secret");
  await cache.read("daily", day, "routines", false, async () => entry, noop);
  await cache.read("daily", day, "routines", false, assert.fail, value => assert.equal(value, entry));
});
