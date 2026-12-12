import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ListingStatus, RequestStatus, TransactionStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const transactionSelect = {
  id: true, requestId: true, status: true, handoverAt: true, completedAt: true,
  requesterConfirmedAt: true, ownerConfirmedAt: true, createdAt: true, updatedAt: true,
  request: { select: { id: true, status: true, requester: { select: { id: true, fullName: true, institution: true } }, listing: { select: { id: true, ownerId: true, title: true, exchangeMethod: true, price: true, status: true, owner: { select: { id: true, fullName: true, institution: true } } } } } },
};

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  mine(userId: string) {
    return this.prisma.transaction.findMany({ where: { request: { OR: [{ requesterId: userId }, { listing: { ownerId: userId } }] } }, select: transactionSelect, orderBy: { createdAt: 'desc' } });
  }

  async confirm(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const base = await tx.transaction.findUnique({ where: { id }, select: { id: true, request: { select: { listingId: true } } } });
      if (!base) throw new NotFoundException('Transaction not found.');
      await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${base.request.listingId} FOR UPDATE`;
      const current = await tx.transaction.findUnique({ where: { id }, select: { status: true, requesterConfirmedAt: true, ownerConfirmedAt: true, request: { select: { requesterId: true, listingId: true, listing: { select: { ownerId: true } } } } } });
      if (!current) throw new NotFoundException('Transaction not found.');
      const isRequester = current.request.requesterId === userId;
      const isOwner = current.request.listing.ownerId === userId;
      if (!isRequester && !isOwner) throw new ForbiddenException('Only transaction participants can confirm completion.');
      if (current.status !== TransactionStatus.IN_PROGRESS) {
        if (current.status === TransactionStatus.COMPLETED) return tx.transaction.findUniqueOrThrow({ where: { id }, select: transactionSelect });
        throw new ConflictException('Only in-progress transactions can be confirmed.');
      }
      const now = new Date();
      const requesterConfirmedAt = isRequester ? current.requesterConfirmedAt ?? now : current.requesterConfirmedAt;
      const ownerConfirmedAt = isOwner ? current.ownerConfirmedAt ?? now : current.ownerConfirmedAt;
      const completed = Boolean(requesterConfirmedAt && ownerConfirmedAt);
      await tx.transaction.update({ where: { id }, data: {
        requesterConfirmedAt,
        ownerConfirmedAt,
        ...(completed ? {
          status: TransactionStatus.COMPLETED,
          handoverAt: now,
          completedAt: now,
        } : {}),
      } });
      if (completed) await tx.listing.update({ where: { id: current.request.listingId }, data: { status: ListingStatus.COMPLETED } });
      return tx.transaction.findUniqueOrThrow({ where: { id }, select: transactionSelect });
    });
  }

  async cancel(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const base = await tx.transaction.findUnique({ where: { id }, select: { id: true, request: { select: { listingId: true } } } });
      if (!base) throw new NotFoundException('Transaction not found.');
      await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${base.request.listingId} FOR UPDATE`;
      const current = await tx.transaction.findUnique({ where: { id }, select: { status: true, requestId: true, request: { select: { requesterId: true, listingId: true, listing: { select: { ownerId: true, status: true } } } } } });
      if (!current) throw new NotFoundException('Transaction not found.');
      if (current.request.requesterId !== userId && current.request.listing.ownerId !== userId) throw new ForbiddenException('Only transaction participants can cancel.');
      if (current.status !== TransactionStatus.IN_PROGRESS) throw new ConflictException('Only in-progress transactions can be cancelled.');
      await tx.transaction.update({ where: { id }, data: { status: TransactionStatus.CANCELLED } });
      await tx.request.update({ where: { id: current.requestId }, data: { status: RequestStatus.CANCELLED } });
      await tx.listing.update({ where: { id: current.request.listingId }, data: { status: ListingStatus.AVAILABLE } });
      return tx.transaction.findUniqueOrThrow({ where: { id }, select: transactionSelect });
    });
  }
}
