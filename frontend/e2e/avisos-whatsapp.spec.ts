import { expect, test, type Page } from '@playwright/test';
import {
  adminApi,
  createResource,
  expectNoHorizontalScroll,
  seedWorkspaceId,
  signInContext,
  WIDTHS,
} from './helpers';

/**
 * Avisos da equipe por WhatsApp: o número pessoal e os assuntos em Notificações,
 * e os links diretos que chegam nas mensagens.
 */
let page: Page;
let wsId: string;
let customId: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  wsId = await seedWorkspaceId();

  const session = await adminApi();
  const spaceId = await createResource(session, 'spaces', { name: 'Avisos' });
  const listId = await createResource(session, 'lists', { spaceId, name: 'Avisos' });
  const taskId = await createResource(session, `lists/${listId}/tasks`, { name: 'Tarefa do link' });
  const task = await session.api.get(
    `http://localhost:${process.env.E2E_API_PORT ?? '3100'}/api/v1/workspaces/${wsId}/tasks/${taskId}`,
    { headers: session.headers },
  );

  customId = ((await task.json()) as { customId: string }).customId;
  await session.dispose();

  const context = await browser.newContext();

  await signInContext(context);
  page = await context.newPage();
});

test.afterAll(async () => {
  await page.context().close();
});

test.beforeEach(async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('o número de alerta e os assuntos ficam salvos no perfil', async () => {
  await page.goto(`/w/${wsId}/configuracoes/notificacoes`);

  const card = page.getByRole('region', { name: 'WhatsApp para alertas' });
  const phone = card.getByLabel('Número para alertas');

  await expect(card).toBeVisible();

  // A máscara que a pessoa digita vira E.164 na API.
  await phone.fill('+55 (85) 98888-0001');
  await card.getByRole('switch', { name: 'Menções' }).click();
  await card.getByRole('button', { name: 'Salvar avisos' }).click();
  await expect(page.getByText('Avisos salvos.')).toBeVisible();

  await page.reload();

  await expect(card.getByLabel('Número para alertas')).toHaveValue('+5585988880001');
  await expect(card.getByRole('switch', { name: 'Menções' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(card.getByRole('switch', { name: 'Atendimento' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('número curto demais não deixa salvar', async () => {
  await page.goto(`/w/${wsId}/configuracoes/notificacoes`);

  const card = page.getByRole('region', { name: 'WhatsApp para alertas' });

  await card.getByLabel('Número para alertas').fill('1234');

  await expect(card.getByRole('button', { name: 'Salvar avisos' })).toBeDisabled();
  await expect(card.getByText('Informe o número com país e DDD.')).toBeVisible();
});

test('a aba de notificações não rola para os lados', async () => {
  await page.goto(`/w/${wsId}/configuracoes/notificacoes`);
  await expect(page.getByRole('region', { name: 'WhatsApp para alertas' })).toBeVisible();
  await expectNoHorizontalScroll(page, WIDTHS);
});

test('o link curto da tarefa abre a tarefa no workspace certo', async () => {
  await page.goto(`/t/${customId}`);

  await expect(page).toHaveURL(new RegExp(`/w/${wsId}/t/${customId}$`));
  await expect(page.getByText('Tarefa do link').first()).toBeVisible();
});

test('link de outro workspace cai na tela Sem acesso', async () => {
  await page.goto('/t/ZZZ-999');

  await expect(page.getByRole('heading', { name: 'Sem acesso', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir para meus workspaces' })).toBeVisible();

  await page.goto('/whatsapp/conversas/6b218af8c8e675762e885546');
  await expect(page.getByRole('heading', { name: 'Sem acesso', level: 1 })).toBeVisible();
});
