import { BadRequestException, ValidationPipe } from '@nestjs/common';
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
    signUpload: jest.fn(() => ({ cloudName: 'test-cloud', signature: 'server-signature' })),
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
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.user.findUnique.mockResolvedValue(owner);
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

  it('requires authentication and ownership before generating Cloudinary upload parameters', async () => {
    await request(app.getHttpServer()).post('/listings/listing-1/images/sign').expect(401);
    listingMock.findUnique.mockResolvedValue({
      ownerId: owner.id,
      status: 'AVAILABLE',
    });
    await request(app.getHttpServer())
      .post('/listings/listing-1/images/sign')
      .set('Authorization', `Bearer ${token}`)
      .expect(201)
      .expect(({ body }) => expect(body).toEqual({ cloudName: 'test-cloud', signature: 'server-signature' }));
    expect(cloudinaryMock.signUpload).toHaveBeenCalledWith(owner.id);

    listingMock.findUnique.mockResolvedValue({ ownerId: 'another-user', status: 'AVAILABLE' });
    await request(app.getHttpServer())
      .post('/listings/listing-1/images/sign')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(cloudinaryMock.signUpload).toHaveBeenCalledTimes(1);
  });

  it('signs uploads before listing creation and only associates verified owner-scoped images', async () => {
    await request(app.getHttpServer()).post('/listings/images/sign').expect(401);
    const signed = await request(app.getHttpServer())
      .post('/listings/images/sign')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(signed.body).toEqual({ cloudName: 'test-cloud', signature: 'server-signature' });
    expect(cloudinaryMock.signUpload).toHaveBeenCalledWith(owner.id);

    const image = {
      publicId: `${owner.id}_550e8400-e29b-41d4-a716-446655440000`,
      secureUrl: 'https://res.cloudinary.com/test/image/upload/v123/item.jpg',
      version: 123,
      signature: 'a'.repeat(40),
      format: 'jpg',
    };
    cloudinaryMock.verifyUploadedImages.mockImplementation((userId: string, images: typeof image[]) => {
      if (userId !== owner.id || images.some((candidate) => !candidate.publicId.startsWith(`${userId}_`))) {
        throw new Error('invalid image owner');
      }
      return images.map((candidate) => ({ publicId: candidate.publicId, url: candidate.secureUrl }));
    });
    listingMock.create.mockResolvedValue({
      ...publicListing,
      images: [{ id: 'image-2', url: image.secureUrl, publicId: image.publicId }],
    });
    const body = {
      title: 'Physics textbook',
      description: 'A useful first-year physics textbook in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
      exchangeMethod: 'DONATION',
      images: [image],
    };
    const response = await request(app.getHttpServer())
      .post('/listings')
      .set('Authorization', `Bearer ${token}`)
      .send(body)
      .expect(201);
    expect(cloudinaryMock.verifyUploadedImages).toHaveBeenCalledWith(owner.id, [image]);
    expect(listingMock.create.mock.calls[0][0].data.images).toEqual({
      create: [{ publicId: image.publicId, url: image.secureUrl }],
    });
    expect(response.body.images[0].publicId).toBe(image.publicId);

    cloudinaryMock.verifyUploadedImages.mockImplementation(() => {
      throw new BadRequestException('invalid image owner');
    });
    await request(app.getHttpServer())
      .post('/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...body, images: [{ ...image, publicId: 'another-user_550e8400-e29b-41d4-a716-446655440000' }] })
      .expect(400);
    expect(listingMock.create).toHaveBeenCalledTimes(1);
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
    expect(listingMock.updateMany).toHaveBeenCalledWith({
      where: { id: publicListing.id, ownerId: owner.id, status: 'AVAILABLE' },
      data: { status: 'WITHDRAWN' },
    });

    await request(app.getHttpServer())
      .patch('/listings/listing-1/withdraw')
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
  });
});
