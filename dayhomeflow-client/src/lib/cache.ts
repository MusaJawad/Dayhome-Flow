// What each page last showed, so going back to it is instant while it loads again.
// Any saved change, login or logout empties it, so it never shows something out of date from here.

const pages = new Map<string, unknown>();
let version = 0;

export const cacheVersion = () => version;

export const recall = <T>(key: string | undefined) => (key === undefined ? undefined : (pages.get(key) as T | undefined));

/** Skipped if something was saved after the data was asked for. */
export function remember(key: string, data: unknown, askedAt: number) {
  if (askedAt === version) pages.set(key, data);
}

export function forgetAll() {
  version++;
  pages.clear();
}
