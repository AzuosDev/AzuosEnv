import {
  MAX_WA_DIGEST_ITEMS,
  attendanceAlertText,
  dailyDigestText,
  digitsOf,
  displayPhone,
  frontendBase,
  groupedAlertText,
  mentionAlertText,
  previewOf,
  taskAssignedAlertText,
  topicOfKind,
  waAlertBackoffMs,
} from './wa-alert-fields';
import { dueLabelOf, isTaskOverdue } from './wa-digest';

const FRONT = 'https://app.azuos.dev/';

describe('texto dos avisos por WhatsApp', () => {
  it('tira a barra final da URL do front', () => {
    expect(frontendBase(FRONT)).toBe('https://app.azuos.dev');
    expect(frontendBase(undefined)).toBe('http://localhost:5173');
  });

  it('corta a prévia em 80 caracteres e marca o corte', () => {
    const long = 'a'.repeat(200);

    expect(previewOf(long)).toHaveLength(80);
    expect(previewOf(long).endsWith('…')).toBe(true);
    expect(previewOf('  oi   tudo\nbem ')).toBe('oi tudo bem');
  });

  it('mostra o número em E.164 e guarda só os dígitos', () => {
    expect(digitsOf('+55 (85) 99999-0000')).toBe('5585999990000');
    expect(displayPhone('5585999990000')).toBe('+5585999990000');
  });

  it('monta o aviso de atendimento com motivo, contato, prévia e link', () => {
    const text = attendanceAlertText({
      reason: 'transfer',
      contactName: 'Ana Cliente',
      contactWaId: '5531999990000',
      preview: 'Preciso de ajuda com o pedido',
      conversationId: '665f1f77bcf86cd799439011',
      frontendUrl: FRONT,
    });

    expect(text).toBe(
      [
        '🔔 *Conversa transferida para você*',
        '👤 Ana Cliente (+5531999990000)',
        '💬 "Preciso de ajuda com o pedido"',
        '👉 https://app.azuos.dev/whatsapp/conversas/665f1f77bcf86cd799439011',
      ].join('\n'),
    );
  });

  it('avisa a equipe quando a transferência não tem dono', () => {
    const text = attendanceAlertText({
      reason: 'transfer',
      contactName: 'Ana Cliente',
      contactWaId: '5531999990000',
      preview: 'Quero falar com alguém',
      conversationId: '665f1f77bcf86cd799439011',
      frontendUrl: FRONT,
      toQueue: true,
    });

    expect(text.startsWith('🔔 *Conversa transferida para a equipe*')).toBe(true);
  });

  it('usa um contato genérico quando o nome está vazio', () => {
    const text = attendanceAlertText({
      reason: 'newConversation',
      contactName: '  ',
      contactWaId: '5531999990000',
      preview: 'oi',
      conversationId: 'abc',
      frontendUrl: FRONT,
    });

    expect(text).toContain('👤 Contato (+5531999990000)');
    expect(text).toContain('🔔 *Nova conversa*');
  });

  it('monta o aviso de tarefa atribuída com o link curto', () => {
    const text = taskAssignedAlertText({
      customId: 'AZD-120',
      name: 'Subir a Evolution',
      listName: 'Infra',
      dueLabel: '20/12/2026',
      frontendUrl: FRONT,
    });

    expect(text).toBe(
      [
        '📌 *Nova tarefa para você*',
        'AZD-120 · Subir a Evolution',
        '📁 Infra',
        '📅 20/12/2026',
        '👉 https://app.azuos.dev/t/AZD-120',
      ].join('\n'),
    );
  });

  it('monta o aviso de menção com o autor e o trecho', () => {
    const text = mentionAlertText({
      authorName: 'Felipe Souza',
      customId: 'AZD-7',
      name: 'Ajustar o webhook',
      excerpt: 'dá uma olhada aqui, por favor',
      frontendUrl: FRONT,
    });

    expect(text.split('\n')[0]).toBe('💬 *Felipe Souza mencionou você*');
    expect(text).toContain('"dá uma olhada aqui, por favor"');
    expect(text).toContain('👉 https://app.azuos.dev/t/AZD-7');
  });

  it('agrupa os excedentes em uma mensagem só', () => {
    expect(groupedAlertText(7, FRONT)).toBe(
      'Você tem 7 novos alertas 👉 https://app.azuos.dev/notificacoes',
    );
  });

  it('liga cada tipo de aviso ao toggle do perfil', () => {
    expect(topicOfKind('taskAssigned')).toBe('assigned');
    expect(topicOfKind('mention')).toBe('mentions');
    expect(topicOfKind('dailyDigest')).toBe('dueDates');
    expect(topicOfKind('awaitingReply')).toBe('attendance');
    expect(topicOfKind('grouped')).toBe('attendance');
  });

  it('espera cada vez mais entre as tentativas', () => {
    expect(waAlertBackoffMs(1)).toBe(30_000);
    expect(waAlertBackoffMs(2)).toBe(120_000);
    expect(waAlertBackoffMs(3)).toBe(480_000);
  });
});

describe('resumo diário de prazos', () => {
  const item = (customId: string, overdue: boolean) => ({
    customId,
    name: `Tarefa ${customId}`,
    dueLabel: '15/12/2026',
    overdue,
  });

  it('põe as atrasadas antes das de hoje e conta as duas', () => {
    const text = dailyDigestText([item('A-1', false), item('A-2', true)], FRONT);
    const lines = text.split('\n');

    expect(lines[0]).toBe('📅 *Suas tarefas de hoje*');
    expect(lines[1]).toBe('⚠️ Atrasadas: 1');
    expect(lines[2]).toBe('📌 Vencem hoje: 1');
    expect(lines[3]).toContain('A-2');
    expect(lines[4]).toContain('A-1');
    expect(text).toContain('👉 https://app.azuos.dev/notificacoes');
  });

  it('lista no máximo dez itens e conta o resto', () => {
    const items = Array.from({ length: 14 }, (_, index) => item(`A-${String(index)}`, false));
    const text = dailyDigestText(items, FRONT);

    expect(text.split('\n').filter((line) => line.startsWith('• '))).toHaveLength(
      MAX_WA_DIGEST_ITEMS,
    );
    expect(text).toContain('e mais 4');
  });

  it('escreve o prazo no fuso de quem lê e diz quando não há', () => {
    const task = { dueAt: new Date('2026-12-20T02:00:00.000Z'), dueHasTime: true };

    expect(dueLabelOf(task, 'America/Fortaleza')).toBe('19/12/2026 23:00');
    expect(dueLabelOf({ dueAt: task.dueAt, dueHasTime: false }, 'America/Fortaleza')).toBe(
      '19/12/2026',
    );
    expect(dueLabelOf({ dueAt: null }, 'America/Fortaleza')).toBe('sem prazo');
  });

  it('só considera atrasada depois do fim do dia quando não há hora', () => {
    const task = { dueAt: new Date('2026-12-15T12:00:00.000Z'), dueHasTime: false };

    expect(isTaskOverdue(task, new Date('2026-12-15T20:00:00.000Z'), 'America/Fortaleza')).toBe(
      false,
    );
    expect(isTaskOverdue(task, new Date('2026-12-16T05:00:00.000Z'), 'America/Fortaleza')).toBe(
      true,
    );
  });
});
