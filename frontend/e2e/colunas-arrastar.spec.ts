import { expect, test, type Locator, type Page } from '@playwright/test';
import { adminApi, createResource, signInContext, type AdminApi } from './helpers';

/**
 * Editor de colunas do Quadro: a List herda os statuses do Space e, mesmo
 * assim, o arrasto funciona — dentro do grupo e de um grupo para outro.
 */
test.describe.configure({ mode: 'serial' });

const stamp = String(Date.now()).slice(-6);
const SPACE = `F6 Colunas ${stamp}`;
const LIST = `Quadro ${stamp}`;

let page: Page;
let session: AdminApi;
let wsId: string;
let listId: string;

test.beforeAll(async ({ browser }) => {
  session = await adminApi();
  wsId = session.wsId;

  const spaceId = await createResource(session, 'spaces', {
    name: SPACE,
    statusTemplate: 'dev',
  });

  listId = await createResource(session, 'lists', { spaceId, name: LIST });

  const context = await browser.newContext();

  await signInContext(context);
  page = await context.newPage();
});

test.afterAll(async () => {
  await page.context().close();
  await session.dispose();
});

function columnNames(): Promise<string[]> {
  return page
    .getByRole('textbox', { name: 'Nome do status' })
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
}

function groupSection(group: string): Locator {
  return page.locator('section', {
    has: page.getByRole('heading', { name: group, exact: true }),
  });
}

function groupNames(group: string): Promise<string[]> {
  return groupSection(group)
    .getByRole('textbox', { name: 'Nome do status' })
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
}

async function openColumnsDialog(): Promise<void> {
  await page.goto(`/w/${wsId}/l/${listId}`);
  await expect(page.getByRole('heading', { level: 1, name: LIST })).toBeVisible();
  await page.getByRole('button', { name: /^Quadro/ }).click();
  await page.getByRole('button', { name: 'Opções da coluna Em andamento' }).first().click();
  await page.getByRole('menuitem', { name: 'Editar status' }).click();
  await expect(page.getByRole('heading', { name: /Colunas do Quadro/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reordenar Teste' })).toBeVisible();
}

async function dragTo(grip: string, target: Locator): Promise<void> {
  const handle = page.getByRole('button', { name: grip });
  const from = await handle.boundingBox();
  // O alvo é medido antes: o arrasto desloca as linhas e moveria a mira.
  const to = await target.boundingBox();

  expect(from, `posição da alça de ${grip}`).toBeTruthy();
  expect(to, 'posição do alvo').toBeTruthy();

  await page.mouse.move((from?.x ?? 0) + 5, (from?.y ?? 0) + 5);
  await page.mouse.down();
  await page.mouse.move((from?.x ?? 0) + 5, (from?.y ?? 0) + 20, { steps: 5 });
  await page.mouse.move((to?.x ?? 0) + (to?.width ?? 0) / 2, (to?.y ?? 0) + (to?.height ?? 0) / 2, {
    steps: 10,
  });
  await page.mouse.up();
}

test('arrasta a coluna dentro do grupo mesmo herdando e a ordem nova resiste ao recarregar', async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openColumnsDialog();

  const before = await columnNames();

  await dragTo('Reordenar Em andamento', page.getByRole('button', { name: 'Reordenar Teste' }));

  // O ponto exato do drop é do dnd-kit; o que importa é que a coluna saiu do
  // começo do grupo sem levar nem perder ninguém.
  const after = await columnNames();

  expect(after).not.toEqual(before);
  expect([...after].sort()).toEqual([...before].sort());
  expect(after.indexOf('Em andamento')).toBeGreaterThan(after.indexOf('Code review'));

  await page.getByRole('button', { name: 'Aplicar alterações' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await openColumnsDialog();
  expect(await columnNames()).toEqual(after);
});

test('arrasta a coluna para um grupo vazio', async () => {
  await openColumnsDialog();

  const empty = groupSection('Fechado').locator('ul');

  // O diálogo rola: medir o grupo fora da vista deixaria o drop fora da tela.
  await empty.scrollIntoViewIfNeeded();
  await dragTo('Reordenar Bloqueado', empty);

  expect(await groupNames('Fechado')).toEqual(['Bloqueado']);
  expect(await groupNames('Ativo')).not.toContain('Bloqueado');

  await page.getByRole('button', { name: 'Aplicar alterações' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await openColumnsDialog();
  expect(await groupNames('Fechado')).toEqual(['Bloqueado']);
});
