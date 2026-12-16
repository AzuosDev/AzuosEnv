import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import request from 'supertest';
import { SecretsService } from '../src/modules/secrets/secrets.service';
import { WaAlert } from '../src/modules/wa-alerts/schemas/wa-alert.schema';
import { WaAlertsService } from '../src/modules/wa-alerts/wa-alerts.service';
import { EvolutionProvider } from '../src/modules/whatsapp/providers/evolution.provider';
import { WaInstanceStatus, WaOutbound } from '../src/modules/whatsapp/providers/whatsapp.provider';
import { WaConnection } from '../src/modules/whatsapp/schemas/wa-connection.schema';
import { WaConversation } from '../src/modules/whatsapp/schemas/wa-conversation.schema';
import { WhatsappWebhookService } from '../src/modules/whatsapp/whatsapp-webhook.service';
import { Session, createSession } from './utils/auth-client';
import { TestApp, createTestApp } from './utils/e2e-app';

interface IdBody {
  id: string;
}

interface MemberFixture {
  session: Session;
  userId: string;
}

interface Fixture {
  owner: Session;
  ownerId: string;
  agent: MemberFixture;
  workspace: IdBody;
  space: IdBody;
  list: IdBody;
  webhookUrl: string;
}

const BASE_URL = 'https://evolution.azuos.invalid';
const API_KEY = 'chave-da-evolution';
const INSTANCE = 'azuos-atendimento';
const CONTACT = '5531999990000';
const CONTACT_JID = `${CONTACT}@s.whatsapp.net`;

/** Número de alerta de cada pessoa da equipe. */
const OWNER_PHONE = '+5585988880001';
const AGENT_PHONE = '+5585988880002';

const CRON_SECRET = 'test-cron-secret';

const instanceStatus: WaInstanceStatus = {
  state: 'open',
  qrCode: null,
  displayPhone: CONTACT,
  verifiedName: 'Azuos Dev',
};

/** Evolution falsa: guarda o que saiu e pode ser quebrada de propósito. */
const fakeEvolution = {
  sent: [] as WaOutbound[],
  /** Ids emitidos, sempre crescendo: limpar `sent` não pode repetir um id. */
  issued: 0,
  /** Quantas das próximas chamadas de envio devem falhar. */
  failures: 0,
  send: (_credentials: unknown, message: WaOutbound): Promise<string> => {
    if (fakeEvolution.failures > 0) {
      fakeEvolution.failures -= 1;

      return Promise.reject(new Error('Evolution fora do ar'));
    }

    fakeEvolution.sent.push(message);
    fakeEvolution.issued += 1;

    return Promise.resolve(`EVO.OUT.${String(fakeEvolution.issued)}`);
  },
  inboundMedia: () => Promise.resolve(null),
  markRead: (): Promise<void> => Promise.resolve(),
  templates: () => Promise.resolve([]),
  phoneInfo: () =>
    Promise.resolve({ displayPhone: CONTACT, verifiedName: 'Azuos Dev', qualityRating: '' }),
  instanceExists: (): Promise<boolean> => Promise.resolve(false),
  setWebhook: (): Promise<void> => Promise.resolve(),
  createInstance: (): Promise<WaInstanceStatus> => Promise.resolve(instanceStatus),
  connect: (): Promise<WaInstanceStatus> => Promise.resolve(instanceStatus),
  state: (): Promise<WaInstanceStatus> => Promise.resolve(instanceStatus),
  disconnect: (): Promise<void> => Promise.resolve(),
  restart: (): Promise<WaInstanceStatus> => Promise.resolve(instanceStatus),
  existingNumbers: (_credentials: unknown, waIds: string[]): Promise<string[]> =>
    Promise.resolve(waIds),
};

describe('Avisos da equipe por WhatsApp', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp({ overrides: [{ token: EvolutionProvider, value: fakeEvolution }] });
  });

  beforeEach(() => {
    fakeEvolution.sent = [];
    fakeEvolution.failures = 0;
  });

  afterEach(async () => {
    await ctx.app.get(WaAlertsService).settle();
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

  const alerts = (): WaAlertsService => ctx.app.get(WaAlertsService);

  const outbox = (): Model<WaAlert> => ctx.app.get<Model<WaAlert>>(getModelToken(WaAlert.name));

  const conversations = (): Model<WaConversation> =>
    ctx.app.get<Model<WaConversation>>(getModelToken(WaConversation.name));

  /** Os ouvintes rodam depois da resposta; o envio é esperado até assentar. */
  async function waitForSent(count: number): Promise<WaOutbound[]> {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      await alerts().settle();

      if (fakeEvolution.sent.length >= count) {
        return fakeEvolution.sent;
      }

      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    return fakeEvolution.sent;
  }

  /** Dá tempo de um aviso aparecer e confirma que nenhum apareceu. */
  async function expectNoNewAlert(before: number): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await alerts().settle();
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    expect(fakeEvolution.sent).toHaveLength(before);
  }

  async function webhookUrlOf(): Promise<string> {
    const model = ctx.app.get<Model<WaConnection>>(getModelToken(WaConnection.name));
    const connection = await model.findOne({}).select('+webhookSecret').exec();

    if (!connection) {
      throw new Error('conexão não encontrada');
    }

    const secret = ctx.app.get(SecretsService).tryDecrypt(connection.webhookSecret);

    return `/api/v1/integrations/whatsapp/evolution/${String(connection._id)}/${String(secret)}`;
  }

  async function addMember(
    workspace: IdBody,
    owner: Session,
    role: 'admin' | 'member',
  ): Promise<MemberFixture> {
    const session = await createSession(ctx);
    const invite = await withAuth(http().post(`/api/v1/workspaces/${workspace.id}/invites`), owner)
      .send({ email: session.credentials.email, role })
      .expect(201);
    const accepted = await http()
      .post('/api/v1/invites/accept')
      .set('X-Forwarded-For', session.credentials.ip)
      .send({ token: invite.body.token })
      .expect(200);

    return { session, userId: accepted.body.member.userId as string };
  }

  /** Workspace com conexão pareada, um atendente e os dois números de alerta. */
  async function setup(): Promise<Fixture> {
    const owner = await createSession(ctx);
    const ownerId = (await withAuth(http().get('/api/v1/auth/me'), owner).expect(200)).body
      .id as string;
    const workspace = (
      await withAuth(http().post('/api/v1/workspaces'), owner)
        .send({ name: 'Azuos Dev', taskPrefix: 'AZD', timezone: 'America/Fortaleza' })
        .expect(201)
    ).body as IdBody;
    const space = (
      await withAuth(http().post(`/api/v1/workspaces/${workspace.id}/spaces`), owner)
        .send({ name: 'Comercial' })
        .expect(201)
    ).body as IdBody;
    const list = (
      await withAuth(http().post(`/api/v1/workspaces/${workspace.id}/lists`), owner)
        .send({ spaceId: space.id, name: 'Atendimento' })
        .expect(201)
    ).body as IdBody;

    await withAuth(http().put(`/api/v1/workspaces/${workspace.id}/whatsapp/connection`), owner)
      .send({ provider: 'evolution', baseUrl: BASE_URL, apiKey: API_KEY, instanceName: INSTANCE })
      .expect(200);

    const agent = await addMember(workspace, owner, 'member');

    await withAuth(
      http().put(`/api/v1/workspaces/${workspace.id}/whatsapp/access/${agent.userId}`),
      owner,
    )
      .send({ level: 'atendente' })
      .expect(200);

    await withAuth(http().patch('/api/v1/users/me'), owner)
      .send({ whatsappAlertPhone: OWNER_PHONE })
      .expect(200);
    await withAuth(http().patch('/api/v1/users/me'), agent.session)
      .send({ whatsappAlertPhone: AGENT_PHONE })
      .expect(200);

    return { owner, ownerId, agent, workspace, space, list, webhookUrl: await webhookUrlOf() };
  }

  /** Entrega uma mensagem da Evolution e espera a fila do webhook. */
  async function deliver(fixture: Fixture, id: string, text: string, from = CONTACT_JID) {
    const response = await http()
      .post(fixture.webhookUrl)
      .set('X-Forwarded-For', '10.96.0.1')
      .set('content-type', 'application/json')
      .send({
        event: 'messages.upsert',
        instance: INSTANCE,
        data: {
          key: { remoteJid: from, id, fromMe: false },
          pushName: 'Ana Cliente',
          messageTimestamp: Math.floor(Date.now() / 1000),
          message: { conversation: text },
        },
      })
      .expect(200);

    await ctx.app.get(WhatsappWebhookService).settle();

    return response;
  }

  async function conversationIdOf(): Promise<string> {
    const conversation = await conversations().findOne({}).exec();

    if (!conversation) {
      throw new Error('conversa não encontrada');
    }

    return String(conversation._id);
  }

  function createTask(fixture: Fixture, session: Session, body: Record<string, unknown>) {
    return withAuth(
      http().post(`/api/v1/workspaces/${fixture.workspace.id}/lists/${fixture.list.id}/tasks`),
      session,
    ).send(body);
  }

  describe('configuração', () => {
    it('grava o número de alerta e os toggles no perfil', async () => {
      const owner = await createSession(ctx);
      const body = (
        await withAuth(http().patch('/api/v1/users/me'), owner)
          .send({
            whatsappAlertPhone: OWNER_PHONE,
            whatsappAlerts: { mentions: false },
          })
          .expect(200)
      ).body as { whatsappAlertPhone: string; whatsappAlerts: Record<string, boolean> };

      // O número vai para o banco só com dígitos; os toggles não citados ficam.
      expect(body.whatsappAlertPhone).toBe('5585988880001');
      expect(body.whatsappAlerts).toEqual({
        attendance: true,
        assigned: true,
        mentions: false,
        dueDates: true,
      });
    });

    it('recusa número fora do E.164', async () => {
      const owner = await createSession(ctx);

      await withAuth(http().patch('/api/v1/users/me'), owner)
        .send({ whatsappAlertPhone: '0 1234' })
        .expect(400);
    });

    it('aceita string vazia para desligar os avisos', async () => {
      const owner = await createSession(ctx);

      await withAuth(http().patch('/api/v1/users/me'), owner)
        .send({ whatsappAlertPhone: OWNER_PHONE })
        .expect(200);

      const body = (
        await withAuth(http().patch('/api/v1/users/me'), owner)
          .send({ whatsappAlertPhone: '' })
          .expect(200)
      ).body as { whatsappAlertPhone: string };

      expect(body.whatsappAlertPhone).toBe('');
    });

    it('o gestor lê e grava os toggles de atendimento da equipe', async () => {
      const fixture = await setup();
      const url = `/api/v1/workspaces/${fixture.workspace.id}/whatsapp/team-alerts`;
      const current = (await withAuth(http().get(url), fixture.owner).expect(200)).body as Record<
        string,
        unknown
      >;

      expect(current).toMatchObject({
        newConversation: true,
        transfer: true,
        awaitingReply: true,
        cooldownMinutes: 10,
      });

      const saved = (
        await withAuth(http().put(url), fixture.owner)
          .send({ awaitingReply: false, cooldownMinutes: 30 })
          .expect(200)
      ).body as Record<string, unknown>;

      expect(saved).toMatchObject({
        newConversation: true,
        awaitingReply: false,
        cooldownMinutes: 30,
      });
    });

    it('atendente não mexe nos toggles da equipe', async () => {
      const fixture = await setup();

      await withAuth(
        http().get(`/api/v1/workspaces/${fixture.workspace.id}/whatsapp/team-alerts`),
        fixture.agent.session,
      ).expect(403);
    });

    it('recusa cooldown fora da faixa', async () => {
      const fixture = await setup();

      await withAuth(
        http().put(`/api/v1/workspaces/${fixture.workspace.id}/whatsapp/team-alerts`),
        fixture.owner,
      )
        .send({ cooldownMinutes: -1 })
        .expect(400);
    });
  });

  describe('atendimento', () => {
    it('avisa a fila quando uma conversa nova entra', async () => {
      const fixture = await setup();

      await deliver(fixture, 'MSG-NOVA', 'Bom dia, quero um orçamento');

      const sent = await waitForSent(2);

      // Sem atendente atribuído: todo mundo que alcança a Central é avisado.
      expect(sent.map((message) => message.to).sort()).toEqual(['5585988880001', '5585988880002']);
      expect(sent[0].text).toContain('🔔 *Nova conversa*');
      expect(sent[0].text).toContain('👤 Ana Cliente (+5531999990000)');
      expect(sent[0].text).toContain('💬 "Bom dia, quero um orçamento"');
      expect(sent[0].text).toContain(`/whatsapp/conversas/${await conversationIdOf()}`);
    });

    it('a transferência avisa quem recebeu a conversa', async () => {
      const fixture = await setup();

      await deliver(fixture, 'MSG-1', 'oi');
      await waitForSent(2);
      fakeEvolution.sent = [];

      const conversationId = await conversationIdOf();

      await withAuth(
        http().post(
          `/api/v1/workspaces/${fixture.workspace.id}/whatsapp/conversations/${conversationId}/assign`,
        ),
        fixture.owner,
      )
        .send({ assigneeId: fixture.agent.userId })
        .expect(201);

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
      expect(sent[0].text).toContain('🔔 *Conversa transferida para você*');
      expect(sent[0].text).toContain(`/whatsapp/conversas/${conversationId}`);
    });

    it('o bot que larga a conversa na fila avisa a equipe toda', async () => {
      const fixture = await setup();
      const botUrl = `/api/v1/workspaces/${fixture.workspace.id}/whatsapp/bot`;

      await withAuth(http().put(botUrl), fixture.owner)
        .send({
          enabled: true,
          welcomeMessage: 'Oi! Aqui é da Azuos Dev.',
          handoffMessage: 'Já passei para a equipe.',
        })
        .expect(200);
      await withAuth(http().post(`${botUrl}/rules`), fixture.owner)
        .send({
          name: 'Falar com a equipe',
          trigger: { kind: 'contains', value: 'atendente' },
          reply: { kind: 'none' },
          actions: [{ kind: 'transferToHuman' }],
        })
        .expect(201);

      // A conversa nasce com o bot: o aviso de conversa nova sai e some da fila.
      await deliver(fixture, 'MSG-1', 'oi');
      await waitForSent(2);
      fakeEvolution.sent = [];

      await deliver(fixture, 'MSG-2', 'quero falar com um atendente');

      // Três saídas: a resposta do bot ao cliente e um aviso por pessoa.
      const sent = await waitForSent(3);
      const alerts = sent.filter((message) => (message.text ?? '').includes('🔔'));

      expect(alerts.map((message) => message.to).sort()).toEqual([
        '5585988880001',
        '5585988880002',
      ]);
      expect(alerts[0].text).toContain('🔔 *Conversa transferida para a equipe*');
      expect(alerts[0].text).toContain(`/whatsapp/conversas/${await conversationIdOf()}`);
    });

    it('o cooldown segura o aviso de cliente aguardando', async () => {
      const fixture = await setup();

      await deliver(fixture, 'MSG-1', 'oi');
      await waitForSent(2);

      const conversationId = await conversationIdOf();

      await withAuth(
        http().post(
          `/api/v1/workspaces/${fixture.workspace.id}/whatsapp/conversations/${conversationId}/assign`,
        ),
        fixture.owner,
      )
        .send({ assigneeId: fixture.agent.userId })
        .expect(201);
      await waitForSent(3);
      fakeEvolution.sent = [];

      // Dentro da janela de 10 min o segundo recado não acorda ninguém.
      await deliver(fixture, 'MSG-2', 'alguém aí?');
      await expectNoNewAlert(0);

      // Fora da janela, o mesmo recado avisa o atendente.
      // createdAt é imutável no Mongoose: para recuar a janela vale a coleção crua.
      await outbox().collection.updateMany(
        { conversationId: new Types.ObjectId(conversationId) },
        { $set: { createdAt: new Date(Date.now() - 60 * 60_000) } },
      );
      await deliver(fixture, 'MSG-3', 'preciso de uma resposta');

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
      expect(sent[0].text).toContain('🔔 *Cliente aguardando resposta*');
      expect(sent[0].text).toContain('💬 "preciso de uma resposta"');
    });

    it('o toggle desligado cala o aviso de conversa nova', async () => {
      const fixture = await setup();

      await withAuth(
        http().put(`/api/v1/workspaces/${fixture.workspace.id}/whatsapp/team-alerts`),
        fixture.owner,
      )
        .send({ newConversation: false })
        .expect(200);

      await deliver(fixture, 'MSG-MUDA', 'oi');
      await expectNoNewAlert(0);
    });

    it('quem desliga Atendimento no perfil não recebe', async () => {
      const fixture = await setup();

      await withAuth(http().patch('/api/v1/users/me'), fixture.owner)
        .send({ whatsappAlerts: { attendance: false } })
        .expect(200);

      await deliver(fixture, 'MSG-SO-UM', 'oi');

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
    });
  });

  describe('anti-laço', () => {
    it('mensagem de um número de alerta da equipe não vira conversa', async () => {
      const fixture = await setup();

      await deliver(fixture, 'MSG-EQUIPE', 'recebido', '5585988880002@s.whatsapp.net');
      await expectNoNewAlert(0);

      expect(await conversations().countDocuments({}).exec()).toBe(0);
      expect(await outbox().countDocuments({}).exec()).toBe(0);
    });
  });

  describe('tarefas', () => {
    it('a atribuição avisa o responsável e não quem atribuiu', async () => {
      const fixture = await setup();

      await createTask(fixture, fixture.owner, {
        name: 'Subir a Evolution',
        assigneeIds: [fixture.agent.userId, fixture.ownerId],
        dueAt: '2026-12-20T00:00:00.000Z',
      }).expect(201);

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
      expect(sent[0].text).toContain('📌 *Nova tarefa para você*');
      expect(sent[0].text).toContain('· Subir a Evolution');
      expect(sent[0].text).toContain('📁 Atendimento');
      expect(sent[0].text).toContain('📅 19/12/2026');
      expect(sent[0].text).toMatch(/👉 http:\/\/localhost:5173\/t\/AZD-\d+$/);
    });

    it('a tarefa sem prazo avisa mesmo assim', async () => {
      const fixture = await setup();

      await createTask(fixture, fixture.owner, {
        name: 'Revisar o bot',
        assigneeIds: [fixture.agent.userId],
      }).expect(201);

      const sent = await waitForSent(1);

      expect(sent[0].text).toContain('📅 sem prazo');
    });

    it('a menção em comentário avisa quem foi citado', async () => {
      const fixture = await setup();
      const task = (
        await createTask(fixture, fixture.owner, { name: 'Ajustar o webhook' }).expect(201)
      ).body as { id: string };

      await withAuth(
        http().post(`/api/v1/workspaces/${fixture.workspace.id}/tasks/${task.id}/comments`),
        fixture.owner,
      )
        .send({
          bodyText: 'dá uma olhada aqui, por favor',
          body: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'mention', attrs: { id: fixture.agent.userId } }],
              },
            ],
          },
        })
        .expect(201);

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
      expect(sent[0].text).toContain('mencionou você*');
      expect(sent[0].text).toContain('"dá uma olhada aqui, por favor"');
    });

    it('quem desliga Tarefas atribuídas no perfil não recebe', async () => {
      const fixture = await setup();

      await withAuth(http().patch('/api/v1/users/me'), fixture.agent.session)
        .send({ whatsappAlerts: { assigned: false } })
        .expect(200);

      await createTask(fixture, fixture.owner, {
        name: 'Nada a ver',
        assigneeIds: [fixture.agent.userId],
      }).expect(201);

      await expectNoNewAlert(0);
    });
  });

  describe('resumo diário de prazos', () => {
    const digestUrl = '/api/v1/internal/notifications/daily-digest';

    it('junta o que vence hoje e o que está atrasado em uma mensagem só', async () => {
      const fixture = await setup();

      // Atrasada, vence hoje e vence depois: só as duas primeiras entram.
      await createTask(fixture, fixture.owner, {
        name: 'Atrasada',
        assigneeIds: [fixture.agent.userId],
        dueAt: '2020-01-10T00:00:00.000Z',
      }).expect(201);
      await createTask(fixture, fixture.owner, {
        name: 'Vence hoje',
        assigneeIds: [fixture.agent.userId],
        dueAt: new Date().toISOString(),
      }).expect(201);
      await createTask(fixture, fixture.owner, {
        name: 'Semana que vem',
        assigneeIds: [fixture.agent.userId],
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
      }).expect(201);

      await waitForSent(3);
      fakeEvolution.sent = [];

      const body = (await http().post(digestUrl).set('x-cron-secret', CRON_SECRET).expect(201))
        .body as { queued: number; sent: number };

      expect(body.queued).toBe(1);

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('5585988880002');
      expect(sent[0].text).toContain('📅 *Suas tarefas de hoje*');
      expect(sent[0].text).toContain('⚠️ Atrasadas: 1');
      expect(sent[0].text).toContain('📌 Vencem hoje: 1');
      expect(sent[0].text).toContain('Atrasada');
      expect(sent[0].text).toContain('Vence hoje');
      expect(sent[0].text).not.toContain('Semana que vem');
    });

    it('não manda nada para quem não tem tarefa vencendo', async () => {
      await setup();

      const body = (await http().post(digestUrl).set('x-cron-secret', CRON_SECRET).expect(201))
        .body as { queued: number };

      expect(body.queued).toBe(0);
      await expectNoNewAlert(0);
    });

    it('recusa a chamada sem o segredo', async () => {
      await http().post(digestUrl).expect(403);
      await http().post(digestUrl).set('x-cron-secret', 'errado').expect(403);
    });
  });

  describe('caixa de saída', () => {
    it('tenta de novo depois de uma falha e registra o erro', async () => {
      const fixture = await setup();

      fakeEvolution.failures = 2;

      await createTask(fixture, fixture.owner, {
        name: 'Com falha no caminho',
        assigneeIds: [fixture.agent.userId],
      }).expect(201);

      // A primeira tentativa falha e a linha fica pendente, com o erro gravado.
      for (let attempt = 0; attempt < 60 && fakeEvolution.failures === 2; attempt += 1) {
        await alerts().settle();
        await new Promise((resolve) => setTimeout(resolve, 25));
      }

      const row = await outbox().findOne({ kind: 'taskAssigned' }).exec();

      expect(row?.status).toBe('pending');
      expect(row?.attempts).toBe(1);
      expect(row?.lastError).toBe('Evolution fora do ar');
      expect(fakeEvolution.sent).toHaveLength(0);

      // Vencida a espera, a drenagem manda de novo; agora o provedor aceita.
      fakeEvolution.failures = 0;
      await outbox()
        .updateOne({ _id: row?._id }, { $set: { nextAttemptAt: new Date() } })
        .exec();

      expect(await alerts().drain()).toBe(1);
      expect(fakeEvolution.sent).toHaveLength(1);
      expect((await outbox().findById(row?._id).exec())?.status).toBe('sent');
    });

    it('agrupa o que passou do teto de avisos por hora', async () => {
      const fixture = await setup();

      await withAuth(http().patch('/api/v1/users/me'), fixture.owner)
        .send({ whatsappAlerts: { attendance: false } })
        .expect(200);

      // Vinte avisos já enviados na última hora gastam o teto do atendente.
      const agentId = fixture.agent.userId;

      await outbox().insertMany(
        Array.from({ length: 20 }, () => ({
          workspaceId: new Types.ObjectId(fixture.workspace.id),
          userId: new Types.ObjectId(agentId),
          waId: '5585988880002',
          kind: 'taskAssigned',
          text: 'antigo',
          status: 'sent',
          sentAt: new Date(),
          attempts: 1,
        })),
      );

      await createTask(fixture, fixture.owner, {
        name: 'Passou do teto',
        assigneeIds: [agentId],
      }).expect(201);

      const sent = await waitForSent(1);

      expect(sent).toHaveLength(1);
      expect(sent[0].text).toBe('Você tem 1 novos alertas 👉 http://localhost:5173/notificacoes');
      expect(await outbox().countDocuments({ status: 'grouped' }).exec()).toBe(1);
    });

    it('não grava aviso para quem não tem número no perfil', async () => {
      const fixture = await setup();

      await withAuth(http().patch('/api/v1/users/me'), fixture.agent.session)
        .send({ whatsappAlertPhone: '' })
        .expect(200);

      await createTask(fixture, fixture.owner, {
        name: 'Sem número',
        assigneeIds: [fixture.agent.userId],
      }).expect(201);

      await expectNoNewAlert(0);
      expect(await outbox().countDocuments({ kind: 'taskAssigned' }).exec()).toBe(0);
    });
  });
});
