import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HierarchyAccessService } from '../hierarchy/hierarchy-access.service';
import { PermissionLevel } from '../hierarchy/permission-levels';
import { PermissionContext } from '../hierarchy/permission.service';
import { ListDocument } from '../hierarchy/schemas/list.schema';
import { SpaceDocument } from '../hierarchy/schemas/space.schema';
import { StatusSetsService } from '../hierarchy/status-sets.service';
import { STATUS_GROUPS, StatusGroup } from '../hierarchy/status-templates';
import { MembersService } from '../workspaces/members.service';
import { Workspace } from '../workspaces/schemas/workspace.schema';
import { contextText } from './ai-context';
import { MAX_TOOL_LISTS, MAX_TOOL_MEMBERS } from './ai-fields';
import { matchKey } from './ai-tool-shapes';

export interface MemberSummary {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export interface ListSummary {
  id: string;
  name: string;
  spaceId: string;
  folderId: string | null;
}

export interface StatusSummary {
  id: string;
  name: string;
  group: StatusGroup;
}

export interface ResolvedUsers {
  userIds: string[];
  /** References that matched nobody; the answer has to say so. */
  unknown: string[];
}

function ambiguous(what: string, ref: string): BadRequestException {
  return new BadRequestException({
    code: 'AI_AMBIGUOUS_REFERENCE',
    message: `Mais de um(a) ${what} com o nome informado. Peça o id exato de "${ref}".`,
  });
}

/**
 * Turns what the user said ("a lista do PDV", "Felipe", "Concluído") into the ids
 * the services need. Everything is read with the permission of the requester, so a
 * name the person cannot see simply does not resolve.
 */
@Injectable()
export class AiLookupService {
  constructor(
    @InjectModel(Workspace.name) private readonly workspaces: Model<Workspace>,
    private readonly members: MembersService,
    private readonly hierarchy: HierarchyAccessService,
    private readonly statusSets: StatusSetsService,
  ) {}

  async taskPrefix(workspaceId: Types.ObjectId): Promise<string> {
    const workspace = await this.workspaces.findById(workspaceId).select('taskPrefix').exec();

    return workspace?.taskPrefix ?? 'TSK';
  }

  /** Active members of the workspace, with the name and e-mail used to address them. */
  async memberList(ctx: PermissionContext): Promise<MemberSummary[]> {
    const summaries: MemberSummary[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.members.list(ctx.workspaceId, { limit: 100, cursor });

      for (const member of page.items) {
        if (member.status !== 'active') {
          continue;
        }

        const user = member.userId as unknown as {
          _id?: Types.ObjectId;
          id?: string;
          name?: string;
          email?: string;
        };

        summaries.push({
          userId: String(user._id ?? user.id ?? member.userId),
          name: contextText(user.name ?? '', 120),
          email: user.email ?? '',
          role: member.role,
        });
      }

      cursor = page.nextCursor ?? undefined;
    } while (cursor && summaries.length < MAX_TOOL_MEMBERS);

    return summaries.slice(0, MAX_TOOL_MEMBERS);
  }

  /** Member references (id, e-mail, full or partial name) turned into user ids. */
  async resolveUsers(ctx: PermissionContext, refs: string[]): Promise<ResolvedUsers> {
    if (refs.length === 0) {
      return { userIds: [], unknown: [] };
    }

    const members = await this.memberList(ctx);
    const userIds: string[] = [];
    const unknown: string[] = [];

    for (const ref of refs) {
      const key = matchKey(ref);
      const exact = members.filter(
        (member) =>
          member.userId === ref || matchKey(member.email) === key || matchKey(member.name) === key,
      );
      const matches =
        exact.length > 0
          ? exact
          : members.filter((member) => key.length >= 2 && matchKey(member.name).includes(key));

      if (matches.length === 0) {
        unknown.push(ref);
        continue;
      }

      if (matches.length > 1) {
        throw ambiguous('membro', ref);
      }

      if (!userIds.includes(matches[0].userId)) {
        userIds.push(matches[0].userId);
      }
    }

    return { userIds, unknown };
  }

  /** Lists the requester can see, optionally narrowed by a piece of the name. */
  async listSummaries(ctx: PermissionContext, query?: string): Promise<ListSummary[]> {
    const lists = await this.hierarchy.visibleLists(ctx);
    const key = query ? matchKey(query) : '';
    const filtered =
      key.length > 0 ? lists.filter((list) => matchKey(list.name).includes(key)) : lists;

    return filtered.slice(0, MAX_TOOL_LISTS).map((list) => this.listSummary(list));
  }

  listSummary(list: ListDocument): ListSummary {
    return {
      id: String(list._id),
      name: contextText(list.name, 200),
      spaceId: String(list.spaceId),
      folderId: list.folderId ? String(list.folderId) : null,
    };
  }

  /** A List by id or by name, already checked against the level the write needs. */
  async requireList(
    ctx: PermissionContext,
    ref: string,
    level: PermissionLevel,
  ): Promise<ListDocument> {
    if (Types.ObjectId.isValid(ref)) {
      return this.hierarchy.requireList(ctx, new Types.ObjectId(ref), level);
    }

    const key = matchKey(ref);
    const lists = await this.hierarchy.visibleLists(ctx);
    const exact = lists.filter((list) => matchKey(list.name) === key);
    const matches =
      exact.length > 0 ? exact : lists.filter((list) => matchKey(list.name).includes(key));

    if (matches.length === 0) {
      throw this.hierarchy.listNotFound();
    }

    if (matches.length > 1) {
      throw ambiguous('List', ref);
    }

    return this.hierarchy.requireList(ctx, matches[0]._id, level);
  }

  /** A Space by id or by name, with the level the write needs. */
  async requireSpace(
    ctx: PermissionContext,
    ref: string,
    level: PermissionLevel,
  ): Promise<SpaceDocument> {
    if (Types.ObjectId.isValid(ref)) {
      return this.hierarchy.requireSpace(ctx, new Types.ObjectId(ref), level);
    }

    const key = matchKey(ref);
    const spaces = await this.hierarchy.visibleSpaces(ctx);
    const exact = spaces.filter((space) => matchKey(space.name) === key);
    const matches =
      exact.length > 0 ? exact : spaces.filter((space) => matchKey(space.name).includes(key));

    if (matches.length === 0) {
      throw this.hierarchy.spaceNotFound();
    }

    if (matches.length > 1) {
      throw ambiguous('Space', ref);
    }

    return this.hierarchy.requireSpace(ctx, matches[0]._id, level);
  }

  async statuses(list: ListDocument): Promise<StatusSummary[]> {
    const effective = await this.statusSets.resolveForList(list);

    return effective.statuses.map((status) => ({
      id: String(status._id),
      name: status.name,
      group: status.group,
    }));
  }

  /**
   * A status by id, by name or by the group it belongs to, so "marque como
   * concluída" works without the user knowing the name of the status.
   */
  async requireStatusId(list: ListDocument, ref: string): Promise<string> {
    const statuses = await this.statuses(list);
    const key = matchKey(ref);
    const found =
      statuses.find((status) => status.id === ref) ??
      statuses.find((status) => matchKey(status.name) === key) ??
      statuses.find((status) => key.length >= 2 && matchKey(status.name).includes(key)) ??
      (STATUS_GROUPS.includes(ref as StatusGroup)
        ? statuses.find((status) => status.group === ref)
        : undefined);

    if (!found) {
      throw new BadRequestException({
        code: 'INVALID_STATUS',
        message: `O status "${ref}" não existe nesta List.`,
      });
    }

    return found.id;
  }
}
