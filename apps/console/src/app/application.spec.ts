import { describe, expect, it } from 'vitest';
import type { ConsoleMode } from '@/mode/mode.types';
import type { AdminApplication } from '@/session/session.types';
import { mayNamePage, openApplication } from './application';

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

const after = (next: string, mode: ConsoleMode = selfHosted) =>
  opened(`/sign-in?next=${encodeURIComponent(next)}`, mode);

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
    // As a page to return to, it is not followed (#397).
    expect(opened('/sign-in?next=%2Fsign-up')).toBe('/default/');
  });

  it('knows the first run in self-hosted mode only (#387)', () => {
    // In cloud mode the address names no page: the application's not-found page.
    expect(opened('/setup', cloud)).toBe('/default/setup');
    expect(opened('/sign-in?next=%2Fsetup', cloud)).toBe('/default/');
  });

  describe('the page to return to after sign-in (#397)', () => {
    it('keeps a next that names a page of the mode, with its query and hash', () => {
      for (const mode of [selfHosted, cloud]) {
        expect(after('/products', mode)).toBe('/default/products');
        expect(after('/acme/products/prd_1/prices?page=2#top', mode)).toBe(
          '/acme/products/prd_1/prices?page=2#top',
        );
        expect(after('/acme', mode)).toBe('/acme/');
        expect(after('/', mode)).toBe('/default/');
      }
    });

    it('drops a next that names no page', () => {
      for (const mode of [selfHosted, cloud]) {
        // Seen in production: a page that is no longer a route.
        expect(after('/sign-in/operator', mode)).toBe('/default/');
        expect(after('/acme/sign-in/operator', mode)).toBe('/default/');
        expect(after('/nowhere', mode)).toBe('/default/');
        expect(after('/acme/products/prd_1/nowhere', mode)).toBe('/default/');
        // The pages outside any application are no page to return to.
        for (const outside of ['/sign-in', '/sign-up', '/sign-up/verify', '/new', '/setup']) {
          expect(after(outside, mode), outside).toBe('/default/');
          expect(after(`/acme${outside}`, mode), outside).toBe('/default/');
        }
      }
    });

    it('drops a next that names a page of the other mode', () => {
      // What is about the instance itself exists in self-hosted mode only.
      for (const page of ['/admins/new', '/admins/adm_1', '/account/password']) {
        expect(after(page), page).toBe(`/default${page}`);
        expect(after(page, cloud), page).toBe('/default/');
        expect(after(`/acme${page}`, cloud), page).toBe('/default/');
      }
      expect(after('/admins', cloud)).toBe('/default/admins');
    });

    it("keeps the developer's own account page, a route of an application (#402)", () => {
      expect(after('/acme/account', cloud)).toBe('/acme/account');
      expect(after('/account', cloud)).toBe('/default/account');
      expect(after('/somebody-else/account', cloud)).toBe('/default/');
      // Self-hosted, the address leads on to the password page.
      expect(after('/acme/account')).toBe('/acme/account');
    });

    it('drops a next under an application the person cannot open', () => {
      for (const mode of [selfHosted, cloud]) {
        expect(after('/somebody-else/products', mode)).toBe('/default/');
        expect(after('/somebody-else', mode)).toBe('/default/');
      }
    });

    it('never follows a next that is not a path of this console', () => {
      const elsewhere = [
        'https://evil.example',
        'https://evil.example/products',
        'http://evil.example/products',
        'HTTPS://evil.example/products',
        '//evil.example',
        '//evil.example/products',
        '///evil.example/products',
        '/\\evil.example',
        '/\\evil.example/products',
        '\\\\evil.example/products',
        '\\/evil.example/products',
        '/\\/evil.example/products',
        '/products\\..\\..\\evil.example',
        '/\t/evil.example/products',
        '/\n/evil.example/products',
        '\t//evil.example/products',
        ' //evil.example/products',
        ' /products',
        '/%09/evil.example/products',
        '/%5Cevil.example/products',
        '/%2F%2Fevil.example/products',
        '/./\\evil.example',
        '/.//evil.example/products',
        '/products/..//evil.example/products',
        'javascript:alert(1)',
        'javascript://evil.example/%0aalert(1)',
        'data:text/html,hello',
        'evil.example/products',
        'products',
        '@evil.example/products',
        '/@evil.example/products',
        'https:/evil.example/products',
        'https:evil.example/products',
        '',
      ];
      for (const mode of [selfHosted, cloud]) {
        for (const next of elsewhere) {
          expect(after(next, mode), JSON.stringify(next)).toBe('/default/');
        }
      }
    });

    it('rewrites a kept next as a path, never as it was written', () => {
      // Dot segments are resolved before the page is looked for.
      expect(after('/nowhere/../products')).toBe('/default/products');
      expect(after('/acme/../products')).toBe('/default/products');
    });
  });

  describe('mayNamePage, signed out', () => {
    it('keeps an address that names a page, alone or under a slug', () => {
      for (const mode of [selfHosted, cloud]) {
        expect(mayNamePage(mode, '/products')).toBe(true);
        expect(mayNamePage(mode, '/acme/products')).toBe(true);
        expect(mayNamePage(mode, '/acme')).toBe(true);
        expect(mayNamePage(mode, '/sign-in/operator')).toBe(false);
        expect(mayNamePage(mode, '/acme/nowhere')).toBe(false);
        expect(mayNamePage(mode, '/a/b/c/d/e/f')).toBe(false);
      }
      expect(mayNamePage(selfHosted, '/acme/account/password')).toBe(true);
      expect(mayNamePage(cloud, '/acme/account/password')).toBe(false);
    });
  });

  it('opens the application last opened at the root, while the person still has it (#460)', () => {
    const mode = selfHosted;
    expect(openApplication('/', [main, acme], mode, 'app_2')?.application.slug).toBe('acme');
    expect(openApplication('/products', [main, acme], mode, 'app_2')?.page).toBe('/products');
    // An address naming an application keeps it; one no longer administered falls back.
    expect(openApplication('/default/', [main, acme], mode, 'app_2')?.application.slug).toBe(
      'default',
    );
    expect(openApplication('/', [main, acme], mode, 'app_gone')?.application.slug).toBe('default');
  });
});
