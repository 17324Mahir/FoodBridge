import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { NgoVolunteer } from './entities/ngo-volunteer.entity.js';
import { CollectionAssignment } from '../assignments/entities/collection-assignment.entity.js';
import { AssignmentStatus } from '../common/assignment-status.enum.js';
import { NgoProfile } from '../ngo-profile/entities/ngo-profile.entity.js';
import { VolunteerProfile } from '../volunteer-profile/entities/volunteer-profile.entity.js';
import { MembershipStatus } from '../common/membership-status.enum.js';
import { UserRole } from '../common/user-role.enum.js';
import { User } from '../users/entities/user.entity.js';
import type { AuthUser } from '../common/current-user.decorator.js';
import { InviteVolunteerDto } from './dto/invite-volunteer.dto.js';
import { QueryNgoVolunteersDto } from './dto/query-ngo-volunteers.dto.js';

@Injectable()
export class NgoVolunteersService {
  constructor(
    @InjectRepository(NgoVolunteer)
    private readonly ngoVolunteerRepository: Repository<NgoVolunteer>,
    @InjectRepository(NgoProfile)
    private readonly ngoProfileRepository: Repository<NgoProfile>,
    private readonly dataSource: DataSource,
  ) {}

  async invite(ngoId: string, dto: InviteVolunteerDto) {
    return this.dataSource.transaction(async (manager) => {
      const ngo = await this.lockNgoProfile(
        manager,
        ngoId,
        'pessimistic_write',
      );
      this.assertVerifiedNgo(ngo);

      let membership = await manager.findOne(NgoVolunteer, {
        where: { ngoId, volunteerId: dto.volunteerId },
        lock: { mode: 'pessimistic_write' },
      });

      await this.lockActiveUser(
        manager,
        dto.volunteerId,
        UserRole.VOLUNTEER,
        'Volunteer not found',
      );
      if (
        !(await manager.existsBy(VolunteerProfile, { userId: dto.volunteerId }))
      ) {
        throw new NotFoundException('Volunteer not found');
      }

      if (membership?.status === MembershipStatus.INVITED) {
        throw new ConflictException('This volunteer is already invited');
      }
      if (membership?.status === MembershipStatus.ACTIVE) {
        throw new ConflictException('This volunteer is already in your NGO');
      }

      membership ??= manager.create(NgoVolunteer, {
        ngoId,
        volunteerId: dto.volunteerId,
      });
      membership.status = MembershipStatus.INVITED;
      membership.invitedAt = new Date();
      membership.acceptedAt = null;
      membership.removedAt = null;
      await manager.save(membership);
      return this.toResponse(await this.getMembership(membership.id, manager));
    });
  }

  async findAll(user: AuthUser, query: QueryNgoVolunteersDto) {
    const skip = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Page is too large.');
    }
    const where: {
      ngoId?: string;
      volunteerId?: string;
      status?: MembershipStatus;
    } = {};

    if (user.userRole === UserRole.NGO) {
      where.ngoId = user.userId;
    }
    if (user.userRole === UserRole.VOLUNTEER) {
      where.volunteerId = user.userId;
    }
    if (query.status) {
      where.status = query.status;
    }

    const [memberships, total] = await this.ngoVolunteerRepository.findAndCount(
      {
        where: where,
        relations: { ngo: { user: true }, volunteer: { user: true } },
        order: { invitedAt: 'DESC', id: 'ASC' },
        skip,
        take: query.limit,
      },
    );

    const data = memberships.map((membership) => this.toResponse(membership));

    return {
      data: data,
      meta: {
        total: total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(user: AuthUser, id: string) {
    const membership = await this.getMembership(id);
    this.checkUserCanAccess(user, membership);
    return this.toResponse(membership);
  }

  accept(volunteerId: string, id: string) {
    return this.decideInvitation(volunteerId, id, MembershipStatus.ACTIVE);
  }

  decline(volunteerId: string, id: string) {
    return this.decideInvitation(volunteerId, id, MembershipStatus.DECLINED);
  }

  private async decideInvitation(
    volunteerId: string,
    id: string,
    status: MembershipStatus.ACTIVE | MembershipStatus.DECLINED,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const membership = await this.getLockedMembership(manager, id);
      if (membership.volunteerId !== volunteerId) {
        throw new ForbiddenException('This invitation is not for you');
      }
      if (membership.status !== MembershipStatus.INVITED) {
        throw new ConflictException(
          'Only an open invitation can be accepted or declined',
        );
      }
      if (status === MembershipStatus.ACTIVE) {
        const ngoActive = await manager.existsBy(User, {
          userId: membership.ngoId,
          role: UserRole.NGO,
        });
        if (!ngoActive) {
          throw new ConflictException('This NGO account is unavailable');
        }
        membership.acceptedAt = new Date();
      }
      membership.status = status;
      await manager.save(membership);
      return this.toResponse(await this.getMembership(id, manager));
    });
  }

  async remove(user: AuthUser, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const membership = await this.getLockedMembership(manager, id);
      this.checkUserCanAccess(user, membership);
      if (
        membership.status !== MembershipStatus.INVITED &&
        membership.status !== MembershipStatus.ACTIVE
      ) {
        throw new ConflictException('This membership is already closed');
      }

      const liveAssignment = await manager.existsBy(CollectionAssignment, {
        membershipId: id,
        status: In([AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED]),
      });
      if (liveAssignment) {
        throw new ConflictException(
          'This volunteer has a live collection task and cannot be removed now',
        );
      }

      membership.status = MembershipStatus.REMOVED;
      membership.removedAt = new Date();
      await manager.save(membership);
      return this.toResponse(await this.getMembership(id, manager));
    });
  }

  async checkNgoIsVerified(ngoId: string, manager?: EntityManager) {
    const ngo = manager
      ? await this.lockNgoProfile(manager, ngoId, 'pessimistic_read')
      : await this.ngoProfileRepository.findOne({
          where: { userId: ngoId, user: { role: UserRole.NGO } },
        });
    this.assertVerifiedNgo(ngo);
  }

  private async lockNgoProfile(
    manager: EntityManager,
    ngoId: string,
    mode: 'pessimistic_read' | 'pessimistic_write',
  ) {
    await this.lockActiveUser(
      manager,
      ngoId,
      UserRole.NGO,
      'NGO profile not found',
    );
    return manager.findOne(NgoProfile, {
      where: { userId: ngoId },
      lock: { mode },
    });
  }

  private assertVerifiedNgo(ngo: NgoProfile | null) {
    if (!ngo) {
      throw new NotFoundException('NGO profile not found');
    }
    if (ngo.verificationStatus !== 'VERIFIED') {
      throw new ForbiddenException('Your NGO is not verified by admin yet');
    }
  }

  private async lockActiveUser(
    manager: EntityManager,
    userId: string,
    role: UserRole,
    message: string,
  ) {
    const user = await manager.findOne(User, {
      select: { userId: true },
      where: { userId, role },
      lock: { mode: 'pessimistic_read' },
    });
    if (!user) {
      throw new NotFoundException(message);
    }
  }

  private async getLockedMembership(manager: EntityManager, id: string) {
    const membership = await manager.findOne(NgoVolunteer, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!membership) {
      throw new NotFoundException('Membership not found');
    }
    return membership;
  }

  private async getMembership(
    id: string,
    manager = this.ngoVolunteerRepository.manager,
  ) {
    const membership = await manager.findOne(NgoVolunteer, {
      where: { id },
      relations: { ngo: { user: true }, volunteer: { user: true } },
    });
    if (!membership) {
      throw new NotFoundException('Membership not found');
    }
    return membership;
  }

  private checkUserCanAccess(user: AuthUser, membership: NgoVolunteer) {
    if (user.userRole === UserRole.NGO && membership.ngoId !== user.userId) {
      throw new ForbiddenException('This membership is not from your NGO');
    }
    if (
      user.userRole === UserRole.VOLUNTEER &&
      membership.volunteerId !== user.userId
    ) {
      throw new ForbiddenException('This membership is not yours');
    }
  }

  private toResponse(membership: NgoVolunteer) {
    return {
      id: membership.id,
      status: membership.status,
      ngoId: membership.ngoId,
      ngoName: membership.ngo?.user?.name,
      volunteerId: membership.volunteerId,
      volunteerName: membership.volunteer?.user?.name,
      volunteerEmail: membership.volunteer?.user?.email,
      volunteerPhone: membership.volunteer?.user?.phone,
      invitedAt: membership.invitedAt,
      acceptedAt: membership.acceptedAt,
      removedAt: membership.removedAt,
    };
  }
}
