import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CloudinaryImageDto } from './listings.dto';

export const CLOUDINARY_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const;
export const CLOUDINARY_UPLOAD_FOLDER = 'loopcampus/listings';

type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export type VerifiedCloudinaryImage = { url: string; publicId: string };

@Injectable()
export class CloudinaryService {
  signUpload(ownerId: string) {
    const config = this.getConfig();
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

    return {
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      timestamp,
      folder: CLOUDINARY_UPLOAD_FOLDER,
      assetFolder: CLOUDINARY_UPLOAD_FOLDER,
      publicId,
      allowedFormats: [...CLOUDINARY_IMAGE_FORMATS],
      overwrite: false,
      signature: signParams(params, config.apiSecret),
    };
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
