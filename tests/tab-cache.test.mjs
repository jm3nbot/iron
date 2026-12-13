import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import "fake-indexeddb/auto";
import { TabCache, clearTabSnapshots } from "../lib/tab-cache.ts";

const day = "2026-12-13";
const entry = { title: "Private meeting", owner: "calendar" };
const key = "google:dec";
const noop = () => {};
beforeEach(clearTabSnapshots);

async function store(run) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("ink-and-iron-private-cache");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const tx = db.transaction("snapshots", "readwrite");
  const request = run(tx.objectStore("snapshots"));
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  return request.result;
}

async function seed() {
  const cache = new TabCache("alice", "session-secret");
  await cache.read("google", day, "dec", false, async () => entry, noop);
  assert.ok(await store(s => s.get(key)));
  return cache;
}

test("reload shows encrypted fallback and every reader receives the shared refresh", async () => {
  await seed();
  const record = await store(s => s.get(key));
  assert.doesNotMatch(Buffer.from(record.encrypted).toString(), /Private meeting|session-secret/);
  assert.equal((await store(s => s.get("vault"))).key.extractable, false);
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

test("other accounts, logins, ranges, providers and damaged bytes never restore", async () => {
  await seed();
  const raw = await store(s => s.get(key));
  for (const [user, token, range, source, corrupt] of [
    ["bob"], ["alice", "other-token"], ["alice", undefined, "jan"],
    ["alice", undefined, "dec", "daily"], ["alice", undefined, "dec", "google", true],
  ]) {
    const name = source ?? "google";
    const record = structuredClone(raw);
    if (corrupt) new Uint8Array(record.encrypted)[0] ^= 1;
    await store(s => s.put(record, name + ":" + (range ?? "dec")));
    const seen = [];
    await new TabCache(user, token ?? "session-secret").read(name, day, range ?? "dec", false,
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
    await Promise.resolve();
    if (closing) cache.close();
    else cache.invalidate("google");
    wait.resolve("late");
    await request;

    assert.deepEqual(seen, [entry]);
    assert.equal(await store(s => s.get(key)), undefined);
    if (closing) assert.equal(await store(s => s.count()), 0);
  }
});

test("failed refresh retains data and the next day forces fresh results", async () => {
  const cache = await seed();
  const seen = [];
  await assert.rejects(cache.read("google", day, "dec", true, async () => { throw Error("offline"); }, value => seen.push(value)));
  await cache.read("google", day, "dec", false, assert.fail, value => seen.push(value));
  await cache.read("google", "2026-12-14", "dec", false, async () => "tomorrow", value => seen.push(value));
  assert.deepEqual(seen, [entry,entry,entry,"tomorrow"]);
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

test("new tabs can restore across token rotation for the same login only", async () => {
  const token = (login, exp) => "header." + Buffer.from(JSON.stringify({
    sub: "alice", session_id: login, exp,
  })).toString("base64url") + ".signature";
  const first = new TabCache("alice", token("one", 1));
  await first.read("google", day, "dec", false, async () => entry, noop);
  const seen = [];
  await new TabCache("alice", token("one", 2)).read("google", day, "dec", false,
    async () => "updated", value => seen.push(value));
  await new TabCache("alice", token("two", 3)).read("google", day, "dec", false,
    async () => "new login", value => seen.push(value));
  assert.deepEqual(seen, [entry, "updated", "new login"]);
});

test("browsing other months keeps the dashboard month in a bounded cache", async () => {
  const cache = new TabCache("alice", "secret");
  for (const month of ["2026-12", "2027-01", "2027-02", "2027-03"]) {
    await cache.read("google", day, month, false, async () => month, noop);
  }
  const keys = await store(s => s.getAllKeys());
  assert.ok(keys.includes("google:2026-12"));
  assert.equal(keys.length, 4); // Three months and the vault.
});

test("a calendar snapshot expires after 24 hours, even when reopening the same month", async t => {
  t.mock.timers.enable({apis:["Date"], now: Date.now()});
  await seed();
  t.mock.timers.tick(86400001);
  const seen = [];
  await new TabCache("alice", "session-secret").read("google", "2026-12-14", "dec", false,
    async () => "fresh", value => seen.push(value));
  assert.deepEqual(seen, ["fresh"]);
});

test("an old tab cannot refill storage after another tab signs out", async () => {
  const first = await seed();
  await clearTabSnapshots();
  await first.read("google", day, "dec", true, async () => entry, noop);
  assert.equal(await store(s => s.count()), 0);
});

test("blocked IndexedDB falls back to memory without blocking the first network read", async t => {
  t.mock.method(IDBDatabase.prototype, "transaction", () => { throw Error("denied"); });
  const cache = new TabCache("alice", "session-secret");
  await cache.read("daily", day, "routines", false, async () => entry, noop);
  await cache.read("daily", day, "routines", false, assert.fail, value => assert.deepEqual(value, entry));
});
