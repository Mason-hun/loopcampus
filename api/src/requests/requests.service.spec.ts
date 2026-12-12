import { jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ListingStatus, RequestStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RequestsService } from './requests.service';

describe('RequestsService', () => {
  const prisma: Record<string, any> = {
    listing: { findUnique: jest.fn(), update: jest.fn() },
    request: { findFirst: jest.fn(), create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    transaction: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  let service: RequestsService;
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((work: (tx: typeof prisma) => unknown) => work(prisma));
    service = new RequestsService(prisma as unknown as PrismaService);
  });

  it('prevents a student from requesting their own listing', async () => {
    prisma.listing.findUnique.mockResolvedValue({ id: 'l1', ownerId: 'u1', status: ListingStatus.AVAILABLE });
    await expect(service.create('u1', { listingId: 'l1' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.request.create).not.toHaveBeenCalled();
  });

  it('rejects requests when the listing is not available', async () => {
    prisma.listing.findUnique.mockResolvedValue({ id: 'l1', ownerId: 'u2', status: ListingStatus.RESERVED });
    await expect(service.create('u1', { listingId: 'l1' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a duplicate pending request before inserting', async () => {
    prisma.listing.findUnique.mockResolvedValue({ id: 'l1', ownerId: 'u2', status: ListingStatus.AVAILABLE });
    prisma.request.findFirst.mockResolvedValue({ id: 'r1' });
    await expect(service.create('u1', { listingId: 'l1' })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.request.create).not.toHaveBeenCalled();
  });

  it('atomically accepts one request and rejects competing requests', async () => {
    prisma.request.findUnique.mockResolvedValueOnce({ id: 'r1', listingId: 'l1' }).mockResolvedValueOnce({
      id: 'r1', listingId: 'l1', requesterId: 'u1', status: 'PENDING', listing: { ownerId: 'u2', status: ListingStatus.AVAILABLE },
    }).mockResolvedValue({ id: 'r1', status: 'ACCEPTED' });
    prisma.transaction.create.mockResolvedValue({ id: 't1', requestId: 'r1' });
    await service.accept('r1', 'u2');
    expect(prisma.request.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ listingId: 'l1', id: { not: 'r1' }, status: 'PENDING' }) }));
    expect(prisma.listing.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { status: ListingStatus.RESERVED } });
    expect(prisma.transaction.create).toHaveBeenCalledTimes(1);
  });

  it('locks the listing and reloads before cancelling a pending request', async () => {
    prisma.request.findUnique
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1' })
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1', requesterId: 'u1', status: RequestStatus.PENDING });
    prisma.request.update.mockResolvedValue({ id: 'r1', status: RequestStatus.CANCELLED });
    await service.cancel('r1', 'u1');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.request.findUnique.mock.invocationCallOrder[1]).toBeGreaterThan(prisma.$queryRaw.mock.invocationCallOrder[0]);
    expect(prisma.request.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1' }, data: { status: RequestStatus.CANCELLED } }));
  });

  it('revalidates pending status after taking the cancellation lock', async () => {
    prisma.request.findUnique
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1' })
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1', requesterId: 'u1', status: RequestStatus.ACCEPTED });
    await expect(service.cancel('r1', 'u1')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.request.update).not.toHaveBeenCalled();
  });

  it('locks the listing and reloads before rejecting a pending request', async () => {
    prisma.request.findUnique
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1' })
      .mockResolvedValueOnce({ id: 'r1', status: RequestStatus.PENDING, listing: { ownerId: 'owner' } });
    prisma.request.update.mockResolvedValue({ id: 'r1', status: RequestStatus.REJECTED });
    await service.reject('r1', 'owner');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.request.findUnique.mock.invocationCallOrder[1]).toBeGreaterThan(prisma.$queryRaw.mock.invocationCallOrder[0]);
    expect(prisma.request.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'r1' }, data: { status: RequestStatus.REJECTED } }));
  });

  it('revalidates pending status after taking the rejection lock', async () => {
    prisma.request.findUnique
      .mockResolvedValueOnce({ id: 'r1', listingId: 'l1' })
      .mockResolvedValueOnce({ id: 'r1', status: RequestStatus.CANCELLED, listing: { ownerId: 'owner' } });
    await expect(service.reject('r1', 'owner')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.request.update).not.toHaveBeenCalled();
  });
});
