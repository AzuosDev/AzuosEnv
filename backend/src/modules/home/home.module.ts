import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module';
import { FavoritesModule } from '../favorites/favorites.module';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TasksModule } from '../tasks/tasks.module';
import { TimeModule } from '../time/time.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

/**
 * Só compõe o que os outros módulos já expõem: a Home não tem regra própria.
 */
@Module({
  imports: [
    CalendarModule,
    FavoritesModule,
    HierarchyModule,
    NotificationsModule,
    TasksModule,
    TimeModule,
    WorkspacesModule,
  ],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
