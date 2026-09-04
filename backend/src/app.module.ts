import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { AuthMiddleware } from './auth/middlewares/auth.middleware';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { StaffModule } from './staff/staff.module';
import { QualificationModule } from './qualification/qualification.module';
import { ShiftModule } from './shift/shift.module';
import { LeaveModule } from './leave/leave.module';
import { RouterModule } from './router/router.module';
import { EmergencyModule } from './emergency/emergency.module';
import { TheatreModule } from './theatre/theatre.module';
import { ConfigModule } from './config/config.module';
import { NotificationModule } from './notification/notification.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { ReportModule } from './report/report.module';
import { AuditModule } from './audit/audit.module';
import { IntegrationModule } from './integration/integration.module';
import { LoggerModule } from './logger/logger.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { PerformanceTelemetryInterceptor } from './common/interceptors/performance-telemetry.interceptor';
import { CustomThrottlerGuard } from './common/guards/custom-throttler.guard';
import { MaintenanceModeGuard } from './common/guards/maintenance-mode.guard';
import { BackupModule } from './backup/backup.module';
import { AssignmentsModule } from './users/assignments.module';
import { CArmModule } from './carm/carm.module';
import { HealthModule } from './health/health.module';
import { WebSocketModule } from './websocket/websocket.module';
import { MigrationModule } from './migration/migration.module';
import { GoLiveModule } from './go-live/go-live.module';
import { RedisModule } from './redis/redis.module';
import { WorkflowModule } from './workflow/workflow.module';
import { EquipmentModule } from './equipment/equipment.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    AssignmentsModule,
    CArmModule,
    HealthModule,
    WebSocketModule,
    GoLiveModule,
    RedisModule,
    StaffModule,
    QualificationModule,
    ShiftModule,
    LeaveModule,
    RouterModule,
    EmergencyModule,
    TheatreModule,
    ConfigModule,
    EquipmentModule,
    NotificationModule,
    AnalyticsModule,
    ReportModule,
    AuditModule,
    IntegrationModule,
    LoggerModule,
    WorkflowModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'public',
        ttl: 60000,
        limit: 120,
      },
      {
        name: 'authenticated',
        ttl: 60000,
        limit: 600,
      },
      {
        name: 'auth_public',
        ttl: 60000,
        limit: 60,
      },
      {
        name: 'auth_authenticated',
        ttl: 60000,
        limit: 60,
      },
    ]),
    BackupModule,
    MigrationModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: PerformanceTelemetryInterceptor,
    },
    {
      provide: APP_GUARD,
      useClass: MaintenanceModeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CustomThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes('*');
  }
}
