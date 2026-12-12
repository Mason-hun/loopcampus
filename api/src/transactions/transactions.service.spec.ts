import { jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ListingStatus, TransactionStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from './transactions.service';

describe('TransactionsService', () => {
  const prisma: Record<string, any> = {
    transaction: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), findUniqueOrThrow: jest.fn() },
    listing: { update: jest.fn() },
    request: { update: jest.fn() },
    $queryRaw: jest.fn(), $transaction: jest.fn(),
  };
  let service: TransactionsService;
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((work: (tx: typeof prisma) => unknown) => work(prisma));
    service = new TransactionsService(prisma as unknown as PrismaService);
  });
  const participantRecord = (requesterConfirmedAt: Date | null, ownerConfirmedAt: Date | null) => ({
    status: TransactionStatus.IN_PROGRESS, requesterConfirmedAt, ownerConfirmedAt,
    request: { requesterId: 'student', listingId: 'listing', listing: { ownerId: 'owner' } },
  });

  it('includes SALE method and price in the current user transaction selection', async () => {
    prisma.transaction.findMany.mockResolvedValue([]);

    await service.mine('student');

    expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({
        request: expect.objectContaining({
          select: expect.objectContaining({
            listing: expect.objectContaining({
              select: expect.objectContaining({ exchangeMethod: true, price: true }),
            }),
          }),
        }),
      }),
    }));
  });

  it('keeps the transaction in progress after the first confirmation', async () => {
    prisma.transaction.findUnique.mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } }).mockResolvedValueOnce(participantRecord(null, null));
    prisma.transaction.findUniqueOrThrow.mockResolvedValue({ id: 't1', status: TransactionStatus.IN_PROGRESS });
    await service.confirm('t1', 'student');
    expect(prisma.transaction.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ requesterConfirmedAt: expect.any(Date), ownerConfirmedAt: null }) }));
    expect(prisma.listing.update).not.toHaveBeenCalled();
  });

  it('completes the listing on the second participant confirmation', async () => {
    const firstConfirmation = new Date('2026-12-01T10:00:00Z');
    prisma.transaction.findUnique.mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } }).mockResolvedValueOnce(participantRecord(firstConfirmation, null));
    prisma.transaction.findUniqueOrThrow.mockResolvedValue({ id: 't1', status: TransactionStatus.COMPLETED });
    await service.confirm('t1', 'owner');
    const { data } = prisma.transaction.update.mock.calls[0][0];
    expect(data).toEqual(expect.objectContaining({
      status: TransactionStatus.COMPLETED,
      requesterConfirmedAt: firstConfirmation,
      ownerConfirmedAt: expect.any(Date),
      handoverAt: expect.any(Date),
      completedAt: expect.any(Date),
    }));
    expect(data.handoverAt).toEqual(data.completedAt);
    expect(prisma.listing.update).toHaveBeenCalledWith({ where: { id: 'listing' }, data: { status: ListingStatus.COMPLETED } });
  });

  it('rejects confirmation by a non-participant', async () => {
    prisma.transaction.findUnique.mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } }).mockResolvedValueOnce(participantRecord(null, null));
    await expect(service.confirm('t1', 'other')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.transaction.update).not.toHaveBeenCalled();
  });

  it('preserves the first confirmation timestamp on repeated confirmation', async () => {
    const original = new Date('2026-12-01T10:00:00Z');
    prisma.transaction.findUnique
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce(participantRecord(original, null))
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce(participantRecord(original, null));
    prisma.transaction.update.mockResolvedValue({});
    prisma.transaction.findUniqueOrThrow.mockResolvedValue({ id: 't1', status: TransactionStatus.IN_PROGRESS });
    await service.confirm('t1', 'student');
    const firstTimestamp = prisma.transaction.update.mock.calls[0][0].data.requesterConfirmedAt;
    expect(firstTimestamp).toBeInstanceOf(Date);
    await service.confirm('t1', 'student');
    expect(prisma.transaction.update.mock.calls[1][0].data.requesterConfirmedAt).toBe(firstTimestamp);
  });

  it('does not overwrite completion timestamps when a completed transaction is confirmed again', async () => {
    const completedAt = new Date('2026-12-02T12:00:00Z');
    prisma.transaction.findUnique
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce({ ...participantRecord(new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T11:00:00Z')), status: TransactionStatus.COMPLETED });
    prisma.transaction.findUniqueOrThrow.mockResolvedValue({ id: 't1', status: TransactionStatus.COMPLETED, handoverAt: completedAt, completedAt });
    await service.confirm('t1', 'student');
    expect(prisma.transaction.findUniqueOrThrow).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.update).not.toHaveBeenCalled();
    expect(prisma.listing.update).not.toHaveBeenCalled();
  });

  it.each(['student', 'owner'])('allows %s to cancel an in-progress exchange', async (userId) => {
    prisma.transaction.findUnique
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce({ status: TransactionStatus.IN_PROGRESS, requestId: 'r1', request: { requesterId: 'student', listingId: 'listing', listing: { ownerId: 'owner', status: ListingStatus.RESERVED } } });
    prisma.transaction.findUniqueOrThrow.mockResolvedValue({ id: 't1', status: TransactionStatus.CANCELLED });
    await service.cancel('t1', userId);
    expect(prisma.transaction.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { status: TransactionStatus.CANCELLED } });
    expect(prisma.request.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { status: 'CANCELLED' } });
    expect(prisma.listing.update).toHaveBeenCalledWith({ where: { id: 'listing' }, data: { status: ListingStatus.AVAILABLE } });
  });

  it('rejects cancellation by a non-participant', async () => {
    prisma.transaction.findUnique
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce({ status: TransactionStatus.IN_PROGRESS, requestId: 'r1', request: { requesterId: 'student', listingId: 'listing', listing: { ownerId: 'owner' } } });
    await expect(service.cancel('t1', 'other')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.transaction.update).not.toHaveBeenCalled();
  });

  it('rejects cancellation after completion', async () => {
    prisma.transaction.findUnique
      .mockResolvedValueOnce({ id: 't1', request: { listingId: 'listing' } })
      .mockResolvedValueOnce({ status: TransactionStatus.COMPLETED, requestId: 'r1', request: { requesterId: 'student', listingId: 'listing', listing: { ownerId: 'owner' } } });
    await expect(service.cancel('t1', 'student')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.transaction.update).not.toHaveBeenCalled();
  });
});
