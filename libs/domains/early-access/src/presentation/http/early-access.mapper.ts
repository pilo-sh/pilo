import { HttpError } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type {
  EarlyAccessRequestPage,
  EarlyAccessRequestView,
} from '../../application/early-access.types.js';
import type { EarlyAccessProfile } from '../../domain/early-access-profile.js';
import type { EarlyAccessSettings } from '../../domain/early-access-settings.js';
import {
  EarlyAccessProfileAlreadyExistsError,
  EarlyAccessRequestAlreadyInvitedError,
  EarlyAccessProfileNotAllowedError,
  EarlyAccessProfileNotFoundError,
  EarlyAccessRequestInvalidError,
  EarlyAccessRequestNotFoundError,
  EarlyAccessSignUpUrlMissingError,
} from '../../domain/errors.js';
import { EARLY_ACCESS_REQUEST_ID_PREFIX } from '../../domain/early-access.constants.js';
import { EARLY_ACCESS_ERROR_CODES } from './early-access.constants.js';
import type {
  AdminEarlyAccessRequestListResponse,
  EarlyAccessProfileResponse,
  EarlyAccessRequestResponse,
  EarlyAccessSettingsResponse,
} from './early-access.types.js';

export function toEarlyAccessRequestResponse(
  view: EarlyAccessRequestView,
): EarlyAccessRequestResponse {
  // The public response never says whether the address was let in.
  const { invitedAt: _invitedAt, declinedAt: _declinedAt, ...state } = view.request.toState();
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
  const { referralUrlTemplate, signUpUrl, updatedAt } = settings.toState();
  return { referralUrlTemplate, signUpUrl, updatedAt: updatedAt?.toISOString() ?? null };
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
  if (error instanceof EarlyAccessRequestAlreadyInvitedError) {
    return new HttpError(409, EARLY_ACCESS_ERROR_CODES.alreadyInvited, error.message);
  }
  if (error instanceof EarlyAccessSignUpUrlMissingError) {
    return new HttpError(409, EARLY_ACCESS_ERROR_CODES.signUpUrlMissing, error.message);
  }
  if (error instanceof EarlyAccessRequestInvalidError) {
    return new HttpError(400, EARLY_ACCESS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

export function isEarlyAccessRequestId(id: string): boolean {
  return id.startsWith(`${EARLY_ACCESS_REQUEST_ID_PREFIX}_`) && ID_PATTERN.test(id);
}

export function toAdminEarlyAccessRequestListResponse(
  page: EarlyAccessRequestPage,
): AdminEarlyAccessRequestListResponse {
  return {
    items: page.items.map(({ request, referrals }) => {
      const state = request.toState();
      return {
        id: state.id,
        email: state.email,
        status: request.status,
        profile: state.profile,
        locale: state.locale,
        referralCode: state.referralCode,
        referredByCode: state.referredByCode,
        referrals,
        idea: state.idea,
        blocker: state.blocker,
        invitedAt: state.invitedAt?.toISOString() ?? null,
        declinedAt: state.declinedAt?.toISOString() ?? null,
        createdAt: state.createdAt.toISOString(),
        updatedAt: state.updatedAt.toISOString(),
      };
    }),
    pageInfo: { nextCursor: page.nextCursor },
  };
}
