import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { CloudinaryService } from './cloudinary.service';

describe('CloudinaryService', () => {
  const originalConfig = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  };
  let service: CloudinaryService;

  beforeEach(() => {
    process.env.CLOUDINARY_CLOUD_NAME = 'loopcampus-test';
    process.env.CLOUDINARY_API_KEY = '123456789012345';
    process.env.CLOUDINARY_API_SECRET = 'test-only-secret';
    service = new CloudinaryService();
  });

  afterAll(() => {
    restore('CLOUDINARY_CLOUD_NAME', originalConfig.cloudName);
    restore('CLOUDINARY_API_KEY', originalConfig.apiKey);
    restore('CLOUDINARY_API_SECRET', originalConfig.apiSecret);
  });

  it('generates a signature scoped to the fixed folder, user ID and supported formats', () => {
    const result = service.signUpload('owner-1');
    const params = [
      'allowed_formats=jpg,png,webp',
      'asset_folder=loopcampus/listings',
      'folder=loopcampus/listings',
      'overwrite=false',
      `public_id=${result.publicId}`,
      `timestamp=${result.timestamp}`,
    ].join('&');
    const expected = createHash('sha1').update(`${params}test-only-secret`).digest('hex');

    expect(result).toMatchObject({
      cloudName: 'loopcampus-test',
      apiKey: '123456789012345',
      folder: 'loopcampus/listings',
      assetFolder: 'loopcampus/listings',
      allowedFormats: ['jpg', 'png', 'webp'],
      overwrite: false,
      signature: expected,
    });
    expect(result.publicId).toMatch(/^owner-1_[0-9a-f-]{36}$/);
  });

  it('verifies Cloudinary response signatures and canonical secure URLs before association', () => {
    const publicId = 'owner-1_550e8400-e29b-41d4-a716-446655440000';
    const version = 123456;
    const signature = createHash('sha1')
      .update(`public_id=${publicId}&version=${version}test-only-secret`)
      .digest('hex');
    const image = {
      publicId,
      version,
      signature,
      secureUrl: `https://res.cloudinary.com/loopcampus-test/image/upload/v${version}/${publicId}.jpg`,
      format: 'jpg',
    };

    expect(service.verifyUploadedImages('owner-1', [image])).toEqual([
      { publicId, url: image.secureUrl },
    ]);
    expect(() => service.verifyUploadedImages('another-owner', [image])).toThrow(
      BadRequestException,
    );
    expect(() => service.verifyUploadedImages('owner-1', [{ ...image, format: 'svg' }])).toThrow(
      BadRequestException,
    );
    expect(() => service.verifyUploadedImages('owner-1', [{ ...image, secureUrl: 'https://evil.example/image.jpg' }])).toThrow(
      BadRequestException,
    );
    expect(() => service.verifyUploadedImages('owner-1', [image, image])).toThrow(
      BadRequestException,
    );
  });
});

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
