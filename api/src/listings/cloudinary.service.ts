import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CloudinaryImageDto } from './listings.dto.js';

export const CLOUDINARY_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const;
export const CLOUDINARY_UPLOAD_FOLDER = 'loopcampus/listings';
export const MAX_LISTING_IMAGE_BYTES = 8_388_608;

type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export type VerifiedCloudinaryImage = { url: string; publicId: string };

export type ImageUploadFile = {
  buffer: Buffer;
  mimetype: string;
};

export type CloudinaryUploadMetadata = {
  publicId: string;
  secureUrl: string;
  version: number;
  signature: string;
  format: (typeof CLOUDINARY_IMAGE_FORMATS)[number];
};

@Injectable()
export class CloudinaryService {
  async uploadImage(ownerId: string, file: ImageUploadFile): Promise<CloudinaryUploadMetadata> {
    if (file.buffer.byteLength > MAX_LISTING_IMAGE_BYTES) {
      throw new PayloadTooLargeException('Images must be 8 MiB or smaller.');
    }
    if (file.buffer.byteLength === 0) {
      throw new BadRequestException('Choose a non-empty image to upload.');
    }
    const config = this.getConfig();
    const format = detectImageFormat(file.buffer);
    const expectedMimeType = format ? formatToMimeType(format) : undefined;
    if (!format || file.mimetype !== expectedMimeType) {
      throw new BadRequestException('Choose a valid JPEG, PNG or WebP image.');
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `${ownerId}_${randomUUID()}`;
    const params = {
      allowed_formats: CLOUDINARY_IMAGE_FORMATS.join(','),
      asset_folder: CLOUDINARY_UPLOAD_FOLDER,
      folder: CLOUDINARY_UPLOAD_FOLDER,
      overwrite: 'false',
      public_id: publicId,
      timestamp: String(timestamp),
    };

    const body = new FormData();
    body.set('file', new Blob([new Uint8Array(file.buffer)], { type: expectedMimeType }));
    body.set('api_key', config.apiKey);
    body.set('timestamp', params.timestamp);
    body.set('allowed_formats', params.allowed_formats);
    body.set('asset_folder', params.asset_folder);
    body.set('folder', params.folder);
    body.set('overwrite', params.overwrite);
    body.set('public_id', params.public_id);
    body.set('signature', signParams(params, config.apiSecret));

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
        { method: 'POST', body },
      );
    } catch {
      throw new BadGatewayException('Image storage is temporarily unavailable.');
    }
    if (!response.ok) {
      throw new BadGatewayException('Image storage could not accept the image.');
    }

    let result: Record<string, unknown>;
    try {
      result = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new BadGatewayException('Image storage returned an invalid response.');
    }

    if (
      !Number.isSafeInteger(result.bytes) ||
      (result.bytes as number) <= 0 ||
      (result.bytes as number) > MAX_LISTING_IMAGE_BYTES ||
      typeof result.public_id !== 'string' ||
      typeof result.secure_url !== 'string' ||
      !Number.isSafeInteger(result.version) ||
      typeof result.signature !== 'string' ||
      typeof result.format !== 'string' ||
      !CLOUDINARY_IMAGE_FORMATS.includes(result.format as (typeof CLOUDINARY_IMAGE_FORMATS)[number])
    ) {
      throw new BadGatewayException('Image storage returned invalid image metadata.');
    }

    const metadata: CloudinaryUploadMetadata = {
      publicId: result.public_id,
      secureUrl: result.secure_url,
      version: result.version as number,
      signature: result.signature,
      format: result.format as CloudinaryUploadMetadata['format'],
    };
    try {
      this.verifyUploadedImages(ownerId, [metadata]);
    } catch {
      throw new BadGatewayException('Image storage returned unverified image metadata.');
    }
    return metadata;
  }

  verifyUploadedImages(
    ownerId: string,
    images: CloudinaryImageDto[] | undefined,
  ): VerifiedCloudinaryImage[] {
    if (!images?.length) return [];
    const config = this.getConfig();
    const seen = new Set<string>();
    return images.map((image) => {
      if (
        seen.has(image.publicId) ||
        !isOwnerPublicId(image.publicId, ownerId) ||
        !CLOUDINARY_IMAGE_FORMATS.includes(image.format as (typeof CLOUDINARY_IMAGE_FORMATS)[number]) ||
        !Number.isSafeInteger(image.version) ||
        image.version <= 0
      ) {
        throw new BadRequestException('The uploaded image metadata is invalid.');
      }
      seen.add(image.publicId);

      const expectedSignature = createHash('sha1')
        .update(`public_id=${image.publicId}&version=${image.version}${config.apiSecret}`)
        .digest('hex');
      if (!safeEqualHex(image.signature, expectedSignature)) {
        throw new BadRequestException('The uploaded image could not be verified.');
      }

      const expectedUrl =
        `https://res.cloudinary.com/${config.cloudName}/image/upload/` +
        `v${image.version}/${image.publicId}.${image.format}`;
      if (image.secureUrl !== expectedUrl) {
        throw new BadRequestException('The uploaded image URL is invalid.');
      }

      return { url: expectedUrl, publicId: image.publicId };
    });
  }

  private getConfig(): CloudinaryConfig {
    const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
    if (!cloudName || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('Image uploads are not configured.');
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(cloudName) || !/^\d+$/.test(apiKey)) {
      throw new ServiceUnavailableException('Image uploads are not configured.');
    }
    return { cloudName, apiKey, apiSecret };
  }
}

function signParams(params: Record<string, string>, apiSecret: string): string {
  const serialized = Object.entries(params)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  return createHash('sha1').update(`${serialized}${apiSecret}`).digest('hex');
}

export function detectImageFormat(
  buffer: Buffer,
): (typeof CLOUDINARY_IMAGE_FORMATS)[number] | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function formatToMimeType(format: (typeof CLOUDINARY_IMAGE_FORMATS)[number]): string {
  switch (format) {
    case 'jpg': return 'image/jpeg';
    case 'png': return 'image/png';
    case 'webp': return 'image/webp';
  }
}

function isOwnerPublicId(publicId: string, ownerId: string): boolean {
  const escapedOwner = ownerId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^(?:${CLOUDINARY_UPLOAD_FOLDER}/)?${escapedOwner}_[0-9a-f-]{36}$`, 'i').test(publicId);
}

function safeEqualHex(received: string, expected: string): boolean {
  if (!/^[a-f0-9]{40}$/i.test(received)) return false;
  const left = Buffer.from(received, 'hex');
  const right = Buffer.from(expected, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}
