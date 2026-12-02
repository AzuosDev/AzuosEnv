import request from 'supertest';
import { Session, createSession } from './utils/auth-client';
import { TestApp, createTestApp } from './utils/e2e-app';

interface IdBody {
  id: string;
}

const DAY_FROM = '2026-12-02T03:00:00.000Z';
const DAY_TO = '2026-12-03T03:00:00.000Z';

describe('GET /api/v1/workspaces/:wsId/home', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.clearDatabase();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const http = (): request.Agent => request(ctx.httpServer as never);

  const withAuth = (test: request.Test, session: Session): request.Test =>
    test
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('X-Forwarded-For', session.credentials.ip);

  async function setup(): Promise<{ owner: Session; workspace: IdBody }> {
    const owner = await createSession(ctx);
    const workspace = (
      await withAuth(http().post('/api/v1/workspaces'), owner)
        .send({ name: 'Azuos Dev', taskPrefix: 'AZD', timezone: 'UTC' })
        .expect(201)
    ).body as IdBody;

    return { owner, workspace };
  }

  it('devolve numa requisição o que a Home pedia em nove', async () => {
    const { owner, workspace } = await setup();

    const response = await withAuth(http().get(`/api/v1/workspaces/${workspace.id}/home`), owner)
      .query({ from: DAY_FROM, to: DAY_TO, weekFrom: '2026-11-30', weekTo: '2026-12-06' })
      .expect(200);

    expect(Object.keys(response.body).sort()).toEqual([
      'dayEntries',
      'members',
      'myTasks',
      'planner',
      'recent',
      'statuses',
      'workload',
    ]);
    expect(response.body.members.items).toHaveLength(1);
    expect(response.body.planner.from).toBe(DAY_FROM);
    expect(response.body.dayEntries.items).toEqual([]);
    // Quem administra vê a carga da semana; o campo só vem com o recorte.
    expect(response.body.workload).not.toBeNull();
  });

  it('cada campo bate com a rota dedicada', async () => {
    const { owner, workspace } = await setup();
    const base = `/api/v1/workspaces/${workspace.id}`;

    const home = await withAuth(http().get(`${base}/home`), owner)
      .query({ from: DAY_FROM, to: DAY_TO })
      .expect(200);
    const myTasks = await withAuth(http().get(`${base}/my-tasks`), owner).expect(200);
    const recent = await withAuth(http().get(`${base}/me/recent`), owner).expect(200);
    const members = await withAuth(http().get(`${base}/members`), owner).expect(200);

    expect(home.body.myTasks).toEqual(myTasks.body);
    expect(home.body.recent).toEqual(recent.body);
    expect(home.body.members).toEqual(members.body);
    // Sem o recorte da semana a carga não é calculada.
    expect(home.body.workload).toBeNull();
  });

  it('traz os statuses das Lists das minhas tarefas, no lugar de uma consulta por List', async () => {
    const { owner, workspace } = await setup();
    const base = `/api/v1/workspaces/${workspace.id}`;
    const me = await withAuth(http().get('/api/v1/auth/me'), owner).expect(200);
    const space = (
      await withAuth(http().post(`${base}/spaces`), owner)
        .send({ name: 'Clientes' })
        .expect(201)
    ).body as IdBody;
    const list = (
      await withAuth(http().post(`${base}/lists`), owner)
        .send({ spaceId: space.id, name: 'uSolutionsPDV' })
        .expect(201)
    ).body as IdBody;

    await withAuth(http().post(`${base}/lists/${list.id}/tasks`), owner)
      .send({ name: 'Corrigir fechamento de caixa', assigneeIds: [me.body.id] })
      .expect(201);

    const home = await withAuth(http().get(`${base}/home`), owner)
      .query({ from: DAY_FROM, to: DAY_TO })
      .expect(200);
    const statuses = await withAuth(http().get(`${base}/lists/${list.id}/statuses`), owner).expect(
      200,
    );

    expect(home.body.statuses).toHaveLength(1);
    expect(home.body.statuses[0]).toEqual({ listId: list.id, ...statuses.body });
  });

  it('recusa quem não é do workspace', async () => {
    const { workspace } = await setup();
    const outsider = await createSession(ctx);

    const response = await withAuth(http().get(`/api/v1/workspaces/${workspace.id}/home`), outsider)
      .query({ from: DAY_FROM, to: DAY_TO })
      .expect(404);

    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('recusa recorte inválido', async () => {
    const { owner, workspace } = await setup();

    await withAuth(http().get(`/api/v1/workspaces/${workspace.id}/home`), owner)
      .query({ from: 'ontem', to: DAY_TO })
      .expect(400);

    await withAuth(http().get(`/api/v1/workspaces/${workspace.id}/home`), owner)
      .query({ from: DAY_FROM, to: DAY_TO, weekFrom: '30/11/2026', weekTo: '2026-12-06' })
      .expect(400);
  });

  it('membro comum não recebe a carga do time', async () => {
    const { owner, workspace } = await setup();
    const member = await createSession(ctx);
    const invite = await withAuth(http().post(`/api/v1/workspaces/${workspace.id}/invites`), owner)
      .send({ email: member.credentials.email, role: 'member' })
      .expect(201);

    await http()
      .post('/api/v1/invites/accept')
      .set('X-Forwarded-For', member.credentials.ip)
      .send({ token: invite.body.token })
      .expect(200);

    const response = await withAuth(http().get(`/api/v1/workspaces/${workspace.id}/home`), member)
      .query({ from: DAY_FROM, to: DAY_TO, weekFrom: '2026-11-30', weekTo: '2026-12-06' })
      .expect(200);

    expect(response.body.workload).toBeNull();
  });
});
