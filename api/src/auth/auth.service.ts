import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  LoginDto,
  RegisterDto,
} from './auth.dto.js';
import { EmailDeliveryService } from './email-delivery.service.js';
import { JwtPayload, SafeUser } from './auth.types.js';

const UNIVERSITY_EMAIL_DOMAIN = 'kisiiuniversity.ac.ke';
const PASSWORD_HASH_ROUNDS = 12;
const TOKEN_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
const PASSWORD_RESET_RESPONSE_FLOOR_MS = 5_000;
const GENERIC_VERIFICATION_MESSAGE =
  'If an unverified account exists for that email, a verification message has been sent.';
const GENERIC_PASSWORD_RESET_MESSAGE =
  'If an eligible account exists for that email, a password reset link has been sent.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailDelivery: EmailDeliveryService,
    private readonly jwtService: JwtService,
  ) {}

  async register(input: RegisterDto): Promise<{ user: SafeUser; message: string }> {
    const email = normalizeEmail(input.email);
    assertUniversityEmail(email);
    assertBcryptPasswordLength(input.password);
    this.emailDelivery.assertConfigured();

    const passwordHash = await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS);
    const { token, tokenHash, expiresAt } = createToken(TOKEN_TTL_MS);

    let user: SafeUser;
    try {
      const created = await this.prisma.user.create({
        data: {
          fullName: input.fullName.trim(),
          email,
          passwordHash,
          emailVerified: false,
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: expiresAt,
        },
        select: safeUserSelect,
      });
      user = toSafeUser(created);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }

    await this.emailDelivery.sendVerificationEmail(user, token);
    return {
      user,
      message: 'Registration received. Check your university email to verify your account.',
    };
  }

  async verifyEmail(token: string): Promise<{ message: string }> {
    const tokenHash = hashToken(token);
    const result = await this.prisma.user.updateMany({
      where: {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { gt: new Date() },
        emailVerified: false,
      },
      data: {
        emailVerified: true,
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null,
      },
    });

    if (result.count !== 1) {
      throw new BadRequestException('Verification token is invalid or expired.');
    }

    return { message: 'Email verified. You may now log in.' };
  }

  async resendVerification(emailInput: string): Promise<{ message: string }> {
    const email = normalizeEmail(emailInput);
    if (isUniversityEmail(email)) {
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true, fullName: true, email: true, emailVerified: true },
      });

      if (user && !user.emailVerified) {
        this.emailDelivery.assertConfigured();
        const { token, tokenHash, expiresAt } = createToken(TOKEN_TTL_MS);
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: expiresAt,
          },
        });
        await this.emailDelivery.sendVerificationEmail(user, token);
      }
    }

    return { message: GENERIC_VERIFICATION_MESSAGE };
  }

  async requestPasswordReset(emailInput: string): Promise<{ message: string }> {
    const startedAt = Date.now();
    try {
      return await this.requestPasswordResetForEmail(emailInput);
    } finally {
      const remaining =
        PASSWORD_RESET_RESPONSE_FLOOR_MS - (Date.now() - startedAt);
      if (remaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, remaining));
      }
    }
  }

  private async requestPasswordResetForEmail(
    emailInput: string,
  ): Promise<{ message: string }> {
    const email = normalizeEmail(emailInput);
    if (!isUniversityEmail(email)) {
      return { message: GENERIC_PASSWORD_RESET_MESSAGE };
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        fullName: true,
        emailVerified: true,
        passwordResetRequestedAt: true,
      },
    });
    if (!user || !user.emailVerified) {
      return { message: GENERIC_PASSWORD_RESET_MESSAGE };
    }

    const now = new Date();
    const cooldownCutoff = new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS);
    if (
      user.passwordResetRequestedAt &&
      user.passwordResetRequestedAt > cooldownCutoff
    ) {
      return { message: GENERIC_PASSWORD_RESET_MESSAGE };
    }

    const { token, tokenHash, expiresAt } = createToken(TOKEN_TTL_MS);
    const reservation = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        emailVerified: true,
        OR: [
          { passwordResetRequestedAt: null },
          { passwordResetRequestedAt: { lte: cooldownCutoff } },
        ],
      },
      data: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
        passwordResetRequestedAt: now,
      },
    });
    if (reservation.count !== 1) {
      return { message: GENERIC_PASSWORD_RESET_MESSAGE };
    }

    try {
      await this.emailDelivery.sendPasswordResetEmail(user, token);
    } catch (error) {
      this.logger.error(
        'Password reset email delivery failed.',
        error instanceof Error ? error.stack : undefined,
      );
    }

    return { message: GENERIC_PASSWORD_RESET_MESSAGE };
  }

  async resetPassword(
    token: string,
    password: string,
  ): Promise<{ message: string }> {
    assertBcryptPasswordLength(password);
    const tokenHash = hashToken(token);
    const tokenRecord = await this.prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
        emailVerified: true,
      },
      select: { id: true },
    });
    if (!tokenRecord) {
      throw new BadRequestException('Password reset token is invalid or expired.');
    }

    const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
    const result = await this.prisma.user.updateMany({
      where: {
        id: tokenRecord.id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
        emailVerified: true,
      },
      data: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        sessionVersion: { increment: 1 },
      },
    });

    if (result.count !== 1) {
      throw new BadRequestException('Password reset token is invalid or expired.');
    }

    return { message: 'Your password has been reset. You may now log in.' };
  }

  async login(input: LoginDto): Promise<{
    accessToken: string;
    tokenType: 'Bearer';
    expiresIn: number;
    user: SafeUser;
  }> {
    const email = normalizeEmail(input.email);
    assertBcryptPasswordLength(input.password);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        ...safeUserSelect,
        passwordHash: true,
        sessionVersion: true,
      },
    });

    const passwordMatches = user
      ? await bcrypt.compare(input.password, user.passwordHash)
      : await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS).then(() => false);

    if (!user || !passwordMatches || !user.emailVerified) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const payload: JwtPayload = {
      sub: user.id,
      sessionVersion: user.sessionVersion,
    };
    const accessToken = await this.jwtService.signAsync(payload);
    const safeUser = toSafeUser(user);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 900,
      user: safeUser,
    };
  }

  async getAuthenticatedUser(
    userId: string,
    sessionVersion: number,
  ): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ...safeUserSelect, sessionVersion: true },
    });
    if (
      !user ||
      !user.emailVerified ||
      user.sessionVersion !== sessionVersion
    ) {
      throw new UnauthorizedException('Authentication is required.');
    }
    return toSafeUser(user);
  }
}

const safeUserSelect = {
  id: true,
  fullName: true,
  email: true,
  institution: true,
  emailVerified: true,
  createdAt: true,
  updatedAt: true,
} as const;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isUniversityEmail(email: string): boolean {
  return email.slice(email.lastIndexOf('@') + 1) === UNIVERSITY_EMAIL_DOMAIN;
}

function assertUniversityEmail(email: string): void {
  if (!isUniversityEmail(email)) {
    throw new BadRequestException(
      `Use an email address at ${UNIVERSITY_EMAIL_DOMAIN}.`,
    );
  }
}

function assertBcryptPasswordLength(password: string): void {
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new BadRequestException('Password must be at most 72 bytes.');
  }
}

function createToken(ttlMs: number): {
  token: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ttlMs),
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function toSafeUser(user: SafeUser): SafeUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    institution: user.institution,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
