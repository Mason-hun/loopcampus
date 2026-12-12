import { jest } from '@jest/globals';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { SafeUser } from '../src/auth/auth.types';
import { PrismaService } from '../src/prisma/prisma.service';
import { CloudinaryService } from '../src/listings/cloudinary.service';

describe('Listings HTTP flows (e2e)', () => {
  let app: INestApplication<App>;
  let token: string;
  const owner: SafeUser = {
    id: 'owner-1',
    fullName: 'Amina Student',
    email: 'amina@kisiiuniversity.ac.ke',
    institution: 'Kisii University',
    emailVerified: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const authenticatedOwner = { ...owner, sessionVersion: 0 };
  const publicListing = {
    id: 'listing-1',
    ownerId: owner.id,
    title: 'Physics textbook',
    description: 'A useful first-year physics textbook in good condition.',
    category: 'BOOKS_AND_ACADEMIC_MATERIALS',
    condition: 'GOOD',
    exchangeMethod: 'DONATION',
    price: null,
    desiredExchange: null,
    status: 'AVAILABLE',
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    owner: { id: owner.id, fullName: owner.fullName, institution: owner.institution },
    images: [{ id: 'image-1', url: 'https://images.example/item.jpg', createdAt: new Date(), updatedAt: new Date() }],
  };
  const listingMock = {
    create: jest.fn(),
    count: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findUniqueOrThrow: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  };
  const prismaMock = {
    user: { findUnique: jest.fn() },
    listing: listingMock,
    $transaction: jest.fn((work: unknown) =>
      typeof work === 'function'
        ? (work as (tx: typeof prismaMock) => unknown)({
            ...prismaMock,
            $queryRaw: jest.fn().mockResolvedValue([]),
          })
        : Promise.all(work as Promise<unknown>[]),
    ),
  };
  const cloudinaryMock = {
    uploadImage: jest.fn(async () => ({
      publicId: 'owner-1_550e8400-e29b-41d4-a716-446655440000',
      secureUrl: 'https://res.cloudinary.com/test/image/upload/v123/owner-1_550e8400-e29b-41d4-a716-446655440000.png',
      version: 123,
      signature: 'a'.repeat(40),
      format: 'png',
    })),
    verifyUploadedImages: jest.fn(() => []),
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ??= 'loopcampus-listings-e2e-secret-at-least-32-bytes';
    const { AppModule } = await import('../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(CloudinaryService)
      .useValue(cloudinaryMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: owner.id,
      sessionVersion: authenticatedOwner.sessionVersion,
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.user.findUnique.mockResolvedValue(authenticatedOwner);
  });

  afterAll(async () => {
    await app.close();
  });

  it('browses public available listings with validated filters and pagination', async () => {
    listingMock.count.mockResolvedValue(1);
    listingMock.findMany.mockResolvedValue([publicListing]);

    const response = await request(app.getHttpServer())
      .get('/listings?page=2&limit=10&category=BOOKS_AND_ACADEMIC_MATERIALS&condition=GOOD&exchangeMethod=DONATION&q=physics')
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.meta).toEqual({ page: 2, limit: 10, total: 1, totalPages: 1 });
    expect(response.body.data[0].owner).not.toHaveProperty('email');
    expect(listingMock.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'AVAILABLE',
          category: 'BOOKS_AND_ACADEMIC_MATERIALS',
          condition: 'GOOD',
          exchangeMethod: 'DONATION',
        }),
        skip: 10,
        take: 10,
      }),
    );
  });

  it('rejects invalid listing query parameters', async () => {
    await request(app.getHttpServer())
      .get('/listings?page=0&limit=500')
      .expect(400);
  });

  it('returns only the authenticated owner’s listings across every status', async () => {
    await request(app.getHttpServer()).get('/listings/mine').expect(401);

    const ownedListings = ['AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN'].map((status, index) => ({
      ...publicListing,
      id: `listing-${index}`,
      status,
      updatedAt: new Date(`2026-01-0${4 - index}T00:00:00.000Z`),
    }));
    listingMock.findMany.mockResolvedValue(ownedListings);

    const response = await request(app.getHttpServer())
      .get('/listings/mine?ownerId=another-user')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.map((item: { status: string }) => item.status)).toEqual([
      'AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN',
    ]);
    expect(listingMock.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { ownerId: owner.id },
      orderBy: { updatedAt: 'desc' },
    }));
  });

  it('requires authentication and associates a created listing with the JWT owner', async () => {
    const input = {
      title: 'Physics textbook',
      description: 'A useful first-year physics textbook in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
      exchangeMethod: 'SALE',
      price: '25.00',
    };
    await request(app.getHttpServer()).post('/listings').send(input).expect(401);

    listingMock.create.mockResolvedValue({ ...publicListing, exchangeMethod: 'SALE', price: '25' });
    const response = await request(app.getHttpServer())
      .post('/listings')
      .set('Authorization', `Bearer ${token}`)
      .send(input)
      .expect(201);

    expect(listingMock.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ ownerId: owner.id, exchangeMethod: 'SALE' }),
    );
    expect(response.body.owner).not.toHaveProperty('email');
  });

  it('requires authentication and accepts an exactly 8 MiB new-listing upload', async () => {
    await request(app.getHttpServer())
      .post('/listings/images/upload')
      .attach('file', validPng(32), { filename: 'item.png', contentType: 'image/png' })
      .expect(401);

    const response = await request(app.getHttpServer())
      .post('/listings/images/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', validPng(8_388_608), { filename: 'item.png', contentType: 'image/png' })
      .expect(201);

    expect(cloudinaryMock.uploadImage).toHaveBeenCalledWith(
      owner.id,
      expect.objectContaining({ mimetype: 'image/png', buffer: expect.any(Buffer) }),
    );
    expect(cloudinaryMock.uploadImage.mock.calls[0][1].buffer.byteLength).toBe(8_388_608);
    expect(response.body).toMatchObject({ publicId: `${owner.id}_550e8400-e29b-41d4-a716-446655440000`, format: 'png' });
  });

  it('rejects an upload above 8 MiB before calling Cloudinary', async () => {
    const response = await request(app.getHttpServer())
      .post('/listings/images/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', validPng(8_388_609), { filename: 'large.png', contentType: 'image/png' })
      .expect(413);
    expect(response.body.message).toContain('File too large');
    expect(cloudinaryMock.uploadImage).not.toHaveBeenCalled();
  });

  it('uploads existing-listing images only after ownership and availability checks', async () => {
    listingMock.findUnique.mockResolvedValue({ ownerId: owner.id, status: 'AVAILABLE' });
    const response = await request(app.getHttpServer())
      .post('/listings/listing-1/images/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', validPng(32), { filename: 'item.png', contentType: 'image/png' })
      .expect(201);
    expect(response.body.format).toBe('png');
    expect(cloudinaryMock.uploadImage).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    listingMock.findUnique.mockResolvedValue({ ownerId: 'another-user', status: 'AVAILABLE' });
    await request(app.getHttpServer())
      .post('/listings/listing-1/images/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', validPng(32), { filename: 'item.png', contentType: 'image/png' })
      .expect(403);
    expect(cloudinaryMock.uploadImage).not.toHaveBeenCalled();
  });

  it('rejects exchange terms that violate SALE, DONATION, or EXCHANGE requirements', async () => {
    const base = {
      title: 'Physics textbook',
      description: 'A useful first-year physics textbook in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
    };
    for (const invalid of [
      { ...base, exchangeMethod: 'SALE' },
      { ...base, exchangeMethod: 'DONATION', price: '10.00' },
      { ...base, exchangeMethod: 'EXCHANGE' },
      { ...base, exchangeMethod: 'EXCHANGE', desiredExchange: 'Calculator', price: '10.00' },
    ]) {
      await request(app.getHttpServer())
        .post('/listings')
        .set('Authorization', `Bearer ${token}`)
        .send(invalid)
        .expect(400);
    }
    expect(listingMock.create).not.toHaveBeenCalled();
  });

  it('rejects unsupported image metadata and image lists above the limit', async () => {
    const base = {
      title: 'Physics textbook',
      description: 'A useful first-year physics textbook in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
      exchangeMethod: 'DONATION',
    };
    const image = {
      publicId: 'owner-1_550e8400-e29b-41d4-a716-446655440000',
      secureUrl: 'https://res.cloudinary.com/test/image/upload/v123/item.jpg',
      version: 123,
      signature: 'a'.repeat(40),
      format: 'svg',
    };
    await request(app.getHttpServer())
      .post('/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, images: [image] })
      .expect(400);
    await request(app.getHttpServer())
      .post('/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...base, images: Array.from({ length: 6 }, (_, index) => ({ ...image, format: 'jpg', publicId: `image-${index}` })) })
      .expect(400);
    expect(listingMock.create).not.toHaveBeenCalled();
  });

  it('returns listing details with image metadata and only public owner fields', async () => {
    listingMock.findFirst.mockResolvedValue(publicListing);
    const response = await request(app.getHttpServer())
      .get('/listings/listing-1')
      .expect(200);

    expect(response.body.owner).toEqual({
      id: owner.id,
      fullName: owner.fullName,
      institution: owner.institution,
    });
    expect(response.body.images[0]).toHaveProperty('url');
    expect(response.body.owner).not.toHaveProperty('email');
  });

  it('enforces owner authorization and refuses updates to reserved listings', async () => {
    listingMock.findUnique
      .mockResolvedValueOnce({
        id: publicListing.id,
        ownerId: 'other-owner',
        status: 'AVAILABLE',
        exchangeMethod: 'DONATION',
        price: null,
        desiredExchange: null,
      })
      .mockResolvedValueOnce({
        id: publicListing.id,
        ownerId: owner.id,
        status: 'RESERVED',
        exchangeMethod: 'DONATION',
        price: null,
        desiredExchange: null,
      });

    await request(app.getHttpServer())
      .patch('/listings/listing-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'New title' })
      .expect(403);
    await request(app.getHttpServer())
      .patch('/listings/listing-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'New title' })
      .expect(409);
    expect(listingMock.updateMany).not.toHaveBeenCalled();
  });

  it('withdraws without deleting and rejects withdrawal of a completed listing', async () => {
    listingMock.findUnique
      .mockResolvedValueOnce({ id: publicListing.id, ownerId: owner.id, status: 'AVAILABLE' })
      .mockResolvedValueOnce({ id: publicListing.id, ownerId: owner.id, status: 'COMPLETED' });
    listingMock.updateMany.mockResolvedValue({ count: 1 });
    listingMock.findUniqueOrThrow.mockResolvedValue({
      ...publicListing,
      status: 'WITHDRAWN',
    });

    const response = await request(app.getHttpServer())
      .patch('/listings/listing-1/withdraw')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.body.status).toBe('WITHDRAWN');
    expect(listingMock.update).toHaveBeenCalledWith({
      where: { id: publicListing.id },
      data: { status: 'WITHDRAWN' },
    });

    await request(app.getHttpServer())
      .patch('/listings/listing-1/withdraw')
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
  });
});

function validPng(size: number): Buffer {
  const buffer = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  return buffer;
}
