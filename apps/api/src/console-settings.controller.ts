import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { ApiConfig } from '@pilo/config';
import { AdminPublicRoute } from '@pilo/http';
import { API_CONFIG } from './api.constants.js';
import { CONSOLE_SETTINGS_RESPONSE_OPENAPI } from './api.schemas.js';
import type { ConsoleSettingsResponse } from './api.types.js';

// The instance's settings the console reads before anyone signs in: public, on the console's host,
// and nothing secret.
@ApiTags('Admin · Console session')
@Controller('admin')
export class ConsoleSettingsController {
  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  @Get('console')
  @AdminPublicRoute()
  @ApiOperation({ summary: "The console's settings: where a visitor without a session signs in" })
  @ApiResponse({ status: 200, schema: CONSOLE_SETTINGS_RESPONSE_OPENAPI })
  settings(): ConsoleSettingsResponse {
    return { signInUrl: this.config.consoleSignInUrl ?? null };
  }
}
