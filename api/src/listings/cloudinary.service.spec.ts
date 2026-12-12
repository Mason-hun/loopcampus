import { createHash } from 'node:crypto';
import { jest } from '@jest/globals';
import {
  BadGatewayException,
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';
import {
  CloudinaryService,
  MAX_LISTING_IMAGE_BYTES,
} from './cloudinary.service';

describe('CloudinaryService', () => {
  const originalConfig = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  };
  let service: CloudinaryService;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    process.env.CLOUDINARY_CLOUD_NAME = 'loopcampus-test';
    process.env.CLOUDINARY_API_KEY = '123456789012345';
    process.env.CLOUDINARY_API_SECRET = 'test-only-secret';
    service = new CloudinaryService();
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    restore('CLOUDINARY_CLOUD_NAME', originalConfig.cloudName);
    restore('CLOUDINARY_API_KEY', originalConfig.apiKey);
    restore('CLOUDINARY_API_SECRET', originalConfig.apiSecret);
  });

  it('forwards an exactly 8 MiB supported image using server-signed fixed-folder parameters', async () => {
    const file = { buffer: validPng(MAX_LISTING_IMAGE_BYTES), mimetype: 'image/png' };
    mockSuccessfulCloudinaryUpload(file.buffer.byteLength, 'png');

    const result = await service.uploadImage('owner-1', file);

    expect(result).toMatchObject({
      publicId: expect.stringMatching(/^owner-1_[0-9a-f-]{36}$/),
      secureUrl: expect.stringContaining('/image/upload/v123456/'),
      format: 'png',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/loopcampus-test/image/upload');
    const form = options?.body as FormData;
    expect(form.get('folder')).toBe('loopcampus/listings');
    expect(form.get('asset_folder')).toBe('loopcampus/listings');
    expect(form.get('allowed_formats')).toBe('jpg,png,webp');
    expect(form.get('api_key')).toBe('123456789012345');
    expect(form.get('signature')).toEqual(expect.any(String));
    expect(form.get('file')).toBeInstanceOf(Blob);
    expect((form.get('file') as Blob).size).toBe(MAX_LISTING_IMAGE_BYTES);
  });

  it('rejects files above 8 MiB before making any Cloudinary request', async () => {
    await expect(
      service.uploadImage('owner-1', {
        buffer: validPng(MAX_LISTING_IMAGE_BYTES + 1),
        mimetype: 'image/png',
      }),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['image/svg+xml', Buffer.from('<svg/>')],
    ['image/png', Buffer.from('not a png')],
    ['image/jpeg', validPng(16)],
  ])('rejects unsupported or spoofed file types (%s)', async (mimetype, buffer) => {
    await expect(service.uploadImage('owner-1', { buffer, mimetype })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an unverified Cloudinary response before returning association metadata', async () => {
    const buffer = validPng(16);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      bytes: buffer.byteLength,
      public_id: 'owner-1_550e8400-e29b-41d4-a716-446655440000',
      secure_url: 'https://res.cloudinary.com/loopcampus-test/image/upload/v123456/evil.png',
      version: 123456,
      signature: '0'.repeat(40),
      format: 'png',
    }), { status: 200 }));

    await expect(service.uploadImage('owner-1', { buffer, mimetype: 'image/png' })).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('surfaces Cloudinary transport and HTTP failures as service errors', async () => {
    const file = { buffer: validPng(16), mimetype: 'image/png' };
    fetchMock.mockRejectedValue(new Error('network detail'));
    await expect(service.uploadImage('owner-1', file)).rejects.toBeInstanceOf(BadGatewayException);

    fetchMock.mockResolvedValue(new Response('{}', { status: 400 }));
    await expect(service.uploadImage('owner-1', file)).rejects.toBeInstanceOf(BadGatewayException);
  });
});

function mockSuccessfulCloudinaryUpload(bytes: number, format: 'png' | 'jpg' | 'webp') {
  const publicId = 'owner-1_550e8400-e29b-41d4-a716-446655440000';
  const version = 123456;
  const signature = createHash('sha1')
    .update(`public_id=${publicId}&version=${version}test-only-secret`)
    .digest('hex');
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
    bytes,
    public_id: publicId,
    secure_url: `https://res.cloudinary.com/loopcampus-test/image/upload/v${version}/${publicId}.${format}`,
    version,
    signature,
    format,
  }), { status: 200 }));
}

function validPng(size: number): Buffer {
  const buffer = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  return buffer;
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
