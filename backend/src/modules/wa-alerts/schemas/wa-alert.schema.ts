import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { baseSchemaOptions } from '../../../common/schemas/base-schema-options';
import { WA_ALERT_KINDS, WA_ALERT_STATUSES, WaAlertKind, WaAlertStatus } from '../wa-alert-fields';

/**
 * Caixa de saída dos avisos por WhatsApp. O evento de domínio só grava a linha;
 * quem fala com o provedor é a drenagem, que respeita espaçamento, teto por hora
 * e as tentativas. Assim uma Evolution fora do ar nunca trava o webhook nem a
 * requisição da tarefa que gerou o aviso.
 */
@Schema({ collection: 'wa_alert_outbox', ...baseSchemaOptions })
export class WaAlert {
  @Prop({ type: Types.ObjectId, ref: 'Workspace', required: true, index: true })
  workspaceId: Types.ObjectId;

  /** Quem recebe o aviso. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  /** Número de alerta do destinatário, só dígitos, como o provedor o recebe. */
  @Prop({ required: true, trim: true })
  waId: string;

  @Prop({ type: String, enum: WA_ALERT_KINDS, required: true })
  kind: WaAlertKind;

  @Prop({ required: true })
  text: string;

  /** Conversa do atendimento que gerou o aviso; é por ela que vale o cooldown. */
  @Prop({ type: Types.ObjectId, ref: 'WaConversation', default: null, index: true })
  conversationId: Types.ObjectId | null;

  @Prop({ type: String, enum: WA_ALERT_STATUSES, default: 'pending', index: true })
  status: WaAlertStatus;

  @Prop({ type: Number, default: 0 })
  attempts: number;

  @Prop({ type: Date, default: null })
  nextAttemptAt: Date | null;

  @Prop({ type: Date, default: null })
  sentAt: Date | null;

  @Prop({ type: String, default: null })
  lastError: string | null;
}

export type WaAlertDocument = HydratedDocument<WaAlert>;

export const WaAlertSchema = SchemaFactory.createForClass(WaAlert);

// Drenagem: pendentes cuja hora chegou, da mais antiga para a mais nova.
WaAlertSchema.index({ status: 1, nextAttemptAt: 1 });
// Teto por hora e cooldown da conversa.
WaAlertSchema.index({ userId: 1, status: 1, sentAt: -1 });
WaAlertSchema.index({ conversationId: 1, createdAt: -1 });
