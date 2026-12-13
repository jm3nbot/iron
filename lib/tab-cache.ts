type Scope = "google" | "quercus" | "daily";
type Snapshot<T> = { value: T; day: string; saved: number; range: string };
type Pending = { done: Promise<void>; listeners: Set<(data: unknown) => void> };
const prefix = "ink-and-iron-tab-v1:";
const scopes: Scope[] = ["google", "quercus", "daily"];
const encode = (text: string) => new TextEncoder().encode(text);

async function deriveKey(user: string, token: string) {
  const source = await crypto.subtle.importKey("raw", encode(token), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: encode(user), info: encode(prefix),
  }, source, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

function remove(scope: Scope) {
  try { sessionStorage.removeItem(prefix + scope); } catch { /* Storage is optional. */ }
}

export function clearTabSnapshots() {
  scopes.forEach(remove);
}

// Owned by one signed-in Home instance. The tab stores only ciphertext and
// a random IV. Neither credentials nor an encryption key are written here.
export class TabCache {
  private readonly owner: string;
  private key: Promise<CryptoKey | null>;
  private memory = new Map<string, Snapshot<unknown>>();
  private pending = new Map<string, Pending>();
  private latest = new Map<Scope, Snapshot<unknown>>();
  private day = "";
  private closed = false;
  private identity = new Map<Scope, string>();

  constructor(user: string, token: string) {
    this.owner = user;
    this.key = deriveKey(user, token).catch(() => null);
  }

  rotate(user: string, token: string) {
    if (this.closed) return;
    if (user !== this.owner) { this.close(); return; }
    this.key = deriveKey(user, token).catch(() => null);
    for (const [scope, snapshot] of this.latest) void this.persist(scope, snapshot);
  }

  invalidate(scope: Scope) {
    if (this.closed) return;
    this.latest.delete(scope);
    this.identity.delete(scope);
    remove(scope);
    for (const map of [this.memory, this.pending]) {
      for (const id of map.keys()) if (id.startsWith(scope + ":")) map.delete(id);
    }
  }

  close() {
    scopes.forEach(scope => this.invalidate(scope));
    this.closed = true;
    this.key = Promise.resolve(null);
  }

  private async persist(scope: Scope, snapshot: Snapshot<unknown>) {
    try {
      const key = this.key;
      const secret = await key;
      if (!secret) return;
      const data = encode(JSON.stringify(snapshot));
      if (data.length > 850_000) { if (this.latest.get(scope) === snapshot) remove(scope); return; }
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({
        name: "AES-GCM", iv, additionalData: encode(scope),
      }, secret, data);
      if (this.key !== key || this.latest.get(scope) !== snapshot) return;
      sessionStorage.setItem(prefix + scope, base64(iv) + base64(new Uint8Array(encrypted)));
    } catch { if (this.latest.get(scope) === snapshot) remove(scope); }
  }

  private async restore<T>(scope: Scope, range: string) {
    try {
      const raw = sessionStorage.getItem(prefix + scope);
      if (!raw) return;
      const key = await this.key;
      if (!key) return;
      const bytes = Uint8Array.from(atob(raw), c => c.charCodeAt(0));
      const data = await crypto.subtle.decrypt({
        name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: encode(scope),
      }, key, bytes.slice(12));
      const snapshot: Snapshot<T> = JSON.parse(new TextDecoder().decode(data));
      if (key !== await this.key) return;
      if (snapshot.day === this.day && snapshot.range === range) return snapshot;
      if (snapshot.day !== this.day && !this.closed && sessionStorage.getItem(prefix + scope) === raw) remove(scope);
    } catch { /* Corrupt, expired or encrypted for a different session. */ }
  }

  async read<T>(scope: Scope, day: string, range: string, force: boolean,
    fetchValue: (previous?: T) => Promise<T>, show: (data: T) => void, identity?: (data: T) => string) {
    if (this.closed) return;
    if (this.day && this.day !== day) scopes.forEach(name => this.invalidate(name));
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
    if (!force && prior && Date.now() >= prior.saved && Date.now() - prior.saved < 60_000) return;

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
      void this.persist(scope, snapshot);
      for (const listener of listeners) listener(value);
    }).finally(() => {
      if (current()) this.pending.delete(id);
    });
    this.pending.set(id, { done, listeners });
    return done;
  }
}
