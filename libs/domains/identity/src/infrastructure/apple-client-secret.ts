import { createPrivateKey, sign } from 'node:crypto';
import { APPLE_AUDIENCE, APPLE_CLIENT_SECRET_TTL_SECONDS } from './identity.constants.js';

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

// Apple's « client secret » is a JWT signed (ES256) with the team's private key
// (https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret).
export function appleClientSecret(input: {
  teamId: string;
  keyId: string;
  clientId: string;
  privateKey: string;
  now?: Date;
}): string {
  const issuedAt = Math.floor((input.now ?? new Date()).getTime() / 1000);
  const unsigned = `${base64Url({ alg: 'ES256', kid: input.keyId })}.${base64Url({
    iss: input.teamId,
    iat: issuedAt,
    exp: issuedAt + APPLE_CLIENT_SECRET_TTL_SECONDS,
    aud: APPLE_AUDIENCE,
    sub: input.clientId,
  })}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: createPrivateKey(input.privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `${unsigned}.${signature.toString('base64url')}`;
}
