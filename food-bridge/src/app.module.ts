import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { DonorProfileModule } from './donor-profile/donor-profile.module.js';
import { NgoProfileModule } from './ngo-profile/ngo-profile.module.js';
import { VolunteerProfileModule } from './volunteer-profile/volunteer-profile.module.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerMiddleware } from './common/middleware/logger.middleware.js';
import { FoodCategoriesModule } from './food-categories/food-categories.module.js';
import { DonationsModule } from './donations/donations.module.js';
import { NgoVolunteersModule } from './ngo-volunteers/ngo-volunteers.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { AssignmentsModule } from './assignments/assignments.module.js';
import { DeliveryRecordsModule } from './delivery-records/delivery-records.module.js';
import { NgoReportsModule } from './ngo-reports/ngo-reports.module.js';
import { AdminModule } from './admin/admin.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { validateEnvironment } from './configuration.js';
import { postgresOptions } from './database/database-options.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    AuthModule,
    UsersModule,
    DonorProfileModule,
    NgoProfileModule,
    VolunteerProfileModule,
    FoodCategoriesModule,
    DonationsModule,
    NgoVolunteersModule,
    ReservationsModule,
    AssignmentsModule,
    DeliveryRecordsModule,
    NgoReportsModule,
    AdminModule,
    OrganizationsModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...postgresOptions((key) => config.get<string>(key)),
        autoLoadEntities: true,
        synchronize: config.get<string>('DB_SYNC') === 'true',
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
