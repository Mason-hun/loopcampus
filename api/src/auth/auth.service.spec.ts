import { jest } from '@jest/globals';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { EmailDeliveryService } from './email-delivery.service';
import { SafeUser } from './auth.types';

describe('AuthService', () => {
  const safeUser: SafeUser = {
    id: 'user_1',
    fullName: 'Amina Student',
    email: 'amina@kisiiuniversity.ac.ke',
    institution: 'Kisii University',
    emailVerified: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const prismaMock = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const emailMock = {
    assertConfigured: jest.fn(),
    sendVerificationEmail: jest.fn(),
  };
  const jwtService = new JwtService({
    secret: 'unit-test-only-secret-with-at-least-32-bytes',
    signOptions: { expiresIn: 900 },
  });
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      prismaMock as unknown as PrismaService,
      emailMock as unknown as EmailDeliveryService,
      jwtService,
    );
  });

  it('normalizes registration email, hashes the password and returns only safe user data', async () => {
    prismaMock.user.create.mockResolvedValue(safeUser);

    const result = await service.register({
      fullName: ' Amina Student ',
      email: ' AMINA@KisiiUniversity.ac.ke ',
      password: 'SecurePassword123!',
    });

    const createCall = prismaMock.user.create.mock.calls[0][0];
    expect(createCall.data.email).toBe('amina@kisiiuniversity.ac.ke');
    expect(createCall.data.fullName).toBe('Amina Student');
    expect(createCall.data.passwordHash).not.toBe('SecurePassword123!');
    await expect(
      bcrypt.compare('SecurePassword123!', createCall.data.passwordHash),
    ).resolves.toBe(true);
    expect(createCall.data.emailVerificationTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(createCall.data.emailVerificationExpiresAt.getTime()).toBeGreaterThan(
      Date.now(),
    );
    const mailedToken = emailMock.sendVerificationEmail.mock.calls[0][1];
    expect(createCall.data.emailVerificationTokenHash).not.toBe(mailedToken);
    expect(result.user).toEqual(safeUser);
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('emailVerificationTokenHash');
  });

  it('rejects a duplicate email using the database unique constraint result', async () => {
    prismaMock.user.create.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.register({
        fullName: 'Amina Student',
        email: safeUser.email,
        password: 'SecurePassword123!',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects email addresses outside the approved university domain', async () => {
    await expect(
      service.register({
        fullName: 'Amina Student',
        email: 'amina@example.com',
        password: 'SecurePassword123!',
      }),
    ).rejects.toThrow('Use an email address at kisiiuniversity.ac.ke.');
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('rejects passwords exceeding bcrypt byte limits', async () => {
    await expect(
      service.register({
        fullName: 'Amina Student',
        email: safeUser.email,
        password: 'é'.repeat(40),
      }),
    ).rejects.toThrow('Password must be at most 72 bytes.');
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('consumes a valid verification token atomically and clears its stored hash', async () => {
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.verifyEmail('a'.repeat(43))).resolves.toEqual({
      message: 'Email verified. You may now log in.',
    });

    const updateCall = prismaMock.user.updateMany.mock.calls[0][0];
    expect(updateCall.where.emailVerificationTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(updateCall.where.emailVerificationTokenHash).not.toBe('a'.repeat(43));
    expect(updateCall.where.emailVerificationExpiresAt.gt).toBeInstanceOf(Date);
    expect(updateCall.data).toEqual({
      emailVerified: true,
      emailVerificationTokenHash: null,
      emailVerificationExpiresAt: null,
    });
  });

  it.each(['expired', 'already used'])('rejects a %s verification token', async () => {
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.verifyEmail('b'.repeat(43))).rejects.toThrow(
      'Verification token is invalid or expired.',
    );
  });

  it('rejects login for an unverified account', async () => {
    const passwordHash = await bcrypt.hash('SecurePassword123!', 4);
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      passwordHash,
      emailVerified: false,
    });

    await expect(
      service.login({ email: safeUser.email, password: 'SecurePassword123!' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('logs in verified users and returns a valid JWT with no sensitive user fields', async () => {
    const passwordHash = await bcrypt.hash('SecurePassword123!', 4);
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      passwordHash,
      emailVerified: true,
    });

    const result = await service.login({
      email: safeUser.email,
      password: 'SecurePassword123!',
    });

    await expect(jwtService.verifyAsync(result.accessToken)).resolves.toEqual({
      sub: safeUser.id,
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(result.user.emailVerified).toBe(true);
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('emailVerificationTokenHash');
  });
});
