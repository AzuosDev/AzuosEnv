import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../users/schemas/user.schema';
import {
  WorkspaceMember,
  WorkspaceMemberSchema,
} from '../workspaces/schemas/workspace-member.schema';
import { WaAccess, WaAccessSchema } from './schemas/wa-access.schema';
import { WaBotRule, WaBotRuleSchema } from './schemas/wa-bot-rule.schema';
import { WaBotSettings, WaBotSettingsSchema } from './schemas/wa-bot-settings.schema';
import { WaConnection, WaConnectionSchema } from './schemas/wa-connection.schema';
import { WaContact, WaContactSchema } from './schemas/wa-contact.schema';
import { WaConversation, WaConversationSchema } from './schemas/wa-conversation.schema';
import { WaMessage, WaMessageSchema } from './schemas/wa-message.schema';
import { WaQuickReply, WaQuickReplySchema } from './schemas/wa-quick-reply.schema';
import { WhatsappAccessService } from './whatsapp-access.service';
import { WhatsappTeamNumbersService } from './whatsapp-team-numbers.service';

/**
 * Collections of the whatsapp module. Separate from WhatsappModule so the realtime
 * gateway can check the access of a room without a circular dependency.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WaAccess.name, schema: WaAccessSchema },
      { name: WaConnection.name, schema: WaConnectionSchema },
      { name: WaContact.name, schema: WaContactSchema },
      { name: WaConversation.name, schema: WaConversationSchema },
      { name: WaMessage.name, schema: WaMessageSchema },
      { name: WaBotSettings.name, schema: WaBotSettingsSchema },
      { name: WaBotRule.name, schema: WaBotRuleSchema },
      { name: WaQuickReply.name, schema: WaQuickReplySchema },
      { name: WorkspaceMember.name, schema: WorkspaceMemberSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [WhatsappAccessService, WhatsappTeamNumbersService],
  exports: [MongooseModule, WhatsappAccessService, WhatsappTeamNumbersService],
})
export class WhatsappDataModule {}
