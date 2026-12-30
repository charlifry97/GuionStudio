import { expect, it } from 'vitest';
import { REVIEW_DICT } from '../src/lib/i18nReview';

it('si no se llega al servidor, el aviso sugiere una VPN; en los demás fallos, no', () => {
  for (const lang of ['es', 'en', 'fr', 'pt'] as const) {
    const { errors, someFailed } = REVIEW_DICT[lang].link;
    for (const text of [errors.offline, errors.failed, someFailed]) expect(text).toContain('VPN');
    for (const text of [errors.gone, errors['bad-link'], errors['too-big'], errors.busy, REVIEW_DICT[lang].wifi.noAnswer]) expect(text).not.toContain('VPN');
  }
});
