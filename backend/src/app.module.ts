import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppLoggerModule } from './common/logging/logger.module';
import { MongoSanitizePipe } from './common/pipes/mongo-sanitize.pipe';
import { DisableSchedulersService } from './common/scheduling/disable-schedulers.service';
import { PerfInterceptor } from './common/logging/perf.interceptor';
import { AuditInterceptor } from './modules/audit/audit.interceptor';
import { AuditModule } from './modules/audit/audit.module';
import { ImportModule } from './modules/import/import.module';
import { ApiKeyScopeGuard } from './modules/api-keys/guards/api-key-scope.guard';
import { HttpThrottlerGuard } from './common/guards/http-throttler.guard';
import { envValidationSchema } from './config/env.validation';
import { isServerless } from './common/runtime';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { AutomationsModule } from './modules/automations/automations.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { ChatModule } from './modules/chat/chat.module';
import { CollaborationModule } from './modules/collaboration/collaboration.module';
import { DashboardsModule } from './modules/dashboards/dashboards.module';
import { DocsModule } from './modules/docs/docs.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { FieldsModule } from './modules/fields/fields.module';
import { FormsModule } from './modules/forms/forms.module';
import { GoalsModule } from './modules/goals/goals.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { HealthModule } from './modules/health/health.module';
import { HierarchyModule } from './modules/hierarchy/hierarchy.module';
import { HomeModule } from './modules/home/home.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PushModule } from './modules/push/push.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SearchModule } from './modules/search/search.module';
import { SprintsModule } from './modules/sprints/sprints.module';
import { TimeModule } from './modules/time/time.module';
import { TrashModule } from './modules/trash/trash.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { UsersModule } from './modules/users/users.module';
import { ViewsModule } from './modules/views/views.module';
import { WaAlertsModule } from './modules/wa-alerts/wa-alerts.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { WhiteboardsModule } from './modules/whiteboards/whiteboards.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: envValidationSchema,
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        // autoIndex liga uma verificacao de indice por model no primeiro uso: em
        // serverless isso se paga em todo cold start. Indices sao criados pelo
        // deploy/dev, nunca pela funcao.
        autoIndex: config.get<string>('NODE_ENV') !== 'production',
        maxPoolSize: 5,
        // O driver pinga cada nó do cluster a cada 10 s (padrão). Numa
        // instância serverless parada isso é a maior fatia da CPU cobrada sem
        // requisição nenhuma: medido, 281 ms/min com 10 s contra 157 ms/min
        // com 5 min. A troca de primário continua coberta, porque o driver
        // refaz a varredura na hora em que uma operação falha, e retryWrites e
        // retryReads repetem a operação.
        ...(isServerless() ? { heartbeatFrequencyMS: 300_000 } : {}),
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('THROTTLE_TTL') ?? 60_000,
            limit: config.get<number>('THROTTLE_LIMIT') ?? 120,
          },
        ],
      }),
    }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    AppLoggerModule,
    AuditModule,
    AuthModule,
    HealthModule,
    UsersModule,
    WorkspacesModule,
    HierarchyModule,
    HomeModule,
    TasksModule,
    CollaborationModule,
    FieldsModule,
    ViewsModule,
    NotificationsModule,
    PushModule,
    RealtimeModule,
    SearchModule,
    FavoritesModule,
    TrashModule,
    TimeModule,
    DashboardsModule,
    AutomationsModule,
    DocsModule,
    ChatModule,
    CalendarModule,
    GoalsModule,
    FormsModule,
    SprintsModule,
    AiModule,
    WhiteboardsModule,
    IntegrationsModule,
    JobsModule,
    WhatsappModule,
    WaAlertsModule,
    ImportModule,
  ],
  providers: [
    DisableSchedulersService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ApiKeyScopeGuard },
    { provide: APP_INTERCEPTOR, useClass: PerfInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    // Runs before the ValidationPipe: strips $ and dotted keys from every input.
    { provide: APP_PIPE, useClass: MongoSanitizePipe },
    {
      provide: APP_PIPE,
      useFactory: () =>
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
          transformOptions: { enableImplicitConversion: true },
        }),
    },
  ],
})
export class AppModule {}
