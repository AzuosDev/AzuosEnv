import { expect, test, type Page } from '@playwright/test';
import {
  API_URL,
  adminApi,
  createResource,
  expectNoHorizontalScroll,
  signInContext,
  type AdminApi,
} from './helpers';

/** Uma sessão e um Space próprios: a Home do seed não é mexida pelos outros. */
test.describe.configure({ mode: 'serial' });

const stamp = String(Date.now()).slice(-6);
const SPACE = `F22 Home ${stamp}`;
const LIST = `Dia ${stamp}`;
const TODAY = `Fechar o inventário ${stamp}`;
const DONE_BY_HOME = `Concluir pela Home ${stamp}`;
const MEETING = `Alinhamento ${stamp}`;

let page: Page;
let session: AdminApi;
let wsId: string;
let listId: string;

interface TaskBody {
  id: string;
  customId: string;
  name: string;
}

/** Hoje às HH:00 locais, em UTC ISO — é assim que a API recebe prazo e agenda. */
function todayAt(hour: number): string {
  const now = new Date();

  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).toISOString();
}

async function createTask(name: string, data: Record<string, unknown>): Promise<TaskBody> {
  const response = await session.api.post(`${API_URL}/workspaces/${wsId}/lists/${listId}/tasks`, {
    headers: session.headers,
    data: { name, ...data },
  });

  expect(response.ok(), `criação da tarefa ${name}`).toBeTruthy();

  return (await response.json()) as TaskBody;
}

/** Id da própria conta do seed; a Home só mostra o que é dela. */
async function seedUserId(): Promise<string> {
  const response = await session.api.get(`${API_URL}/workspaces/${wsId}/members`, {
    headers: session.headers,
  });

  expect(response.ok(), 'listagem de membros').toBeTruthy();

  const { items } = (await response.json()) as {
    items: { userId: { id: string; email: string } }[];
  };

  return items.find((item) => item.userId.email === 'admin@azuos.dev')?.userId.id ?? '';
}

test.beforeAll(async ({ browser }) => {
  session = await adminApi();
  wsId = session.wsId;

  const spaceId = await createResource(session, 'spaces', {
    name: SPACE,
    statusTemplate: 'simples',
  });

  listId = await createResource(session, 'lists', { spaceId, name: LIST });

  const me = await seedUserId();
  // Daqui a uma hora cai no "hoje" do fuso do perfil em qualquer máquina.
  const dueAt = new Date(Date.now() + 60 * 60_000).toISOString();

  await createTask(TODAY, { assigneeIds: [me], dueAt, dueHasTime: true });
  await createTask(DONE_BY_HOME, { assigneeIds: [me], dueAt, dueHasTime: true });

  await createResource(session, 'calendar/events', {
    title: MEETING,
    start: todayAt(10),
    end: todayAt(11),
  });

  const context = await browser.newContext();

  await signInContext(context);
  page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test.afterAll(async () => {
  await page.context().close();
  await session.dispose();
});

test('a Home abre com a saudação, a régua do dia e o que é de hoje', async () => {
  await page.goto(`/w/${wsId}`);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^(Bom dia|Boa tarde|Boa noite),/,
    { timeout: 20_000 },
  );

  await expect(page.getByRole('heading', { name: 'Linha do dia', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hoje', level: 2 })).toBeVisible();

  // O compromisso de hoje entra na régua e na lista da agenda.
  await expect(page.getByRole('link', { name: new RegExp(MEETING) }).first()).toBeVisible({
    timeout: 25_000,
  });

  // A tarefa aparece duas vezes: como losango de prazo na régua e como linha
  // do "Hoje". A linha é a do nome exato.
  await expect(page.getByRole('link', { name: TODAY, exact: true })).toBeVisible({
    timeout: 25_000,
  });
});

test('concluir pela Home tira a tarefa do dia', async () => {
  await page.goto(`/w/${wsId}`);

  const row = page.getByRole('link', { name: DONE_BY_HOME, exact: true });

  await expect(row).toBeVisible({ timeout: 25_000 });

  await page.getByRole('button', { name: new RegExp(`Concluir .* ${DONE_BY_HOME}$`) }).click();

  await expect(row).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText('Tarefa concluída.')).toBeVisible({ timeout: 15_000 });
});

test('a Home não rola para os lados em 360, 768 e 1280', async () => {
  await page.goto(`/w/${wsId}`);
  await expect(page.getByRole('heading', { name: 'Linha do dia', level: 2 })).toBeVisible({
    timeout: 20_000,
  });

  await expectNoHorizontalScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });
});
