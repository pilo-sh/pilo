import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { IMPORT_PATTERN, ROOT } from './architecture.constants.js';
import type { SourceFile } from './architecture.types.js';

export function sources(directory: string, extensions: readonly string[] = ['.ts']): SourceFile[] {
  return readdirSync(join(ROOT, directory), { recursive: true, encoding: 'utf8' })
    .filter((file) => extensions.some((extension) => file.endsWith(extension)))
    .filter((file) => !file.split(sep).some((part) => part === 'node_modules' || part === 'dist'))
    .map((file) => {
      const path = join(ROOT, directory, file);
      const content = readFileSync(path, 'utf8');
      const imports = [...content.matchAll(IMPORT_PATTERN)].map((match) => match[1] ?? '');
      return { path: relative(ROOT, path), content, imports };
    });
}
