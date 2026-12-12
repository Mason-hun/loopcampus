import { jest } from '@jest/globals';
import { ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { EmailDeliveryService } from '../src/auth/email-delivery.service';

interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  institution: string;
  emailVerified: boolean;
  emailVerificationTokenHash: string | null;
  emailVerificationExpiresAt: Date | null;
  sessionVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

describe('Authentication HTTP flows (e2e)', () => {
  let app: INestApplication<App>;
  let users: StoredUser[];
  const verificationTokens = new Map<string, string>();
  const emailMock = {
    assertConfigured: jest.fn(),
    sendVerificationEmail: jest.fn(async (user: { email: string }, token: string) => {
      verificationTokens.set(user.email, token);
    }),
    sendPasswordResetEmail: jest.fn(),
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ??=
      'loopcampus-e2e-only-secret-with-at-least-32-bytes';
    const { AppModule } = await import('../src/app.module');
    users = [];
    const prismaMock = {
      user: {
        create: jest.fn(async ({ data }: { data: Omit<StoredUser, 'id' | 'createdAt' | 'updatedAt' | 'sessionVersion'> }) => {
          if (users.some((user) => user.email === data.email)) {
            throw { code: 'P2002' };
          }
          const now = new Date();
          const user: StoredUser = {
            ...data,
            id: `user_${users.length + 1}`,
            sessionVersion: 0,
            createdAt: now,
            updatedAt: now,
          };
          users.push(user);
          return safeUser(user);
        }),
        findUnique: jest.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
          const user = users.find(
            (candidate) =>
              (where.id !== undefined && candidate.id === where.id) ||
              (where.email !== undefined && candidate.email === where.email),
          );
          return user ? { ...user } : null;
        }),
        findFirst: jest.fn(async () => null),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<StoredUser> }) => {
          const user = users.find((candidate) => candidate.id === where.id);
          if (!user) throw new Error('Missing test user');
          Object.assign(user, data);
          return { ...user };
        }),
        updateMany: jest.fn(async ({ where, data }: { where: { emailVerificationTokenHash: string; emailVerificationExpiresAt: { gt: Date }; emailVerified: false }; data: Partial<StoredUser> }) => {
          const user = users.find(
            (candidate) =>
              candidate.emailVerificationTokenHash ===
                where.emailVerificationTokenHash &&
              candidate.emailVerificationExpiresAt !== null &&
              candidate.emailVerificationExpiresAt > where.emailVerificationExpiresAt.gt &&
              !candidate.emailVerified,
          );
          if (!user) return { count: 0 };
          Object.assign(user, data);
          return { count: 1 };
        }),
      },
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(EmailDeliveryService)
      .useValue(emailMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers a normalized university account without exposing hashes or raw tokens', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Amina Student',
        email: ' AMINA@KisiiUniversity.ac.ke ',
        password: 'SecurePassword123!',
      })
      .expect(201);

    expect(response.body.user.email).toBe('amina@kisiiuniversity.ac.ke');
    expect(response.body.user.emailVerified).toBe(false);
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.body.user).not.toHaveProperty('emailVerificationTokenHash');
    expect(users[0].passwordHash).not.toBe('SecurePassword123!');
    expect(users[0].emailVerificationTokenHash).not.toBe(
      verificationTokens.get(users[0].email),
    );
  });

  it('rejects duplicate normalized emails and invalid-domain/short-password registration', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Amina Student',
        email: 'amina@kisiiuniversity.ac.ke',
        password: 'SecurePassword123!',
      })
      .expect(409);

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Other Student',
        email: 'other@example.com',
        password: 'SecurePassword123!',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Other Student',
        email: 'other@kisiiuniversity.ac.ke',
        password: 'short',
      })
      .expect(400);
  });

  it('returns a generic response for an unknown password-reset email', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/forgot-password')
      .send({ email: 'unknown@kisiiuniversity.ac.ke' })
      .expect(200);

    expect(response.body.message).toBe(
      'If an eligible account exists for that email, a password reset link has been sent.',
    );
    expect(emailMock.sendPasswordResetEmail).not.toHaveBeenCalled();
  }, 10_000);

  it('rejects malformed or unavailable password-reset tokens', async () => {
    await request(app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'bad-token', password: 'NewSecurePassword123!' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/auth/reset-password')
      .send({ token: 'z'.repeat(43), password: 'NewSecurePassword123!' })
      .expect(400);
  });

  it('verifies an email once and rejects replay', async () => {
    const token = verificationTokens.get('amina@kisiiuniversity.ac.ke')!;

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ token })
      .expect(200);
    expect(users[0].emailVerified).toBe(true);
    expect(users[0].emailVerificationTokenHash).toBeNull();

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ token })
      .expect(400);
  });

  it('rejects expired verification tokens', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Expired Student',
        email: 'expired@kisiiuniversity.ac.ke',
        password: 'SecurePassword123!',
      })
      .expect(201);
    const user = users.find((candidate) => candidate.email.startsWith('expired@'))!;
    user.emailVerificationExpiresAt = new Date(Date.now() - 1);

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ token: verificationTokens.get(user.email) })
      .expect(400);
  });

  it('rejects unverified login, then issues a JWT for a verified account', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        fullName: 'Login Student',
        email: 'login@kisiiuniversity.ac.ke',
        password: 'SecurePassword123!',
      })
      .expect(201);

    const credentials = {
      email: 'login@kisiiuniversity.ac.ke',
      password: 'SecurePassword123!',
    };
    await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(401);

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ token: verificationTokens.get(credentials.email) })
      .expect(200);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(200);
    expect(login.body.accessToken).toEqual(expect.any(String));
    expect(login.body.user.passwordHash).toBeUndefined();

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body.email).toBe(credentials.email);
    expect(me.body.emailVerified).toBe(true);
    expect(me.body).not.toHaveProperty('passwordHash');
  });
});

function safeUser(user: StoredUser) {
  const {
    id,
    fullName,
    email,
    institution,
    emailVerified,
    createdAt,
    updatedAt,
  } = user;
  return { id, fullName, email, institution, emailVerified, createdAt, updatedAt };
}
