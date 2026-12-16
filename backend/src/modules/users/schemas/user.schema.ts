import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiHideProperty } from '@nestjs/swagger';
import { HydratedDocument } from 'mongoose';
import { baseSchemaOptions } from '../../../common/schemas/base-schema-options';
import { WaAlertTopics, defaultWaAlertTopics } from '../../wa-alerts/wa-alert-fields';

/** Assuntos dos avisos por WhatsApp; cada um é um toggle do perfil. */
@Schema({ _id: false })
export class UserWhatsappAlerts implements WaAlertTopics {
  /** Atendimento da Central: conversa nova, transferência e cliente esperando. */
  @Prop({ type: Boolean, default: true })
  attendance: boolean;

  /** Tarefa atribuída ao usuário. */
  @Prop({ type: Boolean, default: true })
  assigned: boolean;

  /** Menção em comentário. */
  @Prop({ type: Boolean, default: true })
  mentions: boolean;

  /** Resumo diário dos prazos. */
  @Prop({ type: Boolean, default: true })
  dueDates: boolean;
}

export const UserWhatsappAlertsSchema = SchemaFactory.createForClass(UserWhatsappAlerts);

export const USER_THEMES = ['dark', 'light', 'system'] as const;
export type UserTheme = (typeof USER_THEMES)[number];

export const DEFAULT_TIMEZONE = 'America/Fortaleza';
export const DEFAULT_LOCALE = 'pt-BR';
export const DEFAULT_THEME: UserTheme = 'dark';

export const AUTH_PROVIDERS = ['password', 'google'] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

@Schema({ collection: 'users', ...baseSchemaOptions })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  /** Optional: an account created with Google only has a password after setting one. */
  @ApiHideProperty()
  @Prop({ select: false })
  passwordHash?: string;

  /** `sub` of the Google account linked to this user. */
  @Prop({ unique: true, sparse: true })
  googleId?: string;

  @Prop({ type: [String], enum: AUTH_PROVIDERS, default: ['password'] })
  authProviders: AuthProvider[];

  @Prop()
  avatarUrl?: string;

  @Prop({ default: DEFAULT_TIMEZONE })
  timezone: string;

  @Prop({ default: DEFAULT_LOCALE })
  locale: string;

  @Prop({ type: String, enum: USER_THEMES, default: DEFAULT_THEME })
  theme: UserTheme;

  /**
   * "WhatsApp para alertas": número em E.164, só dígitos. Vazio desliga todo
   * aviso por WhatsApp para esta conta.
   */
  @Prop({ type: String, default: '', trim: true, index: true })
  whatsappAlertPhone: string;

  @Prop({ type: UserWhatsappAlertsSchema, default: () => defaultWaAlertTopics() })
  whatsappAlerts: UserWhatsappAlerts;

  @Prop()
  lastLoginAt?: Date;
}

export type UserDocument = HydratedDocument<User>;

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    const plain = ret as unknown as Record<string, unknown>;
    plain.id = String(plain._id);
    delete plain._id;
    delete plain.__v;
    delete plain.passwordHash;
    return plain;
  },
});
