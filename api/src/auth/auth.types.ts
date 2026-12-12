export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  institution: string;
  emailVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface JwtPayload {
  sub: string;
  sessionVersion?: number;
}
