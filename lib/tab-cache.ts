type Scope = "google" | "quercus" | "daily";
type Snapshot<T> = { value: T; day: string; saved: number; range: string };
type Pending = { done: Promise<void>; listeners: Set<(data: unknown) => void> };
type Vault = { id: string; key: CryptoKey };
type RecordData = { iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer; saved: number };
const scopes: Scope[] = ["google", "quercus", "daily"];
const encode = (text: string) => new TextEncoder().encode(text);
const lifetime = 24 * 60 * 60_000;
const storeName = "snapshots";
const dbName = "ink-and-iron-private-cache";

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Cache unavailable"));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        db.onclose = () => { database = undefined; };
        resolve(db);
      };
    });
  }
  return database;
}

// All writes check the vault generation in the same transaction. A response
// from an old tab cannot repopulate a vault that was cleared on sign-out.
async function transaction(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    run(tx.objectStore(storeName));
  });
}

function sessionBinding(user: string, token: string) {
  // This is key derivation context only. Authentication stays with Supabase.
  // The login ID survives normal JWT rotation, unlike the bearer token.
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    if (claims.sub === user && typeof claims.session_id === "string" && claims.session_id) {
      return claims.session_id as string;
    }
  } catch { /* Older tokens may lack a login ID. */ }
  return token;
}

async function unlock(user: string, token: string) {
  const seed = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)),
    "HKDF", false, ["deriveKey"]);
  let vault: Vault = { id: crypto.randomUUID(), key: seed };
  await transaction("readwrite", store => {
    const expired = store.openCursor();
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (!cursor) return;
      if (cursor.key !== "vault" && cursor.value.saved <= Date.now() - lifetime) cursor.delete();
      cursor.continue();
    };
    const request = store.get("vault");
    request.onsuccess = () => {
      if (request.result) vault = request.result;
      else store.put(vault, "vault");
    };
  });
  const key = await crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: encode(user), info: encode(sessionBinding(user, token)),
  }, vault.key, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id: vault.id, key };
}

function records(scope: Scope) {
  return IDBKeyRange.bound(scope + ":", scope + ":\uffff");
}

export async function clearTabSnapshots() {
  for (const scope of scopes) {
    try { sessionStorage.removeItem("ink-and-iron-tab-v1:" + scope); } catch { /* Legacy tab cache. */ }
  }
  await transaction("readwrite", store => store.clear()).catch(() => undefined);
}

export class TabCache {
  private readonly owner: string;
  private key: Promise<Vault | null>;
  private memory = new Map<string, Snapshot<unknown>>();
  private pending = new Map<string, Pending>();
  private latest = new Map<Scope, Snapshot<unknown>>();
  private day = "";
  private closed = false;
  private identity = new Map<Scope, string>();

  constructor(user: string, token: string) {
    this.owner = user;
    this.key = unlock(user, token).catch(() => null);
  }

  rotate(user: string, token: string) {
    if (this.closed) return;
    if (user !== this.owner) { this.close(); return; }
    this.key = unlock(user, token).catch(() => null);
    for (const [scope, snapshot] of this.latest) void this.persist(scope, snapshot);
  }

  invalidate(scope: Scope) {
    if (this.closed) return;
    this.latest.delete(scope);
    this.identity.delete(scope);
    void transaction("readwrite", store => store.delete(records(scope))).catch(() => undefined);
    for (const map of [this.memory, this.pending]) {
      for (const id of map.keys()) if (id.startsWith(scope + ":")) map.delete(id);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.memory.clear();
    this.pending.clear();
    this.latest.clear();
    this.key = Promise.resolve(null);
    void clearTabSnapshots();
  }

  private async persist(scope: Scope, snapshot: Snapshot<unknown>) {
    try {
      const vault = await this.key;
      if (!vault) return;
      const id = scope + ":" + snapshot.range;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({
        name: "AES-GCM", iv, additionalData: encode(id),
      }, vault.key, encode(JSON.stringify(snapshot)));
      if (this.closed || this.memory.get(id) !== snapshot) return;
      await transaction("readwrite", store => {
        const check = store.get("vault");
        check.onsuccess = () => {
          if (check.result?.id !== vault.id || this.memory.get(id) !== snapshot) return;
          store.put({ iv, encrypted, saved: snapshot.saved }, id);
          const entries = store.openCursor(records(scope));
          const keys: { id: IDBValidKey; saved: number }[] = [];
          entries.onsuccess = () => {
            const cursor = entries.result;
            if (cursor) {
              if (cursor.value.saved < Date.now() - lifetime) cursor.delete();
              else keys.push({ id: cursor.key, saved: cursor.value.saved });
              cursor.continue();
            } else {
              // Keep the dashboard month alongside the last two other ranges.
              const pinned = scope + ":" + snapshot.day.slice(0, 7);
              keys.sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned) || b.saved - a.saved)
                .slice(3).forEach(row => store.delete(row.id));
            }
          };
        };
      });
    } catch { /* Private browsing or quota limits still allow in-memory reads. */ }
  }

  private async restore<T>(scope: Scope, range: string) {
    try {
      const vault = await this.key;
      if (!vault) return;
      const id = scope + ":" + range;
      let record: RecordData | undefined;
      await transaction("readonly", store => {
        const request = store.get(id);
        request.onsuccess = () => { record = request.result; };
      });
      if (!record) return;
      const { iv, encrypted } = record;
      const data = await crypto.subtle.decrypt({
        name: "AES-GCM", iv, additionalData: encode(id),
      }, vault.key, encrypted);
      const snapshot: Snapshot<T> = JSON.parse(new TextDecoder().decode(data));
      const age = Date.now() - snapshot.saved;
      if (this.closed || age < 0 || age >= lifetime || snapshot.range !== range) return;
      if (scope !== "daily" || snapshot.day === this.day) return snapshot;
    } catch { /* Missing, corrupt or encrypted for a different login. */ }
  }

  async read<T>(scope: Scope, day: string, range: string, force: boolean,
    fetchValue: (previous?: T) => Promise<T>, show: (data: T) => void, identity?: (data: T) => string) {
    if (this.closed) return;
    if (this.day && this.day !== day) {
      this.memory.clear();
      this.latest.clear();
      this.pending.clear();
      this.invalidate("daily");
    }
    this.day = day;
    const id = scope + ":" + range;
    const prior = this.memory.get(id) as Snapshot<T> | undefined;
    if (prior) show(prior.value);
    const running = this.pending.get(id);
    const notify = (data: unknown) => show(data as T);
    if (running) {
      running.listeners.add(notify);
      return running.done;
    }
    if (!force && prior && prior.day === day && Date.now() >= prior.saved && Date.now() - prior.saved < 60_000) return;

    const listeners = new Set([notify]);
    const current = () => this.pending.get(id)?.listeners === listeners;
    const done = Promise.resolve().then(async () => {
      const restored = prior ?? await this.restore<T>(scope, range);
      if (!current()) return;
      if (!prior && restored) {
        this.memory.set(id, restored);
        this.latest.set(scope, restored);
        if (identity) this.identity.set(scope, identity(restored.value));
        for (const listener of listeners) listener(restored.value);
      }
      const value = await fetchValue(restored?.value);
      if (!current()) return;
      if (identity) {
        const next = identity(value);
        if (this.identity.has(scope) && this.identity.get(scope) !== next) {
          this.invalidate(scope);
        }
        this.identity.set(scope, next);
      }
      const snapshot = { range, day, saved: Date.now(), value };
      this.memory.delete(id);
      this.memory.set(id, snapshot);
      const keys = [...this.memory.keys()].filter(key => key.startsWith(scope + ":"));
      for (const key of keys.slice(0, -3)) this.memory.delete(key);
      this.latest.set(scope, snapshot);
      await this.persist(scope, snapshot);
      if (this.closed || this.memory.get(id) !== snapshot) return;
      for (const listener of listeners) listener(value);
    }).finally(() => {
      if (current()) this.pending.delete(id);
    });
    this.pending.set(id, { done, listeners });
    return done;
  }
}
