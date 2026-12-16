import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AutomationsModule } from '../automations/automations.module';
import { CalendarModule } from '../calendar/calendar.module';
import { GoalsModule } from '../goals/goals.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TasksModule } from '../tasks/tasks.module';
import { TrashModule } from '../trash/trash.module';
import { WaAlertsModule } from '../wa-alerts/wa-alerts.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { JobRun, JobRunSchema } from './schemas/job-run.schema';

/**
 * Relógio externo das tarefas de fundo. Só junta o que os outros módulos já
 * expõem: nenhuma regra de negócio mora aqui.
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: JobRun.name, schema: JobRunSchema }]),
    AutomationsModule,
    CalendarModule,
    GoalsModule,
    IntegrationsModule,
    NotificationsModule,
    TasksModule,
    TrashModule,
    WhatsappModule,
    WaAlertsModule,
  ],
  controllers: [JobsController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
