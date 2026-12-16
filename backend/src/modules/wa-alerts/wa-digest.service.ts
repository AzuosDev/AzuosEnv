import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { startOfZonedDay } from '../../common/utils/timezone';
import { Task, TaskDocument } from '../tasks/schemas/task.schema';
import { User } from '../users/schemas/user.schema';
import { WorkspaceMember } from '../workspaces/schemas/workspace-member.schema';
import { WaAlertInput, WaAlertsService } from './wa-alerts.service';
import { MAX_DUE_SCAN_PER_DIGEST, WaDigestItem, dailyDigestText } from './wa-alert-fields';
import { dueLabelOf, isTaskOverdue } from './wa-digest';

/** O que uma rodada do resumo fez; é o corpo da resposta do endpoint interno. */
export interface WaDigestResult {
  /** Destinatários que receberam uma linha na caixa de saída. */
  queued: number;
  /** Avisos que saíram de fato nesta chamada, inclusive os que estavam parados. */
  sent: number;
}

/**
 * Resumo diário de prazos por WhatsApp. Uma mensagem por pessoa, com o que vence
 * hoje e o que está atrasado no fuso dela; quem não tem nada não recebe nada.
 *
 * Quem chama é o crontab da VPS às 08:00 de America/Fortaleza, pelo endpoint
 * interno; a mesma chamada ainda drena o que ficou pendente na caixa de saída.
 */
@Injectable()
export class WaDigestService {
  constructor(
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(WorkspaceMember.name) private readonly members: Model<WorkspaceMember>,
    private readonly alerts: WaAlertsService,
  ) {}

  /** Monta e grava os resumos, depois drena a caixa de saída inteira. */
  async run(now: Date = new Date()): Promise<WaDigestResult> {
    const candidates = await this.users
      .find({ whatsappAlertPhone: { $nin: [null, ''] }, 'whatsappAlerts.dueDates': { $ne: false } })
      .select('_id timezone')
      .exec();
    const inputs: WaAlertInput[] = [];

    for (const user of candidates) {
      inputs.push(...(await this.digestOf(user._id, user.timezone, now)));
    }

    await this.alerts.queueAlerts(inputs, false);

    // A mesma chamada recolhe o que ficou para trás: em serverless este endpoint
    // é a única hora garantida em que alguém olha a caixa de saída.
    const sent = await this.alerts.drain(new Date());

    return { queued: inputs.length, sent };
  }

  /**
   * Um resumo por workspace da pessoa: o aviso sai pela conexão do workspace,
   * então tarefas de workspaces diferentes não cabem na mesma mensagem.
   */
  private async digestOf(
    userId: Types.ObjectId,
    timezone: string,
    now: Date,
  ): Promise<WaAlertInput[]> {
    const workspaceIds = (
      await this.members.find({ userId, status: 'active' }).select('workspaceId').exec()
    ).map((member) => member.workspaceId);

    if (workspaceIds.length === 0) {
      return [];
    }

    // Vence hoje ou já venceu: o teto da busca é o fim do dia de quem lê.
    const endOfToday = startOfZonedDay(now, timezone, 1);
    const tasks = await this.tasks
      .find({
        workspaceId: { $in: workspaceIds },
        assigneeIds: userId,
        dueAt: { $ne: null, $lt: endOfToday },
        deletedAt: null,
        archivedAt: null,
        statusGroup: { $nin: ['done', 'closed'] },
      })
      .sort({ dueAt: 1 })
      .limit(MAX_DUE_SCAN_PER_DIGEST)
      .exec();
    const byWorkspace = new Map<string, TaskDocument[]>();

    for (const task of tasks) {
      const key = String(task.workspaceId);

      byWorkspace.set(key, [...(byWorkspace.get(key) ?? []), task]);
    }

    const inputs: WaAlertInput[] = [];

    for (const [key, group] of byWorkspace) {
      const items: WaDigestItem[] = group.map((task) => ({
        customId: task.customId,
        name: task.name,
        dueLabel: dueLabelOf(task, timezone),
        overdue: isTaskOverdue(task, now, timezone),
      }));

      inputs.push({
        workspaceId: new Types.ObjectId(key),
        userId,
        kind: 'dailyDigest',
        text: dailyDigestText(items, this.alerts.frontendUrl()),
      });
    }

    return inputs;
  }
}
