import bcrypt from 'bcrypt';
import { isEmail } from 'class-validator';
import { isUniqueViolation } from '../common/database-helpers.js';
import { UserRole } from '../common/user-role.enum.js';
import dataSource from '../database/data-source.js';
import { User } from '../users/entities/user.entity.js';

async function createAdmin() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim();
  const phone = process.env.ADMIN_PHONE?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!name || !email || !isEmail(email) || !phone) {
    throw new Error(
      'Provide ADMIN_NAME, a valid ADMIN_EMAIL, and ADMIN_PHONE.',
    );
  }
  if (!password || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new Error(
      'ADMIN_PASSWORD must have at least 8 characters and at most 72 UTF-8 bytes.',
    );
  }

  await dataSource.initialize();
  try {
    const account = await dataSource.getRepository(User).save({
      name,
      email,
      phone,
      password: await bcrypt.hash(password, 10),
      role: UserRole.ADMIN,
    });
    console.log(`Admin created (${account.userId}).`);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new Error(
        'An account already uses this email address or phone number.',
      );
    }
    throw error;
  } finally {
    await dataSource.destroy();
  }
}

try {
  await createAdmin();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Admin creation failed.',
  );
  process.exitCode = 1;
}
