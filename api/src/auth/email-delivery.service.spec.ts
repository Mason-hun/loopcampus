import { jest } from '@jest/globals';
import { EmailDeliveryService } from './email-delivery.service.js';

describe('EmailDeliveryService password reset', () => {
  const originalConfig = {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.RESEND_FROM_EMAIL,
    frontendUrl: process.env.FRONTEND_URL,
  };
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    process.env.RESEND_API_KEY = 'test-resend-key';
    process.env.RESEND_FROM_EMAIL = 'LoopCampus <no-reply@example.com>';
    process.env.FRONTEND_URL = 'https://loopcampus.example';
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    restore('RESEND_API_KEY', originalConfig.apiKey);
    restore('RESEND_FROM_EMAIL', originalConfig.from);
    restore('FRONTEND_URL', originalConfig.frontendUrl);
  });

  it('sends the one-time token in the reset page fragment', async () => {
    const token = 'a'.repeat(43);
    const service = new EmailDeliveryService();

    await service.sendPasswordResetEmail(
      { email: 'student@kisiiuniversity.ac.ke', fullName: 'Ada & Student' },
      token,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({ method: 'POST' }),
    );
    const requestBody = fetchMock.mock.calls[0][1]?.body;
    if (typeof requestBody !== 'string') {
      throw new Error('Resend request body was not a string.');
    }
    const payload = JSON.parse(requestBody) as {
      to: string[];
      text: string;
      html: string;
    };
    const resetLink = payload.text.match(/https:\/\/\S+/)?.[0];
    expect(payload.to).toEqual(['student@kisiiuniversity.ac.ke']);
    expect(resetLink).toBeDefined();
    const resetUrl = new URL(resetLink!);
    expect(resetUrl.pathname).toBe('/reset-password');
    expect(resetUrl.search).toBe('');
    expect(new URLSearchParams(resetUrl.hash.slice(1)).get('token')).toBe(token);
    expect(payload.html).toContain('Ada &amp; Student');
  });
});

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
