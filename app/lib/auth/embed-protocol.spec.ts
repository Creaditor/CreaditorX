import { describe, expect, it } from 'vitest';
import { readBrand } from './embed-protocol';

describe('readBrand', () => {
  it('accepts a logo, an optional dark version and a name', () => {
    expect(
      readBrand({
        logo: 'https://panel.sendmsg.co.il/images/logo.png',
        logoDark: 'https://panel.sendmsg.co.il/images/logo-dark.png',
        name: '  SendMsg  ',
      }),
    ).toEqual({
      logo: 'https://panel.sendmsg.co.il/images/logo.png',
      logoDark: 'https://panel.sendmsg.co.il/images/logo-dark.png',
      name: 'SendMsg',
    });
  });

  it('means "use the CreaditorX logo" when there is no usable logo', () => {
    expect(readBrand(undefined)).toBeUndefined();
    expect(readBrand('https://x.test/logo.png')).toBeUndefined();
    expect(readBrand({ name: 'SendMsg' })).toBeUndefined();
    expect(readBrand({ logo: '/relative/logo.png' })).toBeUndefined();
    expect(readBrand({ logo: 42 })).toBeUndefined();
  });

  it('hides the logo when the partner passes logo: false', () => {
    expect(readBrand({ logo: false })).toEqual({ hidden: true });
    expect(readBrand({ logo: false, name: 'SendMsg' })).toEqual({ hidden: true });

    // only the exact value false hides it; other empty values mean "no preference"
    expect(readBrand({ logo: '' })).toBeUndefined();
    expect(readBrand({ logo: null })).toBeUndefined();
  });

  it('refuses addresses that are not web addresses', () => {
    expect(readBrand({ logo: 'javascript:alert(1)' })).toBeUndefined();
    expect(readBrand({ logo: 'data:image/svg+xml,<svg onload=alert(1)>' })).toBeUndefined();
    expect(readBrand({ logo: 'https://x.test/a.png', logoDark: 'javascript:alert(1)' })).toEqual({
      logo: 'https://x.test/a.png',
      logoDark: undefined,
      name: undefined,
    });
  });

  it('keeps names short and ignores ones that are not text', () => {
    expect(readBrand({ logo: 'https://x.test/a.png', name: 'x'.repeat(200) })?.name).toHaveLength(60);
    expect(readBrand({ logo: 'https://x.test/a.png', name: { html: '<b>' } })?.name).toBeUndefined();
  });
});
