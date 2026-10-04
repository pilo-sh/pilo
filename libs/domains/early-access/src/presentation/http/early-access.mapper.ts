import { HttpError } from '@pilo-platform/http';
import type { EarlyAccessRequestView } from '../../application/early-access.types.js';
import type { EarlyAccessProfile } from '../../domain/early-access-profile.js';
import type { EarlyAccessSettings } from '../../domain/early-access-settings.js';
import {
  EarlyAccessProfileAlreadyExistsError,
  EarlyAccessProfileNotAllowedError,
  EarlyAccessProfileNotFoundError,
  EarlyAccessRequestInvalidError,
  EarlyAccessRequestNotFoundError,
} from '../../domain/errors.js';
import { EARLY_ACCESS_ERROR_CODES } from './early-access.constants.js';
import type {
  EarlyAccessProfileResponse,
  EarlyAccessRequestResponse,
  EarlyAccessSettingsResponse,
} from './early-access.types.js';

export function toEarlyAccessRequestResponse(
  view: EarlyAccessRequestView,
): EarlyAccessRequestResponse {
  const state = view.request.toState();
  return {
    ...state,
    referralUrl: view.referralUrl,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toEarlyAccessProfileResponse(
  profile: EarlyAccessProfile,
): EarlyAccessProfileResponse {
  const { code, createdAt } = profile.toState();
  return { code, createdAt: createdAt.toISOString() };
}

export function toEarlyAccessSettingsResponse(
  settings: EarlyAccessSettings,
): EarlyAccessSettingsResponse {
  const { referralUrlTemplate, updatedAt } = settings.toState();
  return { referralUrlTemplate, updatedAt: updatedAt?.toISOString() ?? null };
}

export function earlyAccessRequestNotFound(): HttpError {
  return new HttpError(404, EARLY_ACCESS_ERROR_CODES.notFound, 'Early access request not found');
}

export function toEarlyAccessHttpError(error: unknown): unknown {
  if (error instanceof EarlyAccessRequestNotFoundError) {
    return earlyAccessRequestNotFound();
  }
  if (error instanceof EarlyAccessProfileNotAllowedError) {
    return new HttpError(422, EARLY_ACCESS_ERROR_CODES.profileNotAllowed, error.message);
  }
  if (error instanceof EarlyAccessProfileAlreadyExistsError) {
    return new HttpError(409, EARLY_ACCESS_ERROR_CODES.profileAlreadyExists, error.message);
  }
  if (error instanceof EarlyAccessProfileNotFoundError) {
    return new HttpError(404, EARLY_ACCESS_ERROR_CODES.profileNotFound, error.message);
  }
  if (error instanceof EarlyAccessRequestInvalidError) {
    return new HttpError(400, EARLY_ACCESS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}
