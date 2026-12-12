import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { isUUID } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRole } from '../../common/user-role.enum.js';
import { UsersService } from '../../users/users.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: { userId?: string; userRole?: UserRole } | null) {
    const { userId, userRole } = payload ?? {};
    if (
      !userId ||
      !isUUID(userId) ||
      !userRole ||
      !Object.values(UserRole).includes(userRole)
    ) {
      throw new UnauthorizedException('Invalid token claims.');
    }
    if (!(await this.usersService.isActiveUser(userId, userRole))) {
      throw new UnauthorizedException('Account is unavailable.');
    }

    return { userId, userRole };
  }
}
