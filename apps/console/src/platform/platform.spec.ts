import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import {
  PlatformError,
  cancelEmailChange,
  changePassword,
  createApplication,
  deleteAccount,
  sendEmailChangeCode,
  startEmailChange,
  updateAccount,
  verifyEmailChange,
  currentAccount,
  listApplications,
  openConsoleSession,
  sendSignUpCode,
  signIn,
  signOut,
  signUp,
  verifySignUp,
} from './platform';

const BASE = 'https://platform.example.test/v1';
const developer = { email: 'ada@example.test', password: 'correct horse battery' };

function stub(options: Parameters<typeof createBackends>[0] = {}) {
  const backends = createBackends(options);
  vi.stubGlobal('fetch', backends.fetch);
  return backends;
}

// The reason a call fails for, the seconds it says to wait, and the applications it names.
async function failure(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(PlatformError);
  const { reason, retryAfter, applications } = error as PlatformError;
  return {
    reason,
    ...(retryAfter === undefined ? {} : { retryAfter }),
    ...(applications === undefined ? {} : { applications }),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the platform client', () => {
  it('calls the platform with credentials, and JSON on every POST even without a body', async () => {
    const backends = stub({ developers: [developer], applications: [{}] });
    await signIn(BASE, developer);
    await currentAccount(BASE);
    await openConsoleSession(BASE);
    await signOut(BASE);
    expect(backends.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `POST ${BASE}/sign-in`,
      `GET ${BASE}/session`,
      `POST ${BASE}/console-session`,
      `POST ${BASE}/sign-out`,
    ]);
    for (const call of backends.calls) {
      expect(call.credentials, call.url).toBe('include');
      expect(call.contentType, call.url).toBe(call.method === 'POST' ? 'application/json' : null);
    }
    expect(backends.calls[0]?.body).toEqual(developer);
    expect(backends.calls[2]?.body).toBeUndefined();
  });

  it('follows the contract from sign-up to an open application', async () => {
    const backends = stub({ retryAfter: 45 });
    const input = { ...developer, firstName: 'Ada' };
    expect(await signUp(BASE, input)).toEqual({ email: developer.email, retryAfter: 45 });
    expect(await sendSignUpCode(BASE, developer.email)).toBe(45);
    expect(await failure(verifySignUp(BASE, { email: developer.email, code: '123456' }))).toEqual({
      reason: 'invalid_code',
    });
    const account = await verifySignUp(BASE, { email: developer.email, code: '654321' });
    expect(account).toEqual({
      id: 'dev_1',
      email: developer.email,
      firstName: 'Ada',
      pendingEmail: null,
      twoFactor: false,
    });
    expect(await currentAccount(BASE)).toEqual(account);
    expect(await listApplications(BASE)).toEqual([]);
    expect(await failure(openConsoleSession(BASE))).toEqual({ reason: 'no_application' });
    const created = await createApplication(BASE, {
      slug: 'acme',
      name: 'Acme',
      workspaceId: 'ws_dev_1',
    });
    expect(created).toEqual({ id: 'app_2', slug: 'acme', name: 'Acme' });
    expect(await listApplications(BASE)).toEqual([
      { ...created, role: 'owner', workspaceId: 'ws_dev_1' },
    ]);
    const token = await openConsoleSession(BASE);
    expect(backends.tokens.get(token)).toBe('dev_1');
    await signOut(BASE);
    expect(await currentAccount(BASE)).toBeNull();
  });

  it('names every documented refusal', async () => {
    stub({ developers: [developer, { email: 'blocked@example.test', blocked: true }] });
    const input = { ...developer, firstName: 'Ada' };
    expect(await failure(signUp(BASE, input))).toEqual({ reason: 'email_taken' });
    expect(await failure(signUp(BASE, { ...input, password: 'short' }))).toEqual({
      reason: 'invalid',
    });
    expect(await failure(signIn(BASE, { ...developer, password: 'wrong' }))).toEqual({
      reason: 'invalid_credentials',
    });
    expect(
      await failure(
        signIn(BASE, { email: 'blocked@example.test', password: 'correct horse battery' }),
      ),
    ).toEqual({ reason: 'blocked' });
    expect(await failure(listApplications(BASE))).toEqual({ reason: 'unauthenticated' });
    expect(
      await failure(
        createApplication(BASE, { slug: 'acme', name: 'Acme', workspaceId: 'ws_dev_1' }),
      ),
    ).toEqual({
      reason: 'unauthenticated',
    });
    expect(await failure(openConsoleSession(BASE))).toEqual({ reason: 'unauthenticated' });
    await signIn(BASE, developer);
    expect(
      await failure(
        createApplication(BASE, { slug: 'default', name: 'Acme', workspaceId: 'ws_dev_1' }),
      ),
    ).toEqual({
      reason: 'slug_taken',
    });
    expect(
      await failure(
        createApplication(BASE, { slug: 'new', name: 'Acme', workspaceId: 'ws_dev_1' }),
      ),
    ).toEqual({
      reason: 'invalid',
    });
  });

  it('reads the wait of a limit from Retry-After, when there is one', async () => {
    const backends = stub();
    const limited = { status: 429, body: { code: 'too_many_requests', message: 'Slow down' } };
    backends.fail('POST /sign-in', { ...limited, headers: { 'retry-after': '90' } }, 1);
    expect(await failure(signIn(BASE, developer))).toEqual({
      reason: 'too_many_requests',
      retryAfter: 90,
    });
    backends.fail('POST /sign-in', limited, 1);
    expect(await failure(signIn(BASE, developer))).toEqual({ reason: 'too_many_requests' });
    // A proxy in front of the platform limits without the platform's body.
    backends.fail('POST /sign-in', { status: 429, headers: { 'retry-after': '5' } }, 1);
    expect(await failure(signIn(BASE, developer))).toEqual({
      reason: 'too_many_requests',
      retryAfter: 5,
    });
  });

  it('calls anything else unavailable', async () => {
    const backends = stub({ developers: [developer], platformSession: developer.email });
    for (const answer of [
      'network',
      { status: 500, body: { code: 'internal', message: 'Oops' } },
      { status: 503 },
      { status: 403, body: { code: 'origin_refused', message: 'Origin refused' } },
      { status: 400, body: { code: 'something_new', message: '?' } },
      { status: 400, body: 'not an object' },
      // A success that is not what the contract says.
      { status: 200, body: { account: { id: 'dev_1' } } },
      { status: 200 },
    ] as const) {
      backends.fail('GET /session', answer, 1);
      expect(await failure(currentAccount(BASE)), JSON.stringify(answer)).toEqual({
        reason: 'unavailable',
      });
    }
    backends.fail('POST /console-session', { status: 201, body: { token: '' } }, 1);
    expect(await failure(openConsoleSession(BASE))).toEqual({ reason: 'unavailable' });
    backends.fail('GET /applications', { status: 200, body: { data: [{ id: 'app_1' }] } }, 1);
    expect(await failure(listApplications(BASE))).toEqual({ reason: 'unavailable' });
  });

  it('follows the account routes', async () => {
    const backends = stub({
      developers: [developer],
      applications: [{ slug: 'acme', name: 'Acme' }],
      platformSession: developer.email,
      retryAfter: 30,
    });
    expect((await updateAccount(BASE, { firstName: 'Augusta' })).firstName).toBe('Augusta');
    expect(
      await failure(changePassword(BASE, { currentPassword: 'no', newPassword: 'long enough' })),
    ).toEqual({ reason: 'invalid_password' });
    await changePassword(BASE, { currentPassword: developer.password, newPassword: 'long enough' });

    const moved = 'augusta@example.test';
    expect(await startEmailChange(BASE, { email: moved, password: 'long enough' })).toBe(30);
    expect((await currentAccount(BASE))?.pendingEmail).toBe(moved);
    expect(await sendEmailChangeCode(BASE)).toBe(30);
    expect(await failure(verifyEmailChange(BASE, '246810'))).toEqual({ reason: 'invalid_code' });
    expect(await verifyEmailChange(BASE, '135790')).toMatchObject({
      email: moved,
      pendingEmail: null,
    });
    await startEmailChange(BASE, { email: 'third@example.test', password: 'long enough' });
    await cancelEmailChange(BASE);
    expect((await currentAccount(BASE))?.pendingEmail).toBeNull();

    // Every call that changes something is JSON, a DELETE without a body included.
    for (const call of backends.calls.filter((one) => one.method !== 'GET')) {
      expect(call.contentType, `${call.method} ${call.url}`).toBe('application/json');
    }

    expect(
      await failure(deleteAccount(BASE, { password: 'long enough', confirmation: moved })),
    ).toEqual({ reason: 'sole_owner', applications: [{ slug: 'acme', name: 'Acme' }] });
    backends.applications.splice(0);
    await deleteAccount(BASE, { password: 'long enough', confirmation: moved });
    expect(await currentAccount(BASE)).toBeNull();
  });

  it('refuses a POST that is not JSON, as the contract asks of a platform', async () => {
    const backends = stub();
    const response = await backends.fetch(`${BASE}/sign-out`, { method: 'POST' });
    expect(response.status).toBe(403);
  });
});
