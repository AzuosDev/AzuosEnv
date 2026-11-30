import { expect, test } from '@playwright/test';
import { adminApi, expectNoHorizontalScroll, signInContext, type AdminApi } from './helpers';

let session: AdminApi;

test.beforeAll(async () => {
  session = await adminApi();
});

test.afterAll(async () => {
  await session.dispose();
});

test('o aviso de sem conexão aparece e some com a rede', async ({ browser }) => {
  const context = await browser.newContext();

  await signInContext(context);

  const page = await context.newPage();
  const warning = page.getByText('Você está sem conexão.', { exact: false });

  await page.goto(`/w/${session.wsId}`);
  await expect(page.locator('#conteudo')).toBeVisible();
  await expect(warning).toBeHidden();

  await context.setOffline(true);
  await expect(warning).toBeVisible();

  await context.setOffline(false);
  await expect(warning).toBeHidden();

  await context.close();
});

test('falha de rede na rota cai no error boundary com "Tentar de novo"', async ({ browser }) => {
  const context = await browser.newContext();

  await signInContext(context);

  const page = await context.newPage();

  // A rota de auditoria carrega os membros no loader; derrubar a chamada
  // derruba a rota, não o app.
  await page.route('**/api/v1/workspaces/*/members**', (route) => route.abort('failed'));
  await page.goto(`/w/${session.wsId}/configuracoes/auditoria`);

  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();

  await page.unroute('**/api/v1/workspaces/*/members**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();

  await expect(page.getByRole('heading', { name: 'Ações' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeHidden();

  await context.close();
});

test('sessão expirada: a API nega o refresh e o login avisa', async ({ browser }) => {
  const context = await browser.newContext();

  await signInContext(context);

  const page = await context.newPage();

  await page.goto(`/w/${session.wsId}/configuracoes/perfil`);
  await expect(page.locator('#conteudo')).toBeVisible();

  const unauthorized = {
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Sessão expirada.' }),
  };

  await page.route('**/api/v1/auth/refresh', (route) => route.fulfill(unauthorized));
  await page.route('**/api/v1/workspaces/*/members**', (route) => route.fulfill(unauthorized));

  await page.getByRole('link', { name: 'Pessoas' }).click();

  await page.waitForURL(/\/login/);
  await expect(page.getByRole('alert')).toContainText('Sua sessão expirou');

  await context.close();
});

test('a página offline do Service Worker é amigável nas três larguras', async ({ page }) => {
  await page.goto('/offline.html');

  await expect(page.getByRole('heading', { name: 'Você está sem conexão' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test('os ícones e a página offline são servidos', async ({ request }) => {
  for (const path of [
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-maskable-512.png',
    '/icons/icon.svg',
    '/favicon.svg',
    '/offline.html',
  ]) {
    const response = await request.get(path);

    expect(response.status(), path).toBe(200);
  }
});

test('instalar o app: passo a passo sem convite e botão com o convite do navegador', async ({
  browser,
}) => {
  const context = await browser.newContext();

  await signInContext(context);

  const page = await context.newPage();

  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`/w/${session.wsId}/configuracoes/preferencias`);

  const card = page.getByRole('region', { name: 'Instalar o app' });

  // Sem beforeinstallprompt (o caso do iPhone e do Safari) a tela ensina o
  // caminho do navegador em vez de prometer um botão que não existe.
  await expect(card).toBeVisible();
  await expect(card.getByRole('listitem').first()).toBeVisible();
  await expect(card.getByRole('button', { name: 'Instalar o app' })).toBeHidden();
  await expectNoHorizontalScroll(page);

  // O menu da conta leva ao mesmo convite, em qualquer tela.
  await page.getByRole('button', { name: 'Conta' }).click();
  await page.getByRole('menuitem', { name: 'Instalar o app' }).click();
  await expect(page.getByRole('dialog')).toContainText('Instalar o Azuos Env');
  await page.getByRole('button', { name: 'Entendi' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // Navegador que oferece o convite nativo: um botão instala.
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });

    Object.assign(event, {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });

  const install = card.getByRole('button', { name: 'Instalar o app' });

  await expect(install).toBeVisible();
  await install.click();
  await expect(page.getByText('Azuos Env instalado.', { exact: false })).toBeVisible();

  // Convite gasto: a tela volta ao passo a passo, sem botão morto.
  await expect(card.getByRole('button', { name: 'Instalar o app' })).toBeHidden();

  await context.close();
});
