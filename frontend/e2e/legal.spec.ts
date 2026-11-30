import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, setTheme } from './helpers';

const PAGES = [
  { path: '/privacidade', heading: 'Política de Privacidade' },
  { path: '/termos', heading: 'Termos de Serviço' },
] as const;

test.describe('documentos legais', () => {
  for (const { path, heading } of PAGES) {
    test(`${path} abre sem sessão e não rola para os lados`, async ({ page }) => {
      await page.goto(path);

      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectNoHorizontalScroll(page);

      await setTheme(page, 'light');
      await expectNoHorizontalScroll(page, [360]);
    });
  }

  test('o login leva aos dois documentos', async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('link', { name: 'Privacidade' }).click();
    await expect(page).toHaveURL(/\/privacidade$/);

    await page.getByRole('link', { name: 'Termos de Serviço' }).click();
    await expect(page).toHaveURL(/\/termos$/);
  });
});
