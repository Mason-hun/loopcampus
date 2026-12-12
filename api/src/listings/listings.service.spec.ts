import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ExchangeMethod,
  ItemCondition,
  ListingCategory,
  ListingStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { BrowseListingsDto, CreateListingDto, UpdateListingDto } from './listings.dto';
import { ListingsService } from './listings.service';

describe('ListingsService', () => {
  const listing = {
    id: 'listing-1',
    ownerId: 'owner-1',
    title: 'Calculus textbook',
    description: 'A clean textbook for first-year calculus students.',
    category: ListingCategory.BOOKS_AND_ACADEMIC_MATERIALS,
    condition: ItemCondition.GOOD,
    exchangeMethod: ExchangeMethod.DONATION,
    price: null,
    desiredExchange: null,
    status: ListingStatus.AVAILABLE,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    owner: { id: 'owner-1', fullName: 'Amina Student', institution: 'Kisii University' },
    images: [],
  };

  const prismaMock = {
    listing: {
      create: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const cloudinaryMock = {
    verifyUploadedImages: jest.fn(() => []),
    uploadImage: jest.fn(() => Promise.resolve({ publicId: 'owner-1_image', format: 'png' })),
  };
  let service: ListingsService;

  beforeEach(() => {
    jest.clearAllMocks();
    cloudinaryMock.verifyUploadedImages.mockReturnValue([]);
    prismaMock.$transaction.mockImplementation((work: unknown) =>
      typeof work === 'function'
        ? (work as (tx: typeof prismaMock) => unknown)({
            ...prismaMock,
            $queryRaw: jest.fn().mockResolvedValue([]),
          })
        : Promise.all(work as Promise<unknown>[]),
    );
    service = new ListingsService(
      prismaMock as unknown as PrismaService,
      cloudinaryMock as unknown as CloudinaryService,
    );
  });

  it('uploads an image before listing creation for the authenticated user', async () => {
    const file = { buffer: Buffer.from('image'), mimetype: 'image/png' };
    await expect(service.uploadNewListingImage('owner-1', file)).resolves.toMatchObject({
      publicId: 'owner-1_image',
    });
    expect(cloudinaryMock.uploadImage).toHaveBeenCalledWith('owner-1', file);
    expect(prismaMock.listing.findUnique).not.toHaveBeenCalled();
  });

  it('only uploads edit images for the owner of an available listing', async () => {
    const file = { buffer: Buffer.from('image'), mimetype: 'image/png' };
    prismaMock.listing.findUnique.mockResolvedValue({
      ownerId: 'owner-1',
      status: ListingStatus.AVAILABLE,
    });
    await expect(service.uploadListingImage('listing-1', 'owner-1', file)).resolves.toMatchObject({
      publicId: 'owner-1_image',
    });
    expect(cloudinaryMock.uploadImage).toHaveBeenCalledWith('owner-1', file);

    prismaMock.listing.findUnique.mockResolvedValue({
      ownerId: 'other-owner',
      status: ListingStatus.AVAILABLE,
    });
    await expect(service.uploadListingImage('listing-1', 'owner-1', file)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    prismaMock.listing.findUnique.mockResolvedValue({
      ownerId: 'owner-1',
      status: ListingStatus.RESERVED,
    });
    await expect(service.uploadListingImage('listing-1', 'owner-1', file)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(cloudinaryMock.uploadImage).toHaveBeenCalledTimes(1);
  });

  it('creates a listing under the authenticated owner and retains image relations', async () => {
    prismaMock.listing.create.mockResolvedValue(listing);
    const input: CreateListingDto = {
      title: listing.title,
      description: listing.description,
      category: listing.category,
      condition: listing.condition,
      exchangeMethod: ExchangeMethod.DONATION,
    };

    await service.create('owner-1', input);

    expect(prismaMock.listing.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerId: 'owner-1', price: null, desiredExchange: null }),
        select: expect.objectContaining({ owner: expect.any(Object), images: expect.any(Object) }),
      }),
    );
  });

  it('associates verified Cloudinary images on listing creation and editing', async () => {
    const inputImage = {
      publicId: 'owner-1_550e8400-e29b-41d4-a716-446655440000',
      secureUrl: 'https://res.cloudinary.com/demo/image/upload/v123/owner-1_550e8400-e29b-41d4-a716-446655440000.jpg',
      version: 123,
      signature: 'f'.repeat(40),
      format: 'jpg',
    };
    const verified = [{ publicId: inputImage.publicId, url: inputImage.secureUrl }];
    cloudinaryMock.verifyUploadedImages.mockReturnValue(verified);
    prismaMock.listing.create.mockResolvedValue(listing);
    await service.create('owner-1', {
      title: listing.title,
      description: listing.description,
      category: listing.category,
      condition: listing.condition,
      exchangeMethod: ExchangeMethod.DONATION,
      images: [inputImage],
    });
    expect(prismaMock.listing.create.mock.calls[0][0].data.images).toEqual({ create: verified });

    prismaMock.listing.findUnique.mockResolvedValue({
      id: listing.id,
      ownerId: listing.ownerId,
      status: ListingStatus.AVAILABLE,
      exchangeMethod: ExchangeMethod.DONATION,
      price: null,
      desiredExchange: null,
      images: [],
    });
    prismaMock.listing.update.mockResolvedValue(listing);
    prismaMock.listing.findUniqueOrThrow.mockResolvedValue(listing);
    await service.update(listing.id, listing.ownerId, { images: [inputImage] });
    expect(prismaMock.listing.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ images: { create: verified } }),
    }));
  });

  it.each([
    [ExchangeMethod.SALE, undefined, undefined],
    [ExchangeMethod.DONATION, '15.00', undefined],
    [ExchangeMethod.EXCHANGE, undefined, undefined],
    [ExchangeMethod.EXCHANGE, '15.00', 'A desk lamp'],
    [ExchangeMethod.SALE, '0.00', undefined],
  ])('rejects invalid %s terms before persistence', async (method, price, desiredExchange) => {
    await expect(
      service.create('owner-1', {
        title: listing.title,
        description: listing.description,
        category: listing.category,
        condition: listing.condition,
        exchangeMethod: method,
        price,
        desiredExchange,
      } as CreateListingDto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.listing.create).not.toHaveBeenCalled();
  });

  it('requires the desired return item for an exchange and accepts positive sale prices', async () => {
    prismaMock.listing.create.mockResolvedValue(listing);
    await expect(
      service.create('owner-1', {
        title: listing.title,
        description: listing.description,
        category: listing.category,
        condition: listing.condition,
        exchangeMethod: ExchangeMethod.EXCHANGE,
        desiredExchange: 'A scientific calculator',
      }),
    ).resolves.toEqual(listing);

    await service.create('owner-1', {
      title: listing.title,
      description: listing.description,
      category: listing.category,
      condition: listing.condition,
      exchangeMethod: ExchangeMethod.SALE,
      price: '1250.50',
    });
    expect(prismaMock.listing.create.mock.calls[1][0].data.price.toString()).toBe('1250.5');
  });

  it('browses only available listings with validated filters and bounded pagination', async () => {
    prismaMock.listing.count.mockResolvedValue(3);
    prismaMock.listing.findMany.mockResolvedValue([listing]);
    prismaMock.$transaction.mockImplementation(async (operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    const query: BrowseListingsDto = {
      page: 2,
      limit: 10,
      category: ListingCategory.BOOKS_AND_ACADEMIC_MATERIALS,
      condition: ItemCondition.GOOD,
      exchangeMethod: ExchangeMethod.DONATION,
      q: 'calculus',
    };

    const result = await service.browse(query);
    expect(prismaMock.listing.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        status: ListingStatus.AVAILABLE,
        category: query.category,
        condition: query.condition,
        exchangeMethod: query.exchangeMethod,
        OR: expect.arrayContaining([
          expect.objectContaining({ title: { contains: 'calculus', mode: 'insensitive' } }),
        ]),
      }),
    });
    expect(prismaMock.listing.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 }),
    );
    expect(result.meta).toEqual({ page: 2, limit: 10, total: 3, totalPages: 1 });
  });

  it('returns all of an owner’s listings ordered by most recently updated', async () => {
    const ownedListings = [
      { ...listing, id: 'withdrawn', status: ListingStatus.WITHDRAWN, updatedAt: new Date('2026-01-04') },
      { ...listing, id: 'completed', status: ListingStatus.COMPLETED, updatedAt: new Date('2026-01-03') },
      { ...listing, id: 'reserved', status: ListingStatus.RESERVED, updatedAt: new Date('2026-01-02') },
      { ...listing, id: 'available', status: ListingStatus.AVAILABLE, updatedAt: new Date('2026-01-01') },
    ];
    prismaMock.listing.findMany.mockResolvedValue(ownedListings);

    await expect(service.mine('owner-1')).resolves.toEqual(ownedListings);
    expect(prismaMock.listing.findMany).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      select: expect.objectContaining({ owner: expect.any(Object), images: expect.any(Object) }),
      orderBy: { updatedAt: 'desc' },
    });
    expect(ownedListings.map(({ status }) => status)).toEqual([
      ListingStatus.WITHDRAWN,
      ListingStatus.COMPLETED,
      ListingStatus.RESERVED,
      ListingStatus.AVAILABLE,
    ]);
  });

  it('rejects non-owners and listings outside the available state on updates', async () => {
    prismaMock.listing.findUnique.mockResolvedValue({
      ...listing,
      ownerId: 'other-owner',
    });
    await expect(service.update('listing-1', 'owner-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    prismaMock.listing.findUnique.mockResolvedValue({
      ...listing,
      status: ListingStatus.RESERVED,
    });
    await expect(service.update('listing-1', 'owner-1', {})).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prismaMock.listing.updateMany).not.toHaveBeenCalled();
  });

  it('clears incompatible terms when changing exchange method and uses a status-guarded update', async () => {
    prismaMock.listing.findUnique.mockResolvedValue({
      id: listing.id,
      ownerId: listing.ownerId,
      status: ListingStatus.AVAILABLE,
      exchangeMethod: ExchangeMethod.SALE,
      price: { toString: () => '20.00' },
      desiredExchange: null,
      images: [],
    });
    prismaMock.listing.update.mockResolvedValue({ ...listing, exchangeMethod: ExchangeMethod.DONATION });
    prismaMock.listing.findUniqueOrThrow.mockResolvedValue(listing);

    await service.update('listing-1', 'owner-1', {
      exchangeMethod: ExchangeMethod.DONATION,
    } as UpdateListingDto);

    expect(prismaMock.listing.update).toHaveBeenCalledWith({
      where: { id: 'listing-1' },
      data: { exchangeMethod: ExchangeMethod.DONATION, price: null, desiredExchange: null },
    });
  });

  it.each([
    [ExchangeMethod.SALE, { price: null }],
    [ExchangeMethod.DONATION, { price: '5.00' }],
    [ExchangeMethod.EXCHANGE, { desiredExchange: null }],
  ])('rejects invalid partial terms for %s including explicit null', async (method, patch) => {
    prismaMock.listing.findUnique.mockResolvedValue({
      id: listing.id,
      ownerId: listing.ownerId,
      status: ListingStatus.AVAILABLE,
      exchangeMethod: method,
      price: method === ExchangeMethod.SALE ? { toString: () => '12.00' } : null,
      desiredExchange: method === ExchangeMethod.EXCHANGE ? 'A lamp' : null,
      images: [],
    });

    await expect(service.update(listing.id, listing.ownerId, patch as UpdateListingDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.listing.update).not.toHaveBeenCalled();
  });

  it('serializes concurrent partial term changes and rejects a patch invalidated by the prior update', async () => {
    const current = {
      id: listing.id,
      ownerId: listing.ownerId,
      status: ListingStatus.AVAILABLE,
      exchangeMethod: ExchangeMethod.SALE,
      price: { toString: () => '20.00' },
      desiredExchange: null,
      images: [],
    };
    let queue = Promise.resolve();
    const lock = jest.fn(async () => {
      const previous = queue;
      let release!: () => void;
      queue = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      return release;
    });
    const listingTx = {
      listing: {
        findUnique: jest.fn(async () => ({ ...current })),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(current, data);
          if (current.price !== null && typeof current.price === 'object' && 'toString' in current.price) {
            current.price = { toString: () => String(current.price) };
          }
          return current;
        }),
        findUniqueOrThrow: jest.fn(async () => ({ ...listing, ...current })),
      },
    };
    prismaMock.$transaction.mockImplementation(async (work: unknown) => {
      let releaseLock: (() => void) | undefined;
      const tx = {
        ...listingTx,
        $queryRaw: jest.fn(async () => {
          releaseLock = await lock();
        }),
      };
      try {
        return await (work as (client: typeof tx) => Promise<unknown>)(tx);
      } finally {
        releaseLock?.();
      }
    });

    const first = service.update(listing.id, listing.ownerId, {
      exchangeMethod: ExchangeMethod.DONATION,
    });
    const second = service.update(listing.id, listing.ownerId, { price: '30.00' });
    await expect(Promise.all([first, second])).rejects.toBeInstanceOf(BadRequestException);
    expect(current).toMatchObject({ exchangeMethod: ExchangeMethod.DONATION, price: null });
  });

  it('forbids a non-owner from withdrawing a listing', async () => {
    prismaMock.listing.findUnique.mockResolvedValue({
      id: listing.id,
      ownerId: 'another-owner',
      status: ListingStatus.AVAILABLE,
    });

    await expect(service.withdraw(listing.id, listing.ownerId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prismaMock.listing.updateMany).not.toHaveBeenCalled();
  });

  it('withdraws an available listing without deleting it', async () => {
    prismaMock.listing.findUnique.mockResolvedValue({
      id: listing.id,
      ownerId: listing.ownerId,
      status: ListingStatus.AVAILABLE,
    });
    prismaMock.listing.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.listing.findUniqueOrThrow.mockResolvedValue({
      ...listing,
      status: ListingStatus.WITHDRAWN,
    });

    const result = await service.withdraw('listing-1', 'owner-1');
    expect(result.status).toBe(ListingStatus.WITHDRAWN);
    expect(prismaMock.listing.update).toHaveBeenCalledWith({
      where: { id: 'listing-1' },
      data: { status: ListingStatus.WITHDRAWN },
    });
  });
});
