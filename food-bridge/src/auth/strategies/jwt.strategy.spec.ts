import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { UserRole } from '../../common/user-role.enum.js';
import type { UsersService } from '../../users/users.service.js';
import { JwtStrategy } from './jwt.strategy.js';

const claims = {
  userId: '1ca93df8-a3a6-4759-abe5-d18923231397',
  userRole: UserRole.VOLUNTEER,
};

function buildStrategy(active: boolean) {
  const isActiveUser = vi
    .fn<UsersService['isActiveUser']>()
    .mockResolvedValue(active);
  const userLookup: Pick<UsersService, 'isActiveUser'> = { isActiveUser };
  const strategy = new JwtStrategy(
    new ConfigService({ JWT_SECRET: 'test-key-for-passport-jwt-validation' }),
    userLookup as UsersService,
  );
  return { strategy, isActiveUser };
}

describe('JwtStrategy', () => {
  it('returns claims only after verifying an active account with the same role', async () => {
    const { strategy, isActiveUser } = buildStrategy(true);

    await expect(strategy.validate(claims)).resolves.toEqual(claims);
    expect(isActiveUser).toHaveBeenCalledWith(claims.userId, claims.userRole);
  });

  it('rejects a token whose account was deleted or whose role has changed', async () => {
    const { strategy } = buildStrategy(false);

    await expect(strategy.validate(claims)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects invalid user identifiers before querying the database', async () => {
    const { strategy, isActiveUser } = buildStrategy(true);

    await expect(
      strategy.validate({ ...claims, userId: 'invalid' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(isActiveUser).not.toHaveBeenCalled();
  });
});
