import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { E164_PATTERN } from '../../wa-alerts/wa-alert-fields';
import { USER_THEMES, UserTheme } from '../schemas/user.schema';

/** Toggles de "WhatsApp para alertas"; só o que vem no corpo é alterado. */
export class UpdateWhatsappAlertsDto {
  @ApiPropertyOptional({ description: 'Atendimento da Central do WhatsApp.' })
  @IsOptional()
  @IsBoolean()
  attendance?: boolean;

  @ApiPropertyOptional({ description: 'Tarefas atribuídas a você.' })
  @IsOptional()
  @IsBoolean()
  assigned?: boolean;

  @ApiPropertyOptional({ description: 'Menções em comentários.' })
  @IsOptional()
  @IsBoolean()
  mentions?: boolean;

  @ApiPropertyOptional({ description: 'Resumo diário de prazos.' })
  @IsOptional()
  @IsBoolean()
  dueDates?: boolean;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Felipe Souza' })
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({
    description: 'URL da imagem; string vazia remove o avatar e volta às iniciais.',
    example: 'https://cdn.azuos.dev/avatars/felipe.png',
  })
  @IsOptional()
  @ValidateIf((dto: UpdateProfileDto) => dto.avatarUrl !== '')
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  avatarUrl?: string;

  @ApiPropertyOptional({ example: 'America/Fortaleza' })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;

  @ApiPropertyOptional({ example: 'pt-BR' })
  @IsOptional()
  @IsString()
  @Length(2, 10)
  locale?: string;

  @ApiPropertyOptional({ enum: USER_THEMES })
  @IsOptional()
  @IsIn(USER_THEMES)
  theme?: UserTheme;

  @ApiPropertyOptional({
    description: 'WhatsApp para alertas, em E.164; string vazia desliga os avisos.',
    example: '+5585999990000',
  })
  @IsOptional()
  @ValidateIf((dto: UpdateProfileDto) => dto.whatsappAlertPhone !== '')
  @Matches(E164_PATTERN, { message: 'Informe o número em E.164, por exemplo +5585999990000.' })
  whatsappAlertPhone?: string;

  @ApiPropertyOptional({ type: UpdateWhatsappAlertsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateWhatsappAlertsDto)
  whatsappAlerts?: UpdateWhatsappAlertsDto;
}
