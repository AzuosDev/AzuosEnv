import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { CommentsService } from '../collaboration/comments.service';
import { HierarchyAccessService } from '../hierarchy/hierarchy-access.service';
import { ListsService } from '../hierarchy/lists.service';
import { PermissionContext } from '../hierarchy/permission.service';
import { CreateTaskDto, UpdateTaskDto } from '../tasks/dto/task.dto';
import { TaskDocument } from '../tasks/schemas/task.schema';
import { TASK_PRIORITIES, TASK_TYPES, TaskPriority, TaskType } from '../tasks/task-fields';
import { TasksService } from '../tasks/tasks.service';
import { contextText } from './ai-context';
import { MAX_AI_TEXT_LENGTH, MAX_WRITE_TASKS } from './ai-fields';
import { AiLookupService } from './ai-lookup.service';
import { TaskSummary, argDate, argInteger, argText, argTexts, taskSummary } from './ai-tool-shapes';

const MAX_TASK_NAME = 500;
const MAX_DESCRIPTION = 20_000;

/** How `assign_task` combines what the task already has with what was asked. */
const ASSIGN_MODES = ['add', 'replace', 'remove'] as const;
type AssignMode = (typeof ASSIGN_MODES)[number];

function invalid(code: string, message: string): BadRequestException {
  return new BadRequestException({ code, message });
}

/**
 * Tools that change the workspace. Every one of them goes through the same service
 * the HTTP route uses, so the permission of the requester is what decides: the
 * assistant never writes where the person asking could not write by hand, and every
 * write emits the usual domain event (activity, notification and realtime).
 */
@Injectable()
export class AiWriteToolsService {
  constructor(
    private readonly tasks: TasksService,
    private readonly lists: ListsService,
    private readonly comments: CommentsService,
    private readonly hierarchy: HierarchyAccessService,
    private readonly lookup: AiLookupService,
  ) {}

  async createTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const listRef = argText(args.list) ?? argText(args.listId);
    const name = argText(args.name);

    if (!listRef) {
      throw invalid('LIST_NOT_FOUND', 'Informe a List em que a tarefa deve nascer.');
    }

    if (!name) {
      throw invalid('INVALID_TASK', 'A tarefa precisa de um nome.');
    }

    const list = await this.lookup.requireList(ctx, listRef, 'edit');
    const assignees = await this.lookup.resolveUsers(ctx, argTexts(args.assignees));
    const statusRef = argText(args.status);
    const parentRef = argText(args.parent) ?? argText(args.parentTaskId);
    const parent = parentRef ? await this.tasks.get(ctx, parentRef) : null;
    const dueAt = argDate(args.dueAt) ?? undefined;
    const dto: CreateTaskDto = {
      name: name.slice(0, MAX_TASK_NAME),
      descriptionText: this.description(args.descriptionText ?? args.description),
      priority: this.priority(args.priority),
      type: this.type(args.type),
      assigneeIds: assignees.userIds,
      ...(statusRef ? { statusId: await this.lookup.requireStatusId(list, statusRef) } : {}),
      ...(parent ? { parentTaskId: String(parent._id) } : {}),
      ...(dueAt ? { dueAt, dueHasTime: this.hasTime(dueAt) } : {}),
      ...(argInteger(args.estimateMinutes) !== undefined
        ? { estimateMinutes: argInteger(args.estimateMinutes) }
        : {}),
    };

    const task = await this.tasks.create(
      ctx,
      list._id,
      await this.lookup.taskPrefix(ctx.workspaceId),
      dto,
    );

    return {
      created: true,
      task: taskSummary(task),
      list: this.lookup.listSummary(list),
      ...this.unknownWarning(assignees.unknown),
    };
  }

  async updateTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const ref = this.taskRef(args);
    const current = await this.tasks.get(ctx, ref);
    const list = await this.hierarchy.requireList(ctx, current.listId, 'view');
    const statusRef = argText(args.status);
    const name = argText(args.name);
    const dueAt = argDate(args.dueAt);
    const dto: UpdateTaskDto = {
      ...(name ? { name: name.slice(0, MAX_TASK_NAME) } : {}),
      ...(args.descriptionText !== undefined || args.description !== undefined
        ? { descriptionText: this.description(args.descriptionText ?? args.description) }
        : {}),
      ...(args.priority !== undefined ? { priority: this.priority(args.priority) } : {}),
      ...(args.type !== undefined ? { type: this.type(args.type) } : {}),
      ...(dueAt !== undefined
        ? { dueAt, ...(dueAt ? { dueHasTime: this.hasTime(dueAt) } : {}) }
        : {}),
      ...(argInteger(args.estimateMinutes) !== undefined
        ? { estimateMinutes: argInteger(args.estimateMinutes) }
        : {}),
      ...(statusRef ? { statusId: await this.lookup.requireStatusId(list, statusRef) } : {}),
    };

    if (Object.keys(dto).length === 0) {
      throw invalid('INVALID_TASK', 'Nada para alterar: informe ao menos um campo.');
    }

    const task = await this.tasks.update(ctx, ref, dto);

    return { updated: true, task: taskSummary(task), changed: Object.keys(dto) };
  }

  /**
   * Assigns one or many tasks at once, which is what "distribua as tarefas sem
   * responsável" needs. `add` keeps who is already there, `replace` swaps everybody
   * and `remove` takes the named people out.
   */
  async assignTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const refs = argTexts(args.tasks ?? args.task ?? args.idOrCustomId);
    const mode = this.mode(args.mode);
    const assignees = await this.lookup.resolveUsers(ctx, argTexts(args.assignees));

    if (refs.length === 0) {
      throw invalid('TASK_NOT_FOUND', 'Informe a tarefa (id ou id visível).');
    }

    if (refs.length > MAX_WRITE_TASKS) {
      throw invalid('AI_TOO_MANY_TASKS', `Atribua no máximo ${MAX_WRITE_TASKS} tarefas por vez.`);
    }

    if (assignees.userIds.length === 0 && mode !== 'replace') {
      throw invalid('INVALID_ASSIGNEES', 'Informe quem deve assumir a tarefa.');
    }

    const updated: TaskSummary[] = [];

    for (const ref of refs) {
      const current = await this.tasks.get(ctx, ref);
      const task = await this.tasks.update(ctx, ref, {
        assigneeIds: this.nextAssignees(current, assignees.userIds, mode),
      });

      updated.push(taskSummary(task));
    }

    return { assigned: true, mode, tasks: updated, ...this.unknownWarning(assignees.unknown) };
  }

  async moveTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const ref = this.taskRef(args);
    const listRef = argText(args.list) ?? argText(args.listId);

    if (!listRef) {
      throw invalid('LIST_NOT_FOUND', 'Informe a List de destino.');
    }

    const list = await this.lookup.requireList(ctx, listRef, 'edit');
    const task = await this.tasks.move(ctx, ref, { listId: String(list._id) });

    return { moved: true, task: taskSummary(task), list: this.lookup.listSummary(list) };
  }

  async commentTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const ref = this.taskRef(args);
    const text = argText(args.text) ?? argText(args.bodyText);

    if (!text) {
      throw invalid('INVALID_COMMENT', 'O comentário precisa de um texto.');
    }

    const comment = await this.comments.create(ctx, ref, {
      bodyText: contextText(text, MAX_AI_TEXT_LENGTH),
    });

    return { commented: true, commentId: String(comment._id), taskRef: ref };
  }

  async createList(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const spaceRef = argText(args.space) ?? argText(args.spaceId);
    const name = argText(args.name);

    if (!spaceRef) {
      throw invalid('SPACE_NOT_FOUND', 'Informe o Space em que a List deve nascer.');
    }

    if (!name) {
      throw invalid('INVALID_LIST', 'A List precisa de um nome.');
    }

    const space = await this.lookup.requireSpace(ctx, spaceRef, 'edit');
    const folderRef = argText(args.folderId);

    if (folderRef && !Types.ObjectId.isValid(folderRef)) {
      throw invalid('FOLDER_NOT_FOUND', 'Informe o id do Folder, não o nome.');
    }

    const list = await this.lists.create(ctx, {
      spaceId: String(space._id),
      name: name.slice(0, 120),
      ...(folderRef ? { folderId: folderRef } : {}),
      ...(argText(args.description) ? { description: argText(args.description) } : {}),
    });

    return { created: true, list: this.lookup.listSummary(list) };
  }

  private nextAssignees(task: TaskDocument, userIds: string[], mode: AssignMode): string[] {
    const current = task.assigneeIds.map(String);

    if (mode === 'replace') {
      return userIds;
    }

    if (mode === 'remove') {
      return current.filter((id) => !userIds.includes(id));
    }

    return [...new Set([...current, ...userIds])];
  }

  private taskRef(args: Record<string, unknown>): string {
    const ref =
      argText(args.idOrCustomId) ??
      argText(args.task) ??
      argText(args.taskId) ??
      argText(args.customId);

    if (!ref) {
      throw invalid('TASK_NOT_FOUND', 'Informe a tarefa (id ou id visível).');
    }

    return ref;
  }

  private mode(value: unknown): AssignMode {
    const text = argText(value);

    return ASSIGN_MODES.includes(text as AssignMode) ? (text as AssignMode) : 'add';
  }

  private description(value: unknown): string {
    return contextText(argText(value) ?? '', MAX_DESCRIPTION);
  }

  private priority(value: unknown): TaskPriority | null {
    const text = argText(value);

    if (!text || text === 'none') {
      return null;
    }

    if (!TASK_PRIORITIES.includes(text as TaskPriority)) {
      throw invalid(
        'INVALID_TASK',
        `Prioridade inválida. Use uma de: ${TASK_PRIORITIES.join(', ')}.`,
      );
    }

    return text as TaskPriority;
  }

  private type(value: unknown): TaskType {
    const text = argText(value);

    if (!text) {
      return 'task';
    }

    if (!TASK_TYPES.includes(text as TaskType)) {
      throw invalid('INVALID_TASK', `Tipo inválido. Use um de: ${TASK_TYPES.join(', ')}.`);
    }

    return text as TaskType;
  }

  /** A deadline with hours is a real time; midnight UTC is just the day. */
  private hasTime(iso: string): boolean {
    const date = new Date(iso);

    return date.getUTCHours() !== 0 || date.getUTCMinutes() !== 0 || date.getUTCSeconds() !== 0;
  }

  private unknownWarning(unknown: string[]): Record<string, unknown> {
    return unknown.length > 0 ? { unknownAssignees: unknown } : {};
  }
}
