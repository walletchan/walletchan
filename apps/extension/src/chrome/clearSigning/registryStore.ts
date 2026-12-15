import { lookupDescriptor, parseRegistry, type Registry } from "./registry";
import type { DescriptorLookup } from "./types";

export interface RegistryRecord {
  text: string;
  checkedAt: number;
  attemptedAt: number;
}

interface Dependencies {
  read(): Promise<unknown>;
  write(record: RegistryRecord): Promise<void>;
  bundled(): Promise<string>;
  enabled(): Promise<boolean>;
  download(etag: string | null): Promise<{ status: number; text: string }>;
  now(): number;
}

const DAY = 86_400_000;

export class RegistryStore {
  private loading?: Promise<void>;
  private refreshing?: Promise<void>;
  private registry?: Registry;
  private record?: RegistryRecord;

  constructor(private readonly deps: Dependencies) {}

  private initialize() {
    return this.loading ??= this.load();
  }

  private async load() {
    const now = this.deps.now();
    const [cached, bundled] = await Promise.all([
      this.deps.read().then(async value => {
        const row = value as RegistryRecord;
        const registry = await parseRegistry(row.text, now);
        const time = (t: number) => Number.isSafeInteger(t) && t > 0 && t <= now ? t : 0;
        return { registry, record: { text: row.text, checkedAt: time(row.checkedAt), attemptedAt: time(row.attemptedAt) } };
      }).catch(() => null),
      this.deps.bundled().then(async text => ({
        registry: await parseRegistry(text, now),
        record: { text, checkedAt: 0, attemptedAt: 0 },
      })).catch(() => null),
    ]);
    const current = cached && (!bundled || cached.registry.generatedAt >= bundled.registry.generatedAt)
      ? cached : bundled;
    this.registry = current?.registry;
    this.record = current?.record;
  }

  /** Never await a refresh or trigger one from a signing surface. */
  async lookup(lookup: DescriptorLookup) {
    await this.initialize();
    return this.registry ? lookupDescriptor(this.registry, lookup) : null;
  }

  refresh() {
    return this.refreshing ??= this.update().finally(() => { this.refreshing = undefined; });
  }

  private async update() {
    if (!await this.deps.enabled()) return;
    await this.initialize();
    const now = this.deps.now();
    const previous = this.record;
    if (previous && (now - previous.checkedAt < DAY || now - previous.attemptedAt < 3600_000)) return;
    let next = previous && { ...previous, attemptedAt: now };
    let registry = this.registry;
    try {
      if (!await this.deps.enabled()) return;
      const result = await this.deps.download(registry ? `"${registry.revision}"` : null);
      if (result.status === 200) {
        const candidate = await parseRegistry(result.text, this.deps.now());
        if (registry && candidate.generatedAt < registry.generatedAt) throw new Error("Stale registry");
        registry = candidate;
        next = { text: result.text, checkedAt: now, attemptedAt: now };
      } else if (result.status === 304 && next) {
        next.checkedAt = now;
      }
    } catch {
      // Keep the last validated snapshot, including after malformed or partial downloads.
    }
    if (!next || !await this.deps.enabled()) return;
    await this.deps.write(next).catch(() => {});
    this.record = next;
    this.registry = registry;
  }
}
