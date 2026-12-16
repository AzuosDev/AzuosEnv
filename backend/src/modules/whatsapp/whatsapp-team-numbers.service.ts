import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { digitsOf } from '../wa-alerts/wa-alert-fields';
import { User } from '../users/schemas/user.schema';
import { WorkspaceMember } from '../workspaces/schemas/workspace-member.schema';

/**
 * Números que a equipe usa para receber alerta. Mensagem vinda de um deles é a
 * própria resposta automática do WhatsApp voltando (ou alguém respondendo ao
 * aviso), então ela não vira conversa, não passa pelo bot e não casa com regra:
 * sem isso, um aviso geraria outro aviso e o laço nunca fecharia.
 */
@Injectable()
export class WhatsappTeamNumbersService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(WorkspaceMember.name) private readonly members: Model<WorkspaceMember>,
  ) {}

  /** True quando algum dos números é o de alerta de um membro do workspace. */
  async isTeamNumber(workspaceId: Types.ObjectId, waIds: string[]): Promise<boolean> {
    const wanted = [...new Set(waIds.map(digitsOf))].filter((waId) => waId.length > 0);

    if (wanted.length === 0) {
      return false;
    }

    const owners = await this.users
      .find({ whatsappAlertPhone: { $in: wanted } })
      .select('_id')
      .exec();

    if (owners.length === 0) {
      return false;
    }

    const member = await this.members
      .findOne({ workspaceId, userId: { $in: owners.map((owner) => owner._id) } })
      .select('_id')
      .exec();

    return member !== null;
  }
}
