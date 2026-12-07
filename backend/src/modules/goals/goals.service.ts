import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CursorPage, buildCursorPage, decodeObjectIdCursor } from '../../common/pagination/cursor';
import { DEFAULT_PAGE_SIZE } from '../../common/pagination/pagination-query.dto';
import { PermissionContext } from '../hierarchy/permission.service';
import { retentionCutoff } from '../trash/trash-fields';
import { MembersService } from '../workspaces/members.service';
import { CreateGoalDto, GoalQueryDto, UpdateGoalDto } from './dto/goal.dto';
import { goalPercent, targetPercent } from './goal-progress';
import { DEFAULT_GOAL_COLOR, MAX_GOAL_PURGE_SCAN } from './goals-fields';
import { GoalFolder } from './schemas/goal-folder.schema';
import { Goal, GoalDocument } from './schemas/goal.schema';
import { TargetDocument } from './schemas/target.schema';
import { TargetsService } from './targets.service';

/** A goal with its targets and the progress computed from them. */
export interface GoalView {
  goal: GoalDocument;
  targets: TargetDocument[];
  progress: number;
}

@Injectable()
export class GoalsService {
  constructor(
    @InjectModel(Goal.name) private readonly model: Model<Goal>,
    @InjectModel(GoalFolder.name) private readonly folders: Model<GoalFolder>,
    private readonly targets: TargetsService,
    private readonly members: MembersService,
  ) {}

  goalNotFound(): NotFoundException {
    return new NotFoundException({ code: 'GOAL_NOT_FOUND', message: 'Meta não encontrada.' });
  }

  /** Visible goal that the requester may not change: says so, instead of a 404. */
  goalForbidden(): ForbiddenException {
    return new ForbiddenException({
      code: 'GOAL_FORBIDDEN',
      message: 'Só quem criou a meta, os donos dela e os administradores podem alterá-la.',
    });
  }

  async create(ctx: PermissionContext, dto: CreateGoalDto): Promise<GoalDocument> {
    return this.model.create({
      workspaceId: ctx.workspaceId,
      folderId: dto.folderId ? await this.requireFolder(ctx, dto.folderId) : null,
      name: dto.name,
      description: dto.description ?? null,
      ownerIds: await this.requireOwners(ctx, dto.ownerIds),
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      color: dto.color ?? DEFAULT_GOAL_COLOR,
      private: dto.private ?? false,
      completedAt: null,
      createdBy: ctx.userId,
    });
  }

  /** Visible goals of the workspace, newest first, with the progress of each one. */
  async list(ctx: PermissionContext, query: GoalQueryDto): Promise<CursorPage<GoalView>> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter: Record<string, unknown> = this.visibleFilter(ctx, query.deleted ?? false);

    if (query.folderId) {
      filter.folderId = new Types.ObjectId(query.folderId);
    }

    if (query.mine) {
      filter.ownerIds = ctx.userId;
    }

    if (query.cursor) {
      filter._id = { $lt: decodeObjectIdCursor(query.cursor) };
    }

    const docs = await this.model
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .exec();
    const page = buildCursorPage(docs, limit, (doc) => ({ id: String(doc._id) }));
    const targets = query.deleted
      ? await this.targets.trashedOfGoals(ctx.workspaceId, page.items)
      : await this.targets.ofGoals(
          ctx.workspaceId,
          page.items.map((goal) => goal._id),
        );

    return {
      items: page.items.map((goal) => this.viewOf(goal, this.targetsOf(targets, goal._id))),
      nextCursor: page.nextCursor,
    };
  }

  async get(ctx: PermissionContext, goalId: Types.ObjectId): Promise<GoalView> {
    const goal = await this.requireGoal(ctx, goalId);

    return this.viewOf(goal, await this.targets.ofGoal(ctx.workspaceId, goal._id));
  }

  async update(
    ctx: PermissionContext,
    goalId: Types.ObjectId,
    dto: UpdateGoalDto,
  ): Promise<GoalView> {
    const goal = await this.requireGoal(ctx, goalId, true);

    if (dto.folderId !== undefined) {
      goal.folderId = dto.folderId ? await this.requireFolder(ctx, dto.folderId) : null;
    }

    if (dto.name !== undefined) {
      goal.name = dto.name;
    }

    if (dto.description !== undefined) {
      goal.description = dto.description ?? null;
    }

    if (dto.ownerIds !== undefined) {
      goal.ownerIds = await this.requireOwners(ctx, dto.ownerIds);
    }

    if (dto.dueDate !== undefined) {
      goal.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    }

    if (dto.color !== undefined) {
      goal.color = dto.color;
    }

    if (dto.private !== undefined) {
      goal.private = dto.private;
    }

    if (dto.completed !== undefined) {
      goal.completedAt = dto.completed ? (goal.completedAt ?? new Date()) : null;
    }

    await goal.save();

    return this.viewOf(goal, await this.targets.ofGoal(ctx.workspaceId, goal._id));
  }

  /**
   * Trash of the goal: the goal and its live targets get the same stamp, so the
   * restore brings back exactly what left. The purge job wipes it after 30 days.
   */
  async remove(ctx: PermissionContext, goalId: Types.ObjectId): Promise<void> {
    const goal = await this.requireGoal(ctx, goalId, true);
    const at = new Date();

    goal.deletedAt = at;
    await goal.save();
    await this.targets.removeOfGoal(ctx.workspaceId, goal._id, at);
  }

  /** Puts a goal of the trash back, with the targets deleted along with it. */
  async restore(ctx: PermissionContext, goalId: Types.ObjectId): Promise<GoalView> {
    const goal = await this.model
      .findOne({
        _id: goalId,
        workspaceId: ctx.workspaceId,
        deletedAt: { $gte: retentionCutoff(new Date()) },
      })
      .exec();

    if (!goal || !this.canSee(ctx, goal)) {
      throw this.goalNotFound();
    }

    if (!this.canWrite(ctx, goal)) {
      throw this.goalForbidden();
    }

    const at = goal.deletedAt;

    goal.deletedAt = null;
    await goal.save();

    if (at) {
      await this.targets.restoreOfGoal(ctx.workspaceId, goal._id, at);
    }

    return this.viewOf(goal, await this.targets.ofGoal(ctx.workspaceId, goal._id));
  }

  /** Permanent delete of a goal that is already in the trash, with its targets. */
  async purge(ctx: PermissionContext, goalId: Types.ObjectId): Promise<void> {
    const goal = await this.model
      .findOne({ _id: goalId, workspaceId: ctx.workspaceId, deletedAt: { $ne: null } })
      .exec();

    if (!goal || !this.canSee(ctx, goal)) {
      throw this.goalNotFound();
    }

    if (!this.canWrite(ctx, goal)) {
      throw this.goalForbidden();
    }

    await this.targets.purgeOfGoals(ctx.workspaceId, [goal._id]);
    await this.model.deleteOne({ _id: goal._id }).exec();
  }

  /** Daily job: goals in the trash for over 30 days go away with their targets. */
  async purgeExpired(now = new Date()): Promise<number> {
    const expired = await this.model
      .find({ deletedAt: { $lte: retentionCutoff(now) } })
      .limit(MAX_GOAL_PURGE_SCAN)
      .exec();

    for (const goal of expired) {
      await this.targets.purgeOfGoals(goal.workspaceId, [goal._id]);
      await this.model.deleteOne({ _id: goal._id }).exec();
    }

    return expired.length;
  }

  /** The goal plus the permission to use it; writing it asks for ownership. */
  async requireGoal(
    ctx: PermissionContext,
    goalId: Types.ObjectId,
    forWrite = false,
  ): Promise<GoalDocument> {
    const goal = await this.model
      .findOne({ _id: goalId, workspaceId: ctx.workspaceId, deletedAt: null })
      .exec();

    if (!goal || !this.canSee(ctx, goal)) {
      throw this.goalNotFound();
    }

    if (forWrite && !this.canWrite(ctx, goal)) {
      throw this.goalForbidden();
    }

    return goal;
  }

  viewOf(goal: GoalDocument, targets: TargetDocument[]): GoalView {
    return {
      goal,
      targets,
      progress: goalPercent(targets.map((target) => this.progressInputOf(target))),
    };
  }

  /** Progress of a single target, used by the targets controller. */
  percentOf(target: TargetDocument): number {
    return targetPercent(this.progressInputOf(target));
  }

  private progressInputOf(target: TargetDocument): {
    type: TargetDocument['type'];
    start: number;
    target: number;
    current: number;
  } {
    return {
      type: target.type,
      start: target.start,
      target: target.target,
      current: target.current,
    };
  }

  private targetsOf(targets: TargetDocument[], goalId: Types.ObjectId): TargetDocument[] {
    return targets.filter((target) => String(target.goalId) === String(goalId));
  }

  private canSee(ctx: PermissionContext, goal: GoalDocument): boolean {
    return !goal.private || this.canWrite(ctx, goal);
  }

  /**
   * The author, the owners and the administrators of the workspace change the
   * goal; an admin has to be able to clean up a goal of whoever has left.
   */
  private canWrite(ctx: PermissionContext, goal: GoalDocument): boolean {
    return (
      ctx.role === 'owner' ||
      ctx.role === 'admin' ||
      String(goal.createdBy) === String(ctx.userId) ||
      goal.ownerIds.some((ownerId) => String(ownerId) === String(ctx.userId))
    );
  }

  private visibleFilter(ctx: PermissionContext, deleted = false): Record<string, unknown> {
    return {
      workspaceId: ctx.workspaceId,
      deletedAt: deleted ? { $gte: retentionCutoff(new Date()) } : null,
      $or: [{ private: false }, { createdBy: ctx.userId }, { ownerIds: ctx.userId }],
    };
  }

  private async requireFolder(ctx: PermissionContext, folderId: string): Promise<Types.ObjectId> {
    const folder = await this.folders
      .findOne({ _id: new Types.ObjectId(folderId), workspaceId: ctx.workspaceId, deletedAt: null })
      .exec();

    if (!folder) {
      throw new NotFoundException({
        code: 'GOAL_FOLDER_NOT_FOUND',
        message: 'Pasta de metas não encontrada.',
      });
    }

    return folder._id;
  }

  private async requireOwners(
    ctx: PermissionContext,
    ownerIds: string[] | undefined,
  ): Promise<Types.ObjectId[]> {
    if (!ownerIds?.length) {
      return [];
    }

    const ids = [...new Set(ownerIds)].map((id) => new Types.ObjectId(id));
    const active = await this.members.activeUserIds(ctx.workspaceId, ids);

    if (active.length !== ids.length) {
      throw new BadRequestException({
        code: 'INVALID_GOAL_OWNERS',
        message: 'Um ou mais donos não são membros ativos deste workspace.',
      });
    }

    return ids;
  }
}
