export const storageArea = (data: Record<string, any>) => ({
  async get(keys: any = null, callback?: (v: any) => void) {
    const names = keys === null ? Object.keys(data)
      : typeof keys === "string" ? [keys]
      : Array.isArray(keys) ? keys : Object.keys(keys);
    const value = structuredClone(Object.fromEntries(names.map((key: string) => [key, data[key]])));
    callback?.(value);
    return value;
  },
  async set(value: any) {
    Object.assign(data, structuredClone(value));
  },
  async remove(keys: string | string[]) {
    for (const key of typeof keys === "string" ? [keys] : keys) delete data[key];
  },
  async clear() {
    for (const key of Object.keys(data)) delete data[key];
  },
});
