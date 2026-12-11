import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
// The MCP server (sdks/mcp) is hand-written code of this repository too; the SDKs follow their own
// generated layout.
export const SOURCE_ROOTS = ['apps', 'libs', 'tools', 'sdks/mcp'];
export const DOMAINS_DIRECTORY = 'libs/domains';
// The admin console: a browser app (React, Vite), built to static files, not a composition root.
export const CONSOLE_APP = 'console';
export const CONSOLE_SOURCES = 'apps/console/src';

export const IMPORT_PATTERN = /(?:import|export)\s(?:[^'"]*?\sfrom\s)?['"]([^'"]+)['"]/g;
export const TECHNICAL_IMPORT_PATTERN =
  /^(@nestjs\/|drizzle-orm|pg$|express$|@pilo\/(database|http)$)/;

export const TEST_FILE_PATTERN = /\.(spec|int-spec|bench-spec)\.ts$/;

// Code conventions (docs/DEVELOPMENT.md → Code conventions).
export const TYPES_FILE_PATTERN = /\.types\.ts$/;
export const CONSTANTS_FILE_PATTERN = /\.(constants|schemas|schema)\.ts$/;
export const TOP_LEVEL_TYPE_PATTERN = /^(export )?(interface |type [A-Za-z]+\s?[=<])/m;
export const TOP_LEVEL_CONST_PATTERN = /^(export )?const (?!\w+ = createParamDecorator\()/m;

// Every package (app, tool, shared library, domain) is a commit scope (commitlint.config.mjs).
export const PACKAGE_DIRECTORIES = ['apps', 'tools', 'libs/shared', 'libs/domains'];
export const COMMITLINT_CONFIG = 'commitlint.config.mjs';

// A query validated by a Zod schema, and its OpenAPI declaration from the same schema.
export const VALIDATED_QUERY_PATTERN = /@Query\(new ZodValidationPipe\((\w+)\)\)/g;
export const DECLARED_QUERY_PATTERN = /@ApiQueryParams\((\w+)\)/g;
export const CONTROLLER_FILE_PATTERN = /\.controller\.ts$/;
