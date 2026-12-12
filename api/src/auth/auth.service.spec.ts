import { jest } from '@jest/globals';
import { createHash } from 'node:crypto';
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
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const emailMock = {
    assertConfigured: jest.fn(),
    sendVerificationEmail: jest.fn(),
    sendPasswordResetEmail: jest.fn(),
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

  afterEach(() => {
    jest.useRealTimers();
  });

  async function requestPasswordReset(email: string) {
    jest.useFakeTimers();
    const request = service.requestPasswordReset(email);
    await jest.advanceTimersByTimeAsync(5_000);
    return request;
  }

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

  it('stores only a hashed, expiring password-reset token and sends a generic response', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      emailVerified: true,
      passwordResetRequestedAt: null,
    });
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    emailMock.sendPasswordResetEmail.mockResolvedValue(undefined);

    const result = await requestPasswordReset(
      ' AMINA@KisiiUniversity.ac.ke ',
    );

    const updateCall = prismaMock.user.updateMany.mock.calls[0][0];
    const emailedToken = emailMock.sendPasswordResetEmail.mock.calls[0][1];
    expect(result.message).toContain('If an eligible account exists');
    expect(updateCall.data.passwordResetTokenHash).toBe(
      createHash('sha256').update(emailedToken).digest('hex'),
    );
    expect(updateCall.data.passwordResetTokenHash).not.toBe(emailedToken);
    expect(updateCall.data.passwordResetExpiresAt.getTime()).toBeGreaterThan(
      Date.now(),
    );
    expect(updateCall.data.passwordResetRequestedAt).toBeInstanceOf(Date);
    expect(emailedToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(emailMock.sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: safeUser.email }),
      emailedToken,
    );
  });

  it('returns the same password-reset response for an unknown account', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    const result = await requestPasswordReset(
      'unknown@kisiiuniversity.ac.ke',
    );

    expect(result.message).toContain('If an eligible account exists');
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
    expect(emailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('does not send another reset email during the per-account cooldown', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      emailVerified: true,
      passwordResetRequestedAt: new Date(),
    });

    await requestPasswordReset(safeUser.email);

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
    expect(emailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown account', false],
    ['eligible account', true],
  ])('applies the same minimum response duration for an %s', async (_, eligible) => {
    jest.useFakeTimers();
    if (eligible) {
      prismaMock.user.findUnique.mockResolvedValue({
        ...safeUser,
        emailVerified: true,
        passwordResetRequestedAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
      emailMock.sendPasswordResetEmail.mockResolvedValue(undefined);
    } else {
      prismaMock.user.findUnique.mockResolvedValue(null);
    }

    let settled = false;
    const request = service
      .requestPasswordReset(safeUser.email)
      .then((result) => {
        settled = true;
        return result;
      });

    await jest.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(4_999);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await expect(request).resolves.toEqual({
      message:
        'If an eligible account exists for that email, a password reset link has been sent.',
    });
  });

  it('hashes the new password and atomically consumes a valid reset token', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: safeUser.id });
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.resetPassword('a'.repeat(43), 'NewSecurePassword123!'),
    ).resolves.toEqual({
      message: 'Your password has been reset. You may now log in.',
    });

    const findCall = prismaMock.user.findFirst.mock.calls[0][0];
    const updateCall = prismaMock.user.updateMany.mock.calls[0][0];
    expect(findCall.where.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(findCall.where.passwordResetExpiresAt.gt).toBeInstanceOf(Date);
    expect(updateCall.where.passwordResetTokenHash).toBe(
      findCall.where.passwordResetTokenHash,
    );
    expect(updateCall.data.passwordResetTokenHash).toBeNull();
    expect(updateCall.data.passwordResetExpiresAt).toBeNull();
    expect(updateCall.data.sessionVersion).toEqual({ increment: 1 });
    await expect(
      bcrypt.compare('NewSecurePassword123!', updateCall.data.passwordHash),
    ).resolves.toBe(true);
  });

  it('rejects expired reset tokens before hashing or updating a password', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);

    await expect(
      service.resetPassword('b'.repeat(43), 'NewSecurePassword123!'),
    ).rejects.toThrow('Password reset token is invalid or expired.');

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it('rejects reuse after a reset token has been consumed', async () => {
    prismaMock.user.findFirst
      .mockResolvedValueOnce({ id: safeUser.id })
      .mockResolvedValueOnce(null);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await service.resetPassword('c'.repeat(43), 'NewSecurePassword123!');
    await expect(
      service.resetPassword('c'.repeat(43), 'AnotherSecurePassword123!'),
    ).rejects.toThrow('Password reset token is invalid or expired.');

    expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects login for an unverified account', async () => {
    const passwordHash = await bcrypt.hash('SecurePassword123!', 4);
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      passwordHash,
      emailVerified: false,
      sessionVersion: 0,
    });

    await expect(
      service.login({ email: safeUser.email, password: 'SecurePassword123!' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects authenticated requests with a stale session version', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
    ...safeUser,
    emailVerified: true,
    sessionVersion: 1,
    });

    await expect(
    service.getAuthenticatedUser(safeUser.id, 0),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prismaMock.user.findUnique.mock.calls[0][0].select.sessionVersion).toBe(
    true,
    );
  });

  it('logs in verified users and returns a valid JWT with no sensitive user fields', async () => {
    const passwordHash = await bcrypt.hash('SecurePassword123!', 4);
    prismaMock.user.findUnique.mockResolvedValue({
      ...safeUser,
      passwordHash,
      emailVerified: true,
    sessionVersion: 3,
    });

    const result = await service.login({
      email: safeUser.email,
      password: 'SecurePassword123!',
    });

    await expect(jwtService.verifyAsync(result.accessToken)).resolves.toEqual({
      sub: safeUser.id,
      sessionVersion: 3,
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(result.user.emailVerified).toBe(true);
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('emailVerificationTokenHash');
  });
});
