import { describe, expect, it } from 'vitest';
import { en } from './en';
import { he } from './he';
import { translate } from './index';
import { detectLocale, normalizeLocale } from './locales';

describe('language detection', () => {
  it('uses ?lang= from the partner first', () => {
    expect(detectLocale(new URL('https://x.test/?lang=he'), 'en-US,en;q=0.9')).toBe('he');
  });

  it('understands SendMsg and legacy Hebrew codes', () => {
    expect(normalizeLocale('Heb')).toBe('he');
    expect(normalizeLocale('iw')).toBe('he');
    expect(normalizeLocale('he-IL')).toBe('he');
  });

  it('falls back to the browser language, then English', () => {
    expect(detectLocale(new URL('https://x.test/'), 'fr-FR,he;q=0.8')).toBe('he');
    expect(detectLocale(new URL('https://x.test/'), 'fr-FR')).toBe('en');
    expect(detectLocale(new URL('https://x.test/?lang=xx'), null)).toBe('en');
  });
});

describe('translations', () => {
  it('has a Hebrew text for every English one', () => {
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(he[key], key).toBeTruthy();
    }
  });

  it('keeps the same {placeholders} in both languages', () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(',');

    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(placeholders(he[key]), key).toBe(placeholders(en[key]));
    }
  });

  it('fills in values', () => {
    expect(translate('en', 'artifact.progress', { done: 2, total: 5 })).toBe('Step 2 of 5');
    expect(translate('he', 'artifact.progress', { done: 2, total: 5 })).toBe('שלב 2 מתוך 5');
  });
});
