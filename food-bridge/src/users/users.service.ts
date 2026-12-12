import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { User } from './entities/user.entity.js';
import { EntityManager, In, Repository } from 'typeorm';
import { isEmail } from 'class-validator';
import { RegisterDto } from '../auth/dto/register.dto.js';
import { LoginDto } from '../auth/dto/login.dto.js';
import { InjectRepository } from '@nestjs/typeorm';
import { UpdateUserDto } from '../auth/dto/update-user.dto.js';
import { isUniqueViolation } from '../common/database-helpers.js';
import { UserRole } from '../common/user-role.enum.js';
import { AssignmentStatus } from '../common/assignment-status.enum.js';
import { ReservationStatus } from '../common/reservation-status.enum.js';
import { CollectionAssignment } from '../assignments/entities/collection-assignment.entity.js';
import { Reservation } from '../reservations/entities/reservation.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly userRepository: Repository<User>,
  ) {}

  async createUser(manager: EntityManager, dto: RegisterDto): Promise<User> {
    const userRepository = manager.getRepository(User);
    const user = userRepository.create(dto);
    return this.saveUser(userRepository, user);
  }

  isActiveUser(userId: string, role: UserRole): Promise<boolean> {
    return this.userRepository.existsBy({ userId, role });
  }

  async findUser(dto: LoginDto): Promise<User | null> {
    const emailOrPhone = dto.emailOrPhone;
    if (isEmail(emailOrPhone)) {
      const emailMatch = await this.userRepository.findOneBy({
        email: emailOrPhone,
      });
      if (emailMatch) return emailMatch;
    }
    return this.userRepository.findOneBy({ phone: emailOrPhone });
  }

  async getUserInfo(userId: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { userId },
      relations: {
        donorProfile: true,
        ngoProfile: true,
        volunteerProfile: true,
      },
      select: {
        userId: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        donorProfile: true,
        ngoProfile: true,
        volunteerProfile: true,
      },
    });
  }

  async updateUser(
    manager: EntityManager,
    userId: string,
    dto: UpdateUserDto,
  ): Promise<User> {
    const userRepository = manager.getRepository(User);
    const user = await userRepository.findOne({
      where: { userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) {
      throw new NotFoundException(`User not found!`);
    }

    if (dto.email !== undefined) user.email = dto.email;
    if (dto.phone !== undefined) user.phone = dto.phone;
    if (dto.name !== undefined) user.name = dto.name;

    return this.saveUser(userRepository, user);
  }

  softDeleteUser(userId: string, manager?: EntityManager): Promise<void> {
    const softDelete = (transaction: EntityManager) =>
      this.softDeleteActiveUser(transaction, userId);
    return manager
      ? softDelete(manager)
      : this.userRepository.manager.transaction(softDelete);
  }

  private async softDeleteActiveUser(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    const user = await manager.findOne(User, {
      select: { userId: true, role: true },
      where: { userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) {
      throw new NotFoundException('User not found!');
    }

    if (
      user.role === UserRole.NGO &&
      (await manager.existsBy(Reservation, {
        ngoId: userId,
        status: In([
          ReservationStatus.RESERVED,
          ReservationStatus.ASSIGNED,
          ReservationStatus.PICKED_UP,
        ]),
      }))
    ) {
      throw new ConflictException('This NGO has an active reservation.');
    }

    if (
      user.role === UserRole.VOLUNTEER &&
      (await manager.existsBy(CollectionAssignment, {
        membership: { volunteerId: userId },
        status: In([AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED]),
      }))
    ) {
      throw new ConflictException(
        'This volunteer has an active collection assignment.',
      );
    }

    await manager.softDelete(User, { userId });
  }

  private async saveUser(
    repository: Repository<User>,
    user: User,
  ): Promise<User> {
    try {
      return await repository.save(user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An account with this email or phone number already exists.',
        );
      }
      throw error;
    }
  }
}
