import type { EarlyAccessRequest } from '../../domain/early-access-request.js';
import type { EarlyAccessRequestResponse } from './early-access.types.js';

export function toEarlyAccessRequestResponse(
  request: EarlyAccessRequest,
): EarlyAccessRequestResponse {
  const state = request.toState();
  return {
    ...state,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}
