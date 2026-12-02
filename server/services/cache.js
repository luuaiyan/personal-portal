class MemoryCache {
  constructor() {
    this.store = new Map();
  }
  set(key, value, ttlMs = 900000) {
    this.store.set(key, { value, expireAt: Date.now() + ttlMs });
  }
  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expireAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }
  del(key) { this.store.delete(key); }
  clear() { this.store.clear(); }
}

module.exports = new MemoryCache();
