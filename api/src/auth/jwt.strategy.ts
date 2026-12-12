import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from './auth.service.js';
import { JwtPayload, SafeUser } from './auth.types.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<SafeUser> {
    if (
      !payload.sub ||
      typeof payload.sub !== 'string' ||
      (payload.sessionVersion !== undefined &&
        (!Number.isSafeInteger(payload.sessionVersion) ||
          payload.sessionVersion < 0))
    ) {
      throw new UnauthorizedException('Authentication is required.');
    }
    return this.authService.getAuthenticatedUser(
      payload.sub,
      payload.sessionVersion ?? 0,
    );
  }
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes.');
  }
  return secret;
}
