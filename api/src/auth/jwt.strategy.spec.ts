import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { JwtStrategy } from './jwt.strategy.js';
import { SafeUser } from './auth.types.js';

describe('JwtStrategy session version', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const safeUser: SafeUser = {
    id: 'user_1',
    fullName: 'Amina Student',
    email: 'amina@kisiiuniversity.ac.ke',
    institution: 'Kisii University',
    emailVerified: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const authServiceMock = {
    getAuthenticatedUser: jest.fn(
      async (_userId: string, _sessionVersion: number) => safeUser,
    ),
  };
  let strategy: JwtStrategy;

  beforeAll(() => {
    process.env.JWT_SECRET = 'jwt-strategy-test-secret-with-at-least-32-bytes';
  });

  beforeEach(() => {
    jest.clearAllMocks();
    strategy = new JwtStrategy(authServiceMock as unknown as AuthService);
  });

  afterAll(() => {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  it('accepts existing tokens without a version as version zero', async () => {
    await strategy.validate({ sub: safeUser.id });

    expect(authServiceMock.getAuthenticatedUser).toHaveBeenCalledWith(
      safeUser.id,
      0,
    );
  });

  it('passes the signed session version to authentication validation', async () => {
    await strategy.validate({ sub: safeUser.id, sessionVersion: 4 });

    expect(authServiceMock.getAuthenticatedUser).toHaveBeenCalledWith(
      safeUser.id,
      4,
    );
  });

  it('rejects malformed session versions before loading the user', async () => {
    await expect(
      strategy.validate({ sub: safeUser.id, sessionVersion: -1 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authServiceMock.getAuthenticatedUser).not.toHaveBeenCalled();
  });
});
