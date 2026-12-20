import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import type { Backends, StubOrganization } from '@/testing/backends.types';
import { openConsole } from '@/testing/console';

afterEach(() => vi.unstubAllGlobals());

const page = '/default/customers/organizations/org_acme';
const logoRoute = 'PUT /v1/admin/organizations/org_acme/logo';

function withOrganization(organization: Partial<StubOrganization> = {}): Backends {
  const backends = createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
  backends.organizations.push({
    id: 'org_acme',
    kind: 'TEAM',
    name: 'Acme',
    ownerEmail: 'ada@acme.test',
    logoUrl: null,
    ...organization,
  });
  return backends;
}

// The header's tile: the menu button holds it.
function logoImage(): HTMLImageElement | null {
  return screen.getByRole('button', { name: 'Organization logo' }).querySelector('img');
}

describe('organization logos (ADR-026)', () => {
  it('shows the logo the API gives, a path of the API as is', async () => {
    await openConsole(page, withOrganization({ logoUrl: '/v1/organization-logos/olg_one' }));
    await screen.findByRole('button', { name: 'Organization logo' });
    // jsdom loads no image: the fallback stays, the <img> carries the address.
    await waitFor(() => expect(logoImage()).not.toBeNull());
    expect(logoImage()?.getAttribute('src')).toBe('/v1/organization-logos/olg_one');
  });

  it('uploads a logo as the image itself', async () => {
    const backends = withOrganization();
    const view = await openConsole(page, backends);
    await screen.findByRole('button', { name: 'Organization logo' });
    const image = new File([new Uint8Array(16)], 'acme.png', { type: 'image/png' });
    await view.user.upload(screen.getByLabelText('Logo image'), image);
    await waitFor(() => expect(backends.callsTo(logoRoute)).toHaveLength(1));
    const call = backends.callsTo(logoRoute)[0];
    expect(call?.contentType).toBe('image/png');
    expect(call?.body).toBeInstanceOf(Blob);
    await waitFor(() =>
      expect(logoImage()?.getAttribute('src')).toMatch(/^\/v1\/organization-logos\//),
    );
  });

  it('refuses an SVG before sending it', async () => {
    const backends = withOrganization();
    await openConsole(page, backends);
    await screen.findByRole('button', { name: 'Organization logo' });
    const input = screen.getByLabelText('Logo image');
    // A browser's picker may still offer an SVG: the input's accept is only a hint.
    fireEvent.change(input, {
      target: { files: [new File(['<svg/>'], 'acme.svg', { type: 'image/svg+xml' })] },
    });
    expect(
      await screen.findByText('Use a PNG, JPEG or WebP image (SVG isn’t accepted).'),
    ).toBeTruthy();
    expect(backends.callsTo(logoRoute)).toHaveLength(0);
  });

  it('refuses an image over 256 KB before sending it', async () => {
    const backends = withOrganization();
    const view = await openConsole(page, backends);
    await screen.findByRole('button', { name: 'Organization logo' });
    const input = screen.getByLabelText('Logo image');
    await view.user.upload(
      input,
      new File([new Uint8Array(256 * 1024 + 1)], 'big.png', { type: 'image/png' }),
    );
    expect(await screen.findByText('This image is over 256 KB: use a smaller one.')).toBeTruthy();
    expect(backends.callsTo(logoRoute)).toHaveLength(0);
  });

  it('removes the logo after asking', async () => {
    const backends = withOrganization({ logoUrl: '/v1/organization-logos/olg_one' });
    const view = await openConsole(page, backends);
    await screen.findByRole('button', { name: 'Organization logo' });
    await view.user.click(screen.getByRole('button', { name: 'Organization logo' }));
    await view.user.click(await screen.findByRole('menuitem', { name: 'Remove the logo' }));
    const dialog = await screen.findByRole('alertdialog');
    await view.user.click(within(dialog).getByRole('button', { name: 'Remove the logo' }));
    await waitFor(() =>
      expect(backends.callsTo('DELETE /v1/admin/organizations/org_acme/logo')).toHaveLength(1),
    );
    await waitFor(() => expect(logoImage()).toBeNull());
  });
});
