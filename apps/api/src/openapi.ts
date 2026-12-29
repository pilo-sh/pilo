import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { ADMIN_SESSION_COOKIE } from '@pilo/admins';
import {
  ADMIN_SECURITY_SCHEME,
  ADMIN_SESSION_SECURITY_SCHEME,
  API_KEY_SECURITY_SCHEME,
  OPERATOR_SECURITY_SCHEME,
} from '@pilo/http';
import { API_VERSION, OPENAPI_TAG_GROUPS, OPENAPI_VERSION } from './api.constants.js';
import { finishRuntimeContract } from './openapi-runtime.js';

function parameterKey(parameter: unknown): string {
  const { in: location, name } = parameter as { in?: string; name?: string };
  return `${location ?? ''}:${name ?? ''}`;
}

// Parameter order depends on how decorators were compiled (tsc for the build, SWC in tests):
// sorting them keeps the committed contract deterministic.
function sortParameters(document: OpenAPIObject): OpenAPIObject {
  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path)) {
      const parameters = (operation as { parameters?: unknown[] } | undefined)?.parameters;
      parameters?.sort((a, b) => parameterKey(a).localeCompare(parameterKey(b)));
    }
  }
  return document;
}

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion(OPENAPI_VERSION)
    .setTitle('Pilo API')
    .setDescription(
      "API of a Pilo instance. `/v1/admin/*` routes serve the instance's console (ADR-015): they require the console session of an admin whose role holds the scope each route lists, or an admin API key of one application holding it (ADR-024); `/v1/operator/*` routes exist only on an instance configured with an operator key, and require it (ADR-022); other `/v1` routes require an API key created through `POST /v1/admin/api-keys`.",
    )
    .setVersion(API_VERSION)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'Admin API key or JWT',
        description:
          "A bearer credential of the admin API. An admin API key (`pak_…`, ADR-024), created by an owner or admin of one application from the console (`POST /v1/admin/admin-keys`): it acts for that application only (an `x-pilo-application` naming another one answers 401, like an unknown key), and at each request it may use only its scopes that its creator's role there then holds. It never opens a route marked session-only, a route about the instance as a whole, managing the application's admins or admin keys, nor creating, changing or revoking runtime API keys (`403 ADMIN_KEY_NOT_ALLOWED`). Transitional, until its removal (ADR-015 § 5): an admin access token (RFC 9068, `typ: at+jwt`), issuer fixed by the release, audience bound to this instance, lifetime of at most 10 minutes. The security requirement of each route lists the scope it requires.",
      },
      ADMIN_SECURITY_SCHEME,
    )
    .addCookieAuth(
      ADMIN_SESSION_COOKIE,
      {
        type: 'apiKey',
        in: 'cookie',
        description:
          "The console's session cookie, set at sign-in (`POST /v1/admin/session`). The admin's role (owner, admin, read-only) gives the admin scopes it holds; every unsafe request also sends the session's CSRF token in `x-csrf-token`. An admin request acts for the application named in `x-pilo-application` (the default application without it): the admin's role there gives the scopes, and an application they do not administer answers 404.",
      },
      ADMIN_SESSION_SECURITY_SCHEME,
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'API key',
        description:
          'API key (`sk_…`) of the runtime API, created through `POST /v1/admin/api-keys` with the scopes it holds. The security requirement of each route lists the scope it requires.',
      },
      API_KEY_SECURITY_SCHEME,
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'Operator key',
        description:
          "The instance's operator key (`OPERATOR_API_KEY`), held by the operator's own backend. It opens the operator API only: nothing of the admin or runtime APIs. An instance without it has no operator API (`404`).",
      },
      OPERATOR_SECURITY_SCHEME,
    )
    .build();
  const document = sortParameters(
    finishRuntimeContract(
      SwaggerModule.createDocument(app, config, {
        // Sections come from the declared tags only (admin ones from each route's scope).
        autoTagControllers: false,
      }),
    ),
  );
  // Sections in a fixed order, grouped by audience (#92).
  document.tags = OPENAPI_TAG_GROUPS.flatMap((group) =>
    group.tags.map((tag) => ({ name: tag.name, description: tag.description })),
  );
  return Object.assign(document, {
    'x-tagGroups': OPENAPI_TAG_GROUPS.map((group) => ({
      name: group.name,
      tags: group.tags.map((tag) => tag.name),
    })),
  });
}
