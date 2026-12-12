import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { CollectionAssignment } from '../assignments/entities/collection-assignment.entity.js';
import { AssignmentStatus } from '../common/assignment-status.enum.js';
import { getDatabaseTime } from '../common/database-helpers.js';
import { ReservationStatus } from '../common/reservation-status.enum.js';
import { DonationStatus } from '../donations/donation-status.enum.js';
import { Donation } from '../donations/entities/donation.entity.js';
import { Reservation } from './entities/reservation.entity.js';

const SWEEP_INTERVAL_MS = 60_000;
const BATCH_SIZE = 100;
const MAX_BATCHES_PER_SWEEP = 10;

@Injectable()
export class ReservationExpiryService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ReservationExpiryService.name);
  private timer?: ReturnType<typeof setInterval>;
  private expiryRun?: Promise<void>;

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap() {
    await this.runScheduledSweep();
    this.timer = setInterval(() => {
      void this.runScheduledSweep();
    }, SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.expiryRun?.catch(() => undefined);
  }

  expireOverdueDonations() {
    this.expiryRun ??= this.sweep().finally(() => {
      this.expiryRun = undefined;
    });
    return this.expiryRun;
  }

  private async runScheduledSweep() {
    try {
      await this.expireOverdueDonations();
    } catch (error) {
      this.logger.error(
        'Could not expire overdue donations',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async sweep() {
    for (let batch = 0; batch < MAX_BATCHES_PER_SWEEP; batch++) {
      const expired = await this.expireBatch();
      if (expired < BATCH_SIZE) {
        return;
      }
    }
  }

  private expireBatch() {
    return this.dataSource.transaction(async (manager) => {
      const now = await getDatabaseTime(manager);
      const donations = await manager
        .getRepository(Donation)
        .createQueryBuilder('donation')
        .select('donation.id')
        .where('donation.status IN (:...statuses)', {
          statuses: [DonationStatus.AVAILABLE, DonationStatus.RESERVED],
        })
        .andWhere('donation.pickupDeadline <= :now', { now })
        // Older pickups left the donation status at RESERVED.
        .andWhere(
          (query) => {
            const pickedUpReservation = query
              .subQuery()
              .select('1')
              .from(Reservation, 'collected')
              .where('collected.donationId = donation.id')
              .andWhere('collected.status = :pickedUp')
              .getQuery();
            return `NOT EXISTS ${pickedUpReservation}`;
          },
          { pickedUp: ReservationStatus.PICKED_UP },
        )
        .orderBy('donation.pickupDeadline', 'ASC')
        .addOrderBy('donation.id', 'ASC')
        .limit(BATCH_SIZE)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();
      const donationIds = donations.map(({ id }) => id);
      if (donationIds.length === 0) {
        return 0;
      }

      const reservations = await manager
        .getRepository(Reservation)
        .createQueryBuilder('reservation')
        .select('reservation.id')
        .where({
          donationId: In(donationIds),
          status: In([ReservationStatus.RESERVED, ReservationStatus.ASSIGNED]),
        })
        .orderBy('reservation.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();
      const reservationIds = reservations.map(({ id }) => id);
      if (reservationIds.length > 0) {
        await manager.update(
          CollectionAssignment,
          {
            reservationId: In(reservationIds),
            status: In([AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED]),
          },
          { status: AssignmentStatus.CANCELLED, endedAt: now },
        );
        await manager.update(Reservation, reservationIds, {
          status: ReservationStatus.EXPIRED,
        });
      }
      await manager.update(Donation, donationIds, {
        status: DonationStatus.EXPIRED,
      });
      return donationIds.length;
    });
  }
}
