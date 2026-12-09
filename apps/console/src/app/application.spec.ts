import { describe, expect, it } from 'vitest';
import type { ConsoleMode } from '@/mode/mode.types';
import type { AdminApplication } from '@/session/session.types';
import { openApplication } from './application';

const main: AdminApplication = {
  id: 'app_1',
  slug: 'default',
  name: 'Default',
  role: 'owner',
  default: true,
};
const acme: AdminApplication = { ...main, id: 'app_2', slug: 'acme', name: 'Acme', default: false };

const selfHosted: ConsoleMode = { kind: 'self-hosted' };
const cloud: ConsoleMode = { kind: 'cloud', platformUrl: 'https://platform.example.test/v1' };

const opened = (address: string, mode: ConsoleMode = selfHosted) => {
  const answer = openApplication(address, [main, acme], mode);
  return answer && `/${answer.application.slug}${answer.page}`;
};

describe('openApplication', () => {
  it('opens the application the address names, else the default one', () => {
    expect(opened('/acme/products?page=2')).toBe('/acme/products?page=2');
    expect(opened('/products')).toBe('/default/products');
    expect(opened('/')).toBe('/default/');
    expect(openApplication('/', [], selfHosted)).toBeUndefined();
  });

  it('leaves a sign-in address for the page its next names', () => {
    expect(opened('/sign-in')).toBe('/default/');
    expect(opened('/setup')).toBe('/default/');
    expect(opened('/sign-in?next=%2Facme%2Fproducts')).toBe('/acme/products');
    expect(opened('/sign-in?next=%2Fsign-in')).toBe('/default/');
    expect(opened('/sign-in?next=https%3A%2F%2Fevil.example')).toBe('/default/');
  });

  it('knows the sign-up pages in cloud mode only (#379)', () => {
    expect(opened('/sign-up/verify', cloud)).toBe('/default/');
    expect(opened('/sign-up', cloud)).toBe('/default/');
    expect(opened('/sign-in?next=%2Fsign-up', cloud)).toBe('/default/');
    // Self-hosted, the address names no page of the console: the application's not-found page.
    expect(opened('/sign-up')).toBe('/default/sign-up');
    expect(opened('/sign-in?next=%2Fsign-up')).toBe('/default/sign-up');
  });

  it('knows the first run in self-hosted mode only (#387)', () => {
    // In cloud mode the address names no page: the application's not-found page.
    expect(opened('/setup', cloud)).toBe('/default/setup');
    expect(opened('/sign-in?next=%2Fsetup', cloud)).toBe('/default/setup');
  });
});
