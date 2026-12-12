/**
 * Minimal key-value interface the application layer depends on.
 * In Forge it is backed by @forge/kvs (see forgeKv.ts); in tests by MemoryKeyValue.
 * Forge storage is scoped to the installation, so every key here is already tenant-isolated.
 */
export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

/** In-memory implementation for tests. Values are deep-copied so tests cannot mutate stored state. */
export class MemoryKeyValue implements KeyValue {
  private data = new Map<string, string>();
  writes = 0;

  async get<T>(key: string): Promise<T | undefined> {
    const raw = this.data.get(key);
    return raw === undefined ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.writes++;
    this.data.set(key, JSON.stringify(value));
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  keys(): string[] {
    return [...this.data.keys()].sort();
  }
}

/**
 * Stores a large array as numbered chunks, because one Forge KVS value is limited to 240 KiB.
 * Layout: `<prefix>:meta` -> { chunks, count }, `<prefix>:<n>` -> T[].
 */
export class ChunkedList<T> {
  constructor(
    private kv: KeyValue,
    private prefix: string,
    /** Max serialized bytes per chunk; kept well under the platform limit. */
    private maxChunkBytes = 150_000,
  ) {}

  async readAll(): Promise<T[]> {
    const meta = await this.kv.get<{ chunks: number; count: number }>(`${this.prefix}:meta`);
    if (!meta) return [];
    const parts = await Promise.all(
      Array.from({ length: meta.chunks }, (_, i) => this.kv.get<T[]>(`${this.prefix}:${i}`)),
    );
    return parts.flatMap((p) => p ?? []);
  }

  async writeAll(items: T[]): Promise<void> {
    const previous = await this.kv.get<{ chunks: number; count: number }>(`${this.prefix}:meta`);
    const chunks: T[][] = [];
    let current: T[] = [];
    let bytes = 2;
    for (const item of items) {
      const size = JSON.stringify(item).length * 2 + 1; // worst-case UTF-16 to bytes estimate
      if (current.length > 0 && bytes + size > this.maxChunkBytes) {
        chunks.push(current);
        current = [];
        bytes = 2;
      }
      current.push(item);
      bytes += size;
    }
    if (current.length > 0) chunks.push(current);

    for (let i = 0; i < chunks.length; i++) await this.kv.set(`${this.prefix}:${i}`, chunks[i]);
    await this.kv.set(`${this.prefix}:meta`, { chunks: chunks.length, count: items.length });
    // Remove chunks left over from a previous, longer list.
    for (let i = chunks.length; i < (previous?.chunks ?? 0); i++) await this.kv.delete(`${this.prefix}:${i}`);
  }

  async clear(): Promise<void> {
    await this.writeAll([]);
  }
}
