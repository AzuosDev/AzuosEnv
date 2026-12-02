import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiWorkspaceParam } from '../../common/swagger/api-workspace-param.decorator';
import {
  CurrentMembership,
  CurrentWorkspace,
} from '../workspaces/decorators/workspace-context.decorator';
import { WorkspaceGuard } from '../workspaces/guards/workspace.guard';
import { WorkspaceDocument } from '../workspaces/schemas/workspace.schema';
import { RequestMembership } from '../workspaces/workspace-context';
import { HomePayloadDto, HomeQueryDto } from './dto/home.dto';
import { HomePayload, HomeService } from './home.service';
import { timezoneOf } from '../time/timesheets.controller';

/**
 * Primeira tela do workspace numa requisição só. Ver o comentário do
 * HomeService: a rajada de consultas paralelas era o que mais custava CPU em
 * host serverless.
 */
@ApiTags('home')
@ApiBearerAuth()
@UseGuards(WorkspaceGuard)
@ApiWorkspaceParam()
@Controller('workspaces/:wsId/home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  @ApiOkResponse({
    description: 'Tudo que a Home mostra na primeira pintura.',
    type: HomePayloadDto,
  })
  get(
    @CurrentMembership() membership: RequestMembership,
    @CurrentWorkspace() workspace: WorkspaceDocument,
    @CurrentUser('timezone') timezone: string,
    @Query() query: HomeQueryDto,
  ): Promise<HomePayload> {
    return this.home.home(membership, timezone, timezoneOf(workspace), query);
  }
}
