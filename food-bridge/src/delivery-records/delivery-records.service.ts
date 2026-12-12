import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { DeliveryRecord } from './entities/delivery-record.entity.js';
import { Reservation } from '../reservations/entities/reservation.entity.js';
import { Donation } from '../donations/entities/donation.entity.js';
import { CollectionAssignment } from '../assignments/entities/collection-assignment.entity.js';
import { DeliveryStatus } from '../common/delivery-status.enum.js';
import { ReservationStatus } from '../common/reservation-status.enum.js';
import { AssignmentStatus } from '../common/assignment-status.enum.js';
import { DonationStatus } from '../donations/donation-status.enum.js';
import { DonationUnit } from '../donations/donation-unit.enum.js';
import { UserRole } from '../common/user-role.enum.js';
import type { AuthUser } from '../common/current-user.decorator.js';
import { getDatabaseTime } from '../common/database-helpers.js';
import { DisputeDeliveryDto } from './dto/dispute-delivery.dto.js';
import { QueryDeliveryRecordsDto } from './dto/query-delivery-records.dto.js';
import { ReportDeliveryDto } from './dto/report-delivery.dto.js';
import {
  DeliveryReviewDecision,
  ResolveDeliveryDto,
} from './dto/resolve-delivery.dto.js';

@Injectable()
export class DeliveryRecordsService {
  constructor(
    @InjectRepository(DeliveryRecord)
    private readonly deliveryRecordRepository: Repository<DeliveryRecord>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(user: AuthUser, query: QueryDeliveryRecordsDto) {
    const { status, reservationId, assignmentId, needsReview, page, limit } =
      query;
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Page is too large.');
    }

    const recordsQuery = this.deliveryRecordRepository
      .createQueryBuilder('delivery')
      .innerJoinAndSelect('delivery.reservation', 'reservation')
      .innerJoinAndSelect('reservation.donation', 'donation')
      .orderBy('delivery.reportedAt', 'DESC')
      .addOrderBy('delivery.id', 'ASC')
      .skip(skip)
      .take(limit);
    if (status) {
      recordsQuery.andWhere('delivery.status = :status', { status });
    }
    if (reservationId) {
      recordsQuery.andWhere('delivery.reservationId = :reservationId', {
        reservationId,
      });
    }
    if (assignmentId) {
      recordsQuery.andWhere('delivery.assignmentId = :assignmentId', {
        assignmentId,
      });
    }
    if (user.userRole === UserRole.NGO) {
      recordsQuery.andWhere('reservation.ngoId = :ngoId', {
        ngoId: user.userId,
      });
    }
    if (user.userRole === UserRole.VOLUNTEER) {
      recordsQuery.andWhere('delivery.reportedById = :volunteerId', {
        volunteerId: user.userId,
      });
    }
    if (needsReview !== undefined) {
      if (user.userRole !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Only admins can filter deliveries by review status',
        );
      }
      const reviewCondition = `
        (delivery.status = :disputed OR
          (delivery.status = :reported AND delivery.reportedAt > donation.declaredUseByAt))
      `;
      recordsQuery.andWhere(
        needsReview === 'true' ? reviewCondition : `NOT ${reviewCondition}`,
        {
          disputed: DeliveryStatus.DISPUTED,
          reported: DeliveryStatus.REPORTED,
        },
      );
    }

    const [records, total] = await recordsQuery.getManyAndCount();
    return {
      data: records.map((record) => this.toResponse(record)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(user: AuthUser, id: string) {
    const delivery = await this.getDelivery(id);
    if (
      (user.userRole === UserRole.NGO &&
        delivery.reservation.ngoId !== user.userId) ||
      (user.userRole === UserRole.VOLUNTEER &&
        delivery.reportedById !== user.userId)
    ) {
      throw new ForbiddenException('This delivery is not visible to you');
    }
    return this.toResponse(delivery);
  }

  // A volunteer reports the amount delivered after recording pickup.
  async report(
    volunteerId: string,
    assignmentId: string,
    dto: ReportDeliveryDto,
  ) {
    const queryRunner = this.dataSource.createQueryRunner();
    let deliveryId = '';

    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();

      const assignment = await queryRunner.manager.findOne(
        CollectionAssignment,
        {
          where: { id: assignmentId },
          relations: { membership: true, reservation: true },
        },
      );
      if (!assignment) throw new NotFoundException('Assignment not found');
      if (assignment.membership.volunteerId !== volunteerId) {
        throw new ForbiddenException('This assignment is not yours');
      }

      const donation = await queryRunner.manager.findOne(Donation, {
        where: { id: assignment.reservation.donationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!donation) throw new NotFoundException('Donation not found');

      const reservation = await queryRunner.manager.findOne(Reservation, {
        where: { id: assignment.reservationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!reservation) throw new NotFoundException('Reservation not found');

      const lockedAssignment = await queryRunner.manager.findOne(
        CollectionAssignment,
        {
          where: { id: assignmentId },
          lock: { mode: 'pessimistic_write' },
        },
      );
      if (!lockedAssignment)
        throw new NotFoundException('Assignment not found');
      if (lockedAssignment.membershipId !== assignment.membershipId) {
        throw new ForbiddenException('This assignment is not yours');
      }
      if (
        lockedAssignment.status !== AssignmentStatus.ACCEPTED ||
        reservation.status !== ReservationStatus.PICKED_UP
      ) {
        throw new ConflictException(
          'Pickup must be recorded before reporting delivery',
        );
      }

      const deliveredQuantity = Number(dto.deliveredQuantity);
      if (
        deliveredQuantity <= 0 ||
        deliveredQuantity > Number(donation.quantity)
      ) {
        throw new ConflictException(
          'Delivered quantity must be greater than zero and no more than the donated quantity',
        );
      }
      if (
        (donation.unit === DonationUnit.MEALS ||
          donation.unit === DonationUnit.BOXES) &&
        !Number.isInteger(deliveredQuantity)
      ) {
        throw new BadRequestException(
          'Delivered meals and boxes must be whole numbers.',
        );
      }

      const duplicate = await queryRunner.manager.findOne(DeliveryRecord, {
        where: { assignmentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (duplicate) {
        throw new ConflictException(
          'A delivery has already been reported for this assignment',
        );
      }

      const now = await getDatabaseTime(queryRunner);
      const record = queryRunner.manager.create(DeliveryRecord, {
        reservationId: reservation.id,
        assignmentId,
        reportedById: volunteerId,
        deliveredQuantity: dto.deliveredQuantity,
        recipientName: dto.recipientName,
        reportedAt: now,
        status: DeliveryStatus.REPORTED,
      });
      await queryRunner.manager.save(record);
      deliveryId = record.id;
      await queryRunner.commitTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      await queryRunner.release();
    }

    return this.toResponse(await this.getDelivery(deliveryId));
  }

  async confirm(ngoId: string, id: string) {
    const delivery = await this.getDelivery(id);
    if (delivery.reservation.ngoId !== ngoId) {
      throw new ForbiddenException('This delivery is not for your NGO');
    }

    await this.dataSource.transaction(async (manager) => {
      const {
        donation,
        reservation,
        assignment,
        record: lockedDelivery,
      } = await this.lockDeliveryCollection(manager, delivery);
      if (lockedDelivery.status !== DeliveryStatus.REPORTED) {
        throw new ConflictException(
          'Only a reported delivery can be confirmed',
        );
      }
      this.requirePickedUp(reservation, assignment);
      if (lockedDelivery.reportedAt > donation.declaredUseByAt) {
        throw new ConflictException(
          'This delivery was reported after the use-by time and needs admin review',
        );
      }

      const now = await getDatabaseTime(manager);
      await manager.update(DeliveryRecord, id, {
        status: DeliveryStatus.CONFIRMED,
        confirmedById: ngoId,
        confirmedAt: now,
      });

      await this.finishCollection(
        manager,
        lockedDelivery,
        reservation,
        now,
        now,
      );
    });

    return this.toResponse(await this.getDelivery(id));
  }

  async dispute(ngoId: string, id: string, dto: DisputeDeliveryDto) {
    const delivery = await this.getDelivery(id);
    if (delivery.reservation.ngoId !== ngoId) {
      throw new ForbiddenException('This delivery is not for your NGO');
    }

    const result = await this.deliveryRecordRepository.update(
      { id: id, status: DeliveryStatus.REPORTED },
      { status: DeliveryStatus.DISPUTED, disputeReason: dto.reason },
    );
    if (result.affected === 0) {
      throw new ConflictException('Only a reported delivery can be disputed');
    }

    const disputedDelivery = await this.getDelivery(id);
    return this.toResponse(disputedDelivery);
  }

  async resolve(adminId: string, id: string, dto: ResolveDeliveryDto) {
    if (
      dto.decision === DeliveryReviewDecision.REJECT &&
      dto.deliveredAt !== undefined
    ) {
      throw new BadRequestException(
        'deliveredAt is only accepted when confirming a delivery',
      );
    }

    const delivery = await this.getDelivery(id);
    await this.dataSource.transaction(async (manager) => {
      const { donation, reservation, assignment, record } =
        await this.lockDeliveryCollection(manager, delivery);
      if (!this.requiresAdminReview(record, donation)) {
        throw new ConflictException(
          'Only disputed deliveries and late reports can be reviewed',
        );
      }
      this.requirePickedUp(reservation, assignment);

      let deliveredAt: Date | null = null;
      if (dto.decision === DeliveryReviewDecision.CONFIRM) {
        if (!dto.deliveredAt) {
          throw new BadRequestException(
            'deliveredAt is required when confirming a delivery',
          );
        }
        deliveredAt = new Date(dto.deliveredAt);
        const earliestDelivery =
          reservation.pickedUpAt ??
          assignment.acceptedAt ??
          assignment.assignedAt;
        if (
          Number.isNaN(deliveredAt.getTime()) ||
          deliveredAt < earliestDelivery ||
          deliveredAt > donation.declaredUseByAt ||
          deliveredAt > record.reportedAt
        ) {
          throw new BadRequestException(
            'deliveredAt must be between pickup and the earlier of the report time or declared use-by time',
          );
        }
      }

      const now = await getDatabaseTime(manager);
      await manager.update(DeliveryRecord, id, {
        status: deliveredAt
          ? DeliveryStatus.CONFIRMED
          : DeliveryStatus.REJECTED,
        confirmedAt: deliveredAt ? now : null,
        reviewedById: adminId,
        reviewedAt: now,
        reviewReason: dto.reason,
      });
      await this.finishCollection(
        manager,
        record,
        reservation,
        now,
        deliveredAt,
      );
    });

    return this.toResponse(await this.getDelivery(id));
  }

  private async lockDeliveryCollection(
    manager: EntityManager,
    delivery: DeliveryRecord,
  ) {
    const donation = await manager.findOne(Donation, {
      where: { id: delivery.reservation.donationId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!donation) {
      throw new NotFoundException('Donation not found');
    }
    const reservation = await manager.findOne(Reservation, {
      where: { id: delivery.reservationId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    const assignment = await manager.findOne(CollectionAssignment, {
      where: { id: delivery.assignmentId, reservationId: reservation.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!assignment) {
      throw new NotFoundException('Assignment not found');
    }
    const record = await manager.findOne(DeliveryRecord, {
      where: { id: delivery.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!record) {
      throw new NotFoundException('Delivery record not found');
    }
    return { donation, reservation, assignment, record };
  }

  private requirePickedUp(
    reservation: Reservation,
    assignment: CollectionAssignment,
  ) {
    if (
      reservation.status !== ReservationStatus.PICKED_UP ||
      assignment.status !== AssignmentStatus.ACCEPTED
    ) {
      throw new ConflictException(
        'This collection is not awaiting delivery confirmation',
      );
    }
  }

  private async finishCollection(
    manager: EntityManager,
    record: DeliveryRecord,
    reservation: Reservation,
    endedAt: Date,
    deliveredAt: Date | null,
  ) {
    await manager.update(Reservation, reservation.id, {
      status: deliveredAt
        ? ReservationStatus.DELIVERED
        : ReservationStatus.FAILED,
      deliveredAt,
    });
    await manager.update(Donation, reservation.donationId, {
      status: deliveredAt ? DonationStatus.DELIVERED : DonationStatus.FAILED,
    });
    await manager.update(CollectionAssignment, record.assignmentId, {
      status: deliveredAt
        ? AssignmentStatus.COMPLETED
        : AssignmentStatus.CANCELLED,
      endedAt,
    });
  }

  private requiresAdminReview(delivery: DeliveryRecord, donation: Donation) {
    return (
      delivery.status === DeliveryStatus.DISPUTED ||
      (delivery.status === DeliveryStatus.REPORTED &&
        delivery.reportedAt > donation.declaredUseByAt)
    );
  }

  private async getDelivery(id: string) {
    const delivery = await this.deliveryRecordRepository.findOne({
      where: { id: id },
      relations: { reservation: { donation: true } },
    });
    if (!delivery) {
      throw new NotFoundException('Delivery record not found');
    }
    return delivery;
  }

  private toResponse(delivery: DeliveryRecord) {
    const donation = delivery.reservation.donation;
    return {
      id: delivery.id,
      status: delivery.status,
      reservationId: delivery.reservationId,
      reservationStatus: delivery.reservation.status,
      deliveredAt: delivery.reservation.deliveredAt,
      assignmentId: delivery.assignmentId,
      donationTitle: donation.title,
      unit: donation.unit,
      declaredUseByAt: donation.declaredUseByAt,
      deliveredQuantity: delivery.deliveredQuantity,
      recipientName: delivery.recipientName,
      reportedById: delivery.reportedById,
      reportedAt: delivery.reportedAt,
      confirmedById: delivery.confirmedById,
      confirmedAt: delivery.confirmedAt,
      disputeReason: delivery.disputeReason,
      reviewedById: delivery.reviewedById,
      reviewedAt: delivery.reviewedAt,
      reviewReason: delivery.reviewReason,
      requiresAdminReview: this.requiresAdminReview(delivery, donation),
    };
  }
}
