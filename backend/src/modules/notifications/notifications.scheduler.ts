import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Task, TaskDocument } from '../tasks/schemas/task.schema';
import { dueDeadline } from '../tasks/task-grouping';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { DUE_SOON_WINDOW_MS, MAX_DUE_SCAN, NotificationType } from './notification-fields';
import { NotificationRecipient, NotificationsService } from './notifications.service';
import { RemindersService } from './reminders.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every five minutes: due dates of open tasks and the reminders already due. */
@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);

  constructor(
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    private readonly notifications: NotificationsService,
    private readonly reminders: RemindersService,
    private readonly workspaces: WorkspacesService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    try {
      await this.runDueDates();
      await this.reminders.deliverDue();
    } catch (error) {
      this.logger.error(
        'Falha no ciclo de notificações agendadas',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Public so the e2e suite can run one cycle without waiting for the cron. */
  async runDueDates(now = new Date()): Promise<void> {
    // A date without a time only expires at the end of its day, so the scan has
    // to reach one day past the "due soon" window.
    const tasks = await this.tasks
      .find({
        dueAt: { $ne: null, $lte: new Date(now.getTime() + DUE_SOON_WINDOW_MS + DAY_MS) },
        deletedAt: null,
        archivedAt: null,
        statusGroup: { $nin: ['done', 'closed'] },
      })
      .sort({ dueAt: -1 })
      .limit(MAX_DUE_SCAN)
      .exec();
    const zones = new Map<string, string>();

    for (const task of tasks) {
      const key = String(task.workspaceId);
      const zone = zones.get(key) ?? (await this.workspaces.timezoneOf(task.workspaceId));

      zones.set(key, zone);

      const type = this.dueType(task, now, zone);

      if (type) {
        await this.notifyDue(type, task);
      }
    }
  }

  /** Late only after the deadline; warned in the last day before it. */
  private dueType(task: TaskDocument, now: Date, timeZone: string): NotificationType | null {
    const deadline = dueDeadline(task, timeZone);

    if (!deadline) {
      return null;
    }

    const left = deadline.getTime() - now.getTime();

    if (left <= 0) {
      return 'overdue';
    }

    return left <= DUE_SOON_WINDOW_MS ? 'dueSoon' : null;
  }

  private async notifyDue(type: NotificationType, task: TaskDocument): Promise<void> {
    const recipients = this.recipientsOf(task);

    if (recipients.length === 0) {
      return;
    }

    const iso = task.dueAt?.toISOString() ?? null;

    await this.notifications.deliver({
      workspaceId: task.workspaceId,
      type,
      entityType: 'task',
      entityId: task._id,
      actorId: null,
      recipients,
      data: {
        taskId: String(task._id),
        customId: task.customId,
        name: task.name,
        listId: String(task.listId),
        dueAt: iso,
      },
      // The same due date is announced once per task and user.
      dedupe: { 'data.dueAt': iso },
      mail: {
        subject: `${type === 'overdue' ? 'Tarefa atrasada' : 'Tarefa vence em breve'}: ${task.name}`,
        text: task.name,
      },
    });
  }

  private recipientsOf(task: TaskDocument): NotificationRecipient[] {
    return [
      ...task.assigneeIds.map((userId) => ({ userId, bucket: 'primary' as const })),
      ...task.watcherIds.map((userId) => ({ userId, bucket: 'other' as const })),
    ];
  }
}
