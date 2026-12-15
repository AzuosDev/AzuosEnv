import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Comment, CommentSchema } from '../collaboration/schemas/comment.schema';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { TasksDataModule } from '../tasks/tasks-data.module';
import { User, UserSchema } from '../users/schemas/user.schema';
import { UsersModule } from '../users/users.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { InternalNotificationsController } from './internal-notifications.controller';
import { WaAlert, WaAlertSchema } from './schemas/wa-alert.schema';
import { WaAlertsListener } from './wa-alerts.listener';
import { WaAlertsService } from './wa-alerts.service';
import { WaDigestService } from './wa-digest.service';

/**
 * Avisos da equipe por WhatsApp: atendimento, tarefas e o resumo diário de
 * prazos. Vive fora do módulo do WhatsApp de propósito — ele não pode depender
 * de quem avisa, e assim o aviso continua sendo só mais um ouvinte de evento de
 * domínio.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WaAlert.name, schema: WaAlertSchema },
      { name: User.name, schema: UserSchema },
      { name: Comment.name, schema: CommentSchema },
    ]),
    WhatsappModule,
    HierarchyModule,
    TasksDataModule,
    UsersModule,
    WorkspacesModule,
  ],
  controllers: [InternalNotificationsController],
  providers: [WaAlertsService, WaAlertsListener, WaDigestService],
  exports: [WaAlertsService, WaDigestService],
})
export class WaAlertsModule {}
