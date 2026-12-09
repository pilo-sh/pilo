import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import {
  CONSOLE_CONNECT_SOURCES,
  CONSOLE_CONTENT_SECURITY_POLICY_HEADER,
  CONSOLE_FALLBACK_PAGES,
  CONSOLE_IMMUTABLE_CACHE,
  CONSOLE_IMMUTABLE_PREFIX,
  CONSOLE_REVALIDATED_CACHE,
  CONSOLE_SECURITY_HEADERS,
} from './api.constants.js';
import type { ConsoleFile } from './api.types.js';

// The console's built files, listed once at start: a request is answered from that list only, so
// no path from a request ever reaches the file system. Without a build (the API alone, in
// development), there is no console and its routes answer 404.
export class ConsoleFiles {
  private readonly files: ReadonlyMap<string, string>;
  private readonly fallback: string | undefined;

  constructor(
    directory: string,
    private readonly host: string | undefined,
    // The platform of the console's cloud mode (CONSOLE_PLATFORM_URL), if any.
    private readonly platformUrl?: string,
  ) {
    this.files = listFiles(directory);
    this.fallback = CONSOLE_FALLBACK_PAGES.map((page) => this.files.get(page)).find(Boolean);
  }

  // The headers every file of the console is answered with. The page may call its own origin and,
  // in cloud mode only, the platform's: no other origin, whatever a script tries.
  securityHeaders(): Record<string, string> {
    const sources = this.platformUrl
      ? `${CONSOLE_CONNECT_SOURCES} ${new URL(this.platformUrl).origin}`
      : CONSOLE_CONNECT_SOURCES;
    return { ...CONSOLE_SECURITY_HEADERS, [CONSOLE_CONTENT_SECURITY_POLICY_HEADER]: sources };
  }

  // Whether the console answers on this host: every host unless CONSOLE_HOST names one.
  answersOn(hostname: string): boolean {
    return this.fallback !== undefined && (this.host === undefined || hostname === this.host);
  }

  // Whether the console lives at the root of this host: CONSOLE_HOST is set and names it (#323).
  atRootOn(hostname: string): boolean {
    return this.fallback !== undefined && this.host !== undefined && hostname === this.host;
  }

  // Whether a path under the console is one of the app's client-side routes rather than a file.
  isRoute(segments: readonly string[]): boolean {
    return !this.files.has(segments.join('/')) && !(segments.at(-1) ?? '').includes('.');
  }

  // A built file by its path under the console, or the app's page for a client-side route. A path
  // that names a file (it has an extension) and is not one is not found.
  find(segments: readonly string[]): ConsoleFile | undefined {
    const path = segments.join('/');
    const file = this.files.get(path);
    if (file) {
      return {
        file,
        cacheControl: path.startsWith(CONSOLE_IMMUTABLE_PREFIX)
          ? CONSOLE_IMMUTABLE_CACHE
          : CONSOLE_REVALIDATED_CACHE,
      };
    }
    const last = segments.at(-1) ?? '';
    if (last.includes('.') || !this.fallback) {
      return undefined;
    }
    return { file: this.fallback, cacheControl: CONSOLE_REVALIDATED_CACHE };
  }

  page(): ConsoleFile | undefined {
    return this.find([]);
  }
}

function listFiles(directory: string): Map<string, string> {
  const files = new Map<string, string>();
  let entries: string[];
  try {
    if (!statSync(directory).isDirectory()) {
      return files;
    }
    entries = readdirSync(directory, { recursive: true, encoding: 'utf8' });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const file = join(directory, entry);
    if (statSync(file).isFile()) {
      files.set(relative(directory, file).split(sep).join('/'), file);
    }
  }
  return files;
}
