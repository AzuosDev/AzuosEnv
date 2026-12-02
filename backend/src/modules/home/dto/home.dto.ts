import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, Matches } from 'class-validator';
import { PlannerResultDto } from '../../calendar/dto/planner-result.dto';
import { EffectiveStatusesDto } from '../../hierarchy/dto/effective-statuses.dto';
import { RecentItemsDto } from '../../favorites/dto/favorite.dto';
import { MyTasksResultDto } from '../../tasks/dto/my-tasks.dto';
import { TimeEntry } from '../../time/schemas/time-entry.schema';
import { WorkloadResultDto } from '../../time/dto/workload.dto';
import { WorkspaceMemberWithUserDto } from '../../workspaces/dto/member.dto';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_KEY_MESSAGE = 'Use o formato YYYY-MM-DD.';

/** Recortes que a Home precisa: o dia de hoje e a semana corrente, no fuso do usuário. */
export class HomeQueryDto {
  @ApiProperty({ description: 'Começo do dia do usuário em UTC ISO 8601.' })
  @IsDateString()
  from: string;

  @ApiProperty({ description: 'Fim do dia do usuário em UTC ISO 8601.' })
  @IsDateString()
  to: string;

  @ApiPropertyOptional({ description: 'Primeiro dia da semana da carga (YYYY-MM-DD).' })
  @IsOptional()
  @Matches(DATE_KEY_PATTERN, { message: DATE_KEY_MESSAGE })
  weekFrom?: string;

  @ApiPropertyOptional({ description: 'Último dia da semana da carga (YYYY-MM-DD).' })
  @IsOptional()
  @Matches(DATE_KEY_PATTERN, { message: DATE_KEY_MESSAGE })
  weekTo?: string;
}

/** Página de membros dentro do payload da Home. */
export class HomeMembersDto {
  @ApiProperty({ type: [WorkspaceMemberWithUserDto] })
  items: WorkspaceMemberWithUserDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Cursor da próxima página.' })
  nextCursor: string | null;
}

/** Página de lançamentos de tempo do dia dentro do payload da Home. */
export class HomeDayEntriesDto {
  @ApiProperty({ type: [TimeEntry] })
  items: TimeEntry[];

  @ApiProperty({ type: String, nullable: true, description: 'Cursor da próxima página.' })
  nextCursor: string | null;
}

/** Tudo que a Home pinta de primeira, numa resposta só. */
/** Statuses de uma List das tarefas da Home. */
export class HomeListStatusesDto extends EffectiveStatusesDto {
  @ApiProperty({ description: 'List a que estes statuses pertencem.' })
  listId: string;
}

export class HomePayloadDto {
  @ApiProperty({ type: MyTasksResultDto })
  myTasks: MyTasksResultDto;

  @ApiProperty({
    type: [HomeListStatusesDto],
    description: 'Statuses das Lists das tarefas, para o círculo de concluir.',
  })
  statuses: HomeListStatusesDto[];

  @ApiProperty({ type: RecentItemsDto })
  recent: RecentItemsDto;

  @ApiProperty({ type: HomeMembersDto })
  members: HomeMembersDto;

  @ApiProperty({ type: PlannerResultDto })
  planner: PlannerResultDto;

  @ApiProperty({ type: HomeDayEntriesDto })
  dayEntries: HomeDayEntriesDto;

  @ApiProperty({
    type: WorkloadResultDto,
    nullable: true,
    description: 'Carga da semana; null para quem não administra ou sem o recorte.',
  })
  workload: WorkloadResultDto | null;
}
