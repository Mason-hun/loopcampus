import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ExchangeMethod,
  ListingStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CloudinaryService, ImageUploadFile } from './cloudinary.service.js';
import {
  BrowseListingsDto,
  CreateListingDto,
  UpdateListingDto,
} from './listings.dto.js';

const publicListingSelect = {
  id: true,
  ownerId: true,
  title: true,
  description: true,
  category: true,
  condition: true,
  exchangeMethod: true,
  price: true,
  desiredExchange: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  owner: {
    select: { id: true, fullName: true, institution: true },
  },
  images: {
    select: { id: true, url: true, publicId: true, createdAt: true, updatedAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.ListingSelect;

const browseListingSelect = {
  ...publicListingSelect,
  images: {
    select: { id: true, url: true, publicId: true, createdAt: true, updatedAt: true },
    orderBy: { createdAt: 'asc' },
    take: 1,
  },
} satisfies Prisma.ListingSelect;

@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  uploadNewListingImage(ownerId: string, file: ImageUploadFile | undefined) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    return this.cloudinaryService.uploadImage(ownerId, file);
  }

  async uploadListingImage(id: string, ownerId: string, file: ImageUploadFile | undefined) {
    const listing = await this.prisma.listing.findUnique({
      where: { id },
      select: { ownerId: true, status: true },
    });
    this.assertOwnerAndEditable(listing, ownerId);
    if (!file) throw new BadRequestException('Choose an image to upload.');
    return this.cloudinaryService.uploadImage(ownerId, file);
  }

  async create(ownerId: string, input: CreateListingDto) {
    const verifiedImages = this.cloudinaryService.verifyUploadedImages(ownerId, input.images);
    validateExchangeTerms(
      input.exchangeMethod,
      input.price,
      input.desiredExchange,
    );

    try {
      return await this.prisma.listing.create({
        data: {
          ownerId,
          title: input.title,
          description: input.description,
          category: input.category,
          condition: input.condition,
          exchangeMethod: input.exchangeMethod,
          price: input.price == null ? null : new Prisma.Decimal(input.price),
          desiredExchange: input.desiredExchange ?? null,
          ...(verifiedImages.length
            ? { images: { create: verifiedImages } }
            : {}),
        },
        select: publicListingSelect,
      });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  async browse(query: BrowseListingsDto) {
    const { page, limit, category, condition, exchangeMethod, q } = query;
    const search = q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' as const } },
            { description: { contains: q, mode: 'insensitive' as const } },
            { desiredExchange: { contains: q, mode: 'insensitive' as const } },
          ],
        }
      : {};
    const where: Prisma.ListingWhereInput = {
      status: ListingStatus.AVAILABLE,
      ...(category ? { category } : {}),
      ...(condition ? { condition } : {}),
      ...(exchangeMethod ? { exchangeMethod } : {}),
      ...search,
    };

    const [total, listings] = await this.prisma.$transaction([
      this.prisma.listing.count({ where }),
      this.prisma.listing.findMany({
        where,
        select: browseListingSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      data: listings,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  mine(ownerId: string) {
    return this.prisma.listing.findMany({
      where: { ownerId },
      select: publicListingSelect,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findAvailableById(id: string) {
    const listing = await this.prisma.listing.findFirst({
      where: { id, status: ListingStatus.AVAILABLE },
      select: publicListingSelect,
    });
    if (!listing) throw new NotFoundException('Listing not found.');
    return listing;
  }

  async update(id: string, ownerId: string, input: UpdateListingDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${id} FOR UPDATE`;

        const existing = await tx.listing.findUnique({
          where: { id },
          select: {
            id: true,
            ownerId: true,
            status: true,
            exchangeMethod: true,
            price: true,
            desiredExchange: true,
            images: { select: { id: true, publicId: true } },
          },
        });
        this.assertOwnerAndEditable(existing, ownerId);
        const verifiedImages = this.cloudinaryService.verifyUploadedImages(ownerId, input.images);

        const methodChanged =
          input.exchangeMethod !== undefined &&
          input.exchangeMethod !== existing.exchangeMethod;
        const effectivePrice =
          input.price !== undefined
            ? input.price
            : methodChanged
              ? null
              : existing.price?.toString() ?? null;
        const effectiveDesiredExchange =
          input.desiredExchange !== undefined
            ? input.desiredExchange
            : methodChanged
              ? null
              : existing.desiredExchange;
        const effectiveMethod = input.exchangeMethod ?? existing.exchangeMethod;

        validateExchangeTerms(
          effectiveMethod,
          effectivePrice,
          effectiveDesiredExchange,
        );

        const data: Prisma.ListingUpdateInput = {};
        if (input.title !== undefined) data.title = input.title;
        if (input.description !== undefined) data.description = input.description;
        if (input.category !== undefined) data.category = input.category;
        if (input.condition !== undefined) data.condition = input.condition;
        if (input.exchangeMethod !== undefined) {
          data.exchangeMethod = input.exchangeMethod;
        }
        if (input.price !== undefined || methodChanged) {
          data.price = effectivePrice == null ? null : new Prisma.Decimal(effectivePrice);
        }
        if (input.desiredExchange !== undefined || methodChanged) {
          data.desiredExchange = effectiveDesiredExchange;
        }

        if (input.images !== undefined) {
          const existingPublicIds = new Set(
            existing.images.flatMap((image) => image.publicId ? [image.publicId] : []),
          );
          const additions = verifiedImages.filter(
            (image) => !existingPublicIds.has(image.publicId),
          );
          if (additions.length) data.images = { create: additions };
        }

        await tx.listing.update({ where: { id }, data });
        return tx.listing.findUniqueOrThrow({
          where: { id },
          select: publicListingSelect,
        });
      });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  async withdraw(id: string, ownerId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${id} FOR UPDATE`;
        const existing = await tx.listing.findUnique({
          where: { id },
          select: { id: true, ownerId: true, status: true },
        });
        this.assertOwnerAndEditable(existing, ownerId);
        await tx.listing.update({ where: { id }, data: { status: ListingStatus.WITHDRAWN } });
        return tx.listing.findUniqueOrThrow({ where: { id }, select: publicListingSelect });
      });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  private assertOwnerAndEditable(
    listing: { ownerId: string; status: ListingStatus } | null,
    ownerId: string,
  ): asserts listing is { ownerId: string; status: ListingStatus } {
    if (!listing) throw new NotFoundException('Listing not found.');
    if (listing.ownerId !== ownerId) {
      throw new ForbiddenException('You do not own this listing.');
    }
    if (listing.status !== ListingStatus.AVAILABLE) {
      throw new ConflictException('Only available listings can be changed.');
    }
  }
}

function validateExchangeTerms(
  method: ExchangeMethod,
  price: string | null | undefined,
  desiredExchange: string | null | undefined,
): void {
  if (method === ExchangeMethod.SALE) {
    if (price == null || !isPositiveMoney(price)) {
      throw new BadRequestException(
        'SALE listings require a positive price with at most two decimal places.',
      );
    }
    if (desiredExchange != null) {
      throw new BadRequestException(
        'SALE listings cannot include desired exchange terms.',
      );
    }
    return;
  }

  if (price != null) {
    throw new BadRequestException(
      `${method} listings cannot include a price.`,
    );
  }

  if (method === ExchangeMethod.DONATION && desiredExchange != null) {
    throw new BadRequestException(
      'DONATION listings cannot include desired exchange terms.',
    );
  }

  if (method === ExchangeMethod.EXCHANGE) {
    if (!desiredExchange?.trim()) {
      throw new BadRequestException(
        'EXCHANGE listings require a description of what is wanted in return.',
      );
    }
    if (desiredExchange.length > 500) {
      throw new BadRequestException(
        'Desired exchange terms cannot exceed 500 characters.',
      );
    }
  }
}

function isPositiveMoney(value: string): boolean {
  return /^\d{1,8}(?:\.\d{1,2})?$/.test(value) && Number(value) > 0;
}

function translateDatabaseError(error: unknown): Error {
  if (error instanceof HttpException) return error;
  if (!isPrismaError(error)) {
    return new InternalServerErrorException(
      'Unable to complete the listing operation.',
    );
  }
  switch (error.code) {
    case 'P2002':
      return new ConflictException('A listing with these details already exists.');
    case 'P2003':
      return new NotFoundException('The listing owner or related record no longer exists.');
    case 'P2004':
      return new BadRequestException('Listing data violates a database constraint.');
    case 'P2025':
      return new NotFoundException('Listing not found.');
    default:
      return new InternalServerErrorException(
        'Unable to complete the listing operation.',
      );
  }
}

function isPrismaError(
  error: unknown,
): error is { code: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.startsWith('P')
  );
}
