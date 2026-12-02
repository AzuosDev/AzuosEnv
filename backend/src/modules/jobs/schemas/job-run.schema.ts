import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type JobRunDocument = HydratedDocument<JobRun>;

/**
 * Último ciclo de cada tarefa agendada. Em host serverless o processo morre
 * entre as requisições, então o relógio não pode viver na memória: quem diz se
 * um job está vencido é este registro.
 *
 * Não tem workspaceId: é estado do servidor, não dado de workspace.
 */
@Schema({ collection: 'job_runs', timestamps: true })
export class JobRun {
  @Prop({ required: true, unique: true, index: true })
  name: string;

  @Prop({ required: true })
  startedAt: Date;

  @Prop({ type: Date, default: null })
  finishedAt: Date | null;

  @Prop({ type: Number, default: null })
  durationMs: number | null;

  @Prop({ type: String, default: null })
  error: string | null;
}

export const JobRunSchema = SchemaFactory.createForClass(JobRun);
