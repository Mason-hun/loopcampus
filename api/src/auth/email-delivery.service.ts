import { Injectable, ServiceUnavailableException } from '@nestjs/common';

interface EmailRecipient {
  email: string;
  fullName: string;
}

interface EmailConfiguration {
  apiKey: string;
  from: string;
  frontendUrl: URL;
}

@Injectable()
export class EmailDeliveryService {
  assertConfigured(): void {
    this.getConfiguration();
  }

  async sendVerificationEmail(
    user: EmailRecipient,
    token: string,
  ): Promise<void> {
    const config = this.getConfiguration();
    const verificationUrl = new URL('/verify-email', config.frontendUrl);
    verificationUrl.searchParams.set('token', token);
    const safeName = escapeHtml(user.fullName);
    const link = escapeHtml(verificationUrl.toString());

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: config.from,
          to: [user.email],
          subject: 'Verify your LoopCampus email',
          text: `Hello ${user.fullName}, verify your email by opening: ${verificationUrl.toString()}`,
          html: `<p>Hello ${safeName},</p><p>Verify your LoopCampus email to finish creating your account.</p><p><a href="${link}">Verify email</a></p><p>This link expires in 30 minutes and can only be used once.</p>`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Verification email could not be sent. Please try again later.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Verification email could not be sent. Please try again later.',
      );
    }
  }

  async sendPasswordResetEmail(
    user: EmailRecipient,
    token: string,
  ): Promise<void> {
    const config = this.getConfiguration();
    const resetUrl = new URL('/reset-password', config.frontendUrl);
    resetUrl.hash = new URLSearchParams({ token }).toString();
    const safeName = escapeHtml(user.fullName);
    const link = escapeHtml(resetUrl.toString());

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: config.from,
          to: [user.email],
          subject: 'Reset your LoopCampus password',
          text: `Hello ${user.fullName}, reset your LoopCampus password by opening: ${resetUrl.toString()}`,
          html: `<p>Hello ${safeName},</p><p>We received a request to reset your LoopCampus password.</p><p><a href="${link}">Reset password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.</p>`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Password reset email could not be sent. Please try again later.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Password reset email could not be sent. Please try again later.',
      );
    }
  }

  private getConfiguration(): EmailConfiguration {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const configuredFrontendUrl = process.env.FRONTEND_URL;

    if (!apiKey || !from || !configuredFrontendUrl) {
      throw new ServiceUnavailableException(
        'Email verification is not configured.',
      );
    }

    let frontendUrl: URL;
    try {
      frontendUrl = new URL(configuredFrontendUrl);
    } catch {
      throw new ServiceUnavailableException(
        'Email verification is not configured.',
      );
    }

    if (!['http:', 'https:'].includes(frontendUrl.protocol)) {
      throw new ServiceUnavailableException(
        'Email verification is not configured.',
      );
    }

    return { apiKey, from, frontendUrl };
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}
