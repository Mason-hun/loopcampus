import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ListingStatus, Prisma, RequestStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateRequestDto } from './requests.dto.js';

const requestSelect = {
  id: true, listingId: true, requesterId: true, message: true, status: true, createdAt: true, updatedAt: true,
  requester: { select: { id: true, fullName: true, institution: true } },
  listing: { select: { id: true, ownerId: true, title: true, status: true } },
} satisfies Prisma.RequestSelect;

@Injectable()
export class RequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(requesterId: string, input: CreateRequestDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${input.listingId} FOR UPDATE`;
        const listing = await tx.listing.findUnique({ where: { id: input.listingId }, select: { id: true, ownerId: true, status: true } });
        if (!listing) throw new NotFoundException('Listing not found.');
        if (listing.ownerId === requesterId) throw new ForbiddenException('You cannot request your own listing.');
        if (listing.status !== ListingStatus.AVAILABLE) throw new ConflictException('Only available listings can receive requests.');
        const pending = await tx.request.findFirst({ where: { listingId: listing.id, requesterId, status: RequestStatus.PENDING }, select: { id: true } });
        if (pending) throw new ConflictException('You already have a pending request for this listing.');
        return tx.request.create({ data: { listingId: listing.id, requesterId, message: input.message ?? null }, select: requestSelect });
      });
    } catch (error) { return translateRequestError(error); }
  }

  mine(requesterId: string) {
    return this.prisma.request.findMany({ where: { requesterId }, select: requestSelect, orderBy: { createdAt: 'desc' } });
  }

  received(ownerId: string) {
    return this.prisma.request.findMany({ where: { listing: { ownerId } }, select: requestSelect, orderBy: { createdAt: 'desc' } });
  }

  async cancel(id: string, requesterId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const initial = await tx.request.findUnique({ where: { id }, select: { id: true, listingId: true } });
        if (!initial) throw new NotFoundException('Request not found.');
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${initial.listingId} FOR UPDATE`;
        const request = await tx.request.findUnique({ where: { id }, select: { id: true, requesterId: true, listingId: true, status: true } });
        if (!request) throw new NotFoundException('Request not found.');
        if (request.requesterId !== requesterId) throw new ForbiddenException('Only the requester can cancel this request.');
        if (request.status !== RequestStatus.PENDING) throw new ConflictException('Only pending requests can be cancelled.');
        return tx.request.update({ where: { id }, data: { status: RequestStatus.CANCELLED }, select: requestSelect });
      });
    } catch (error) { return translateRequestError(error); }
  }

  async accept(id: string, ownerId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const initial = await tx.request.findUnique({ where: { id }, select: { id: true, listingId: true } });
        if (!initial) throw new NotFoundException('Request not found.');
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${initial.listingId} FOR UPDATE`;
        const request = await tx.request.findUnique({ where: { id }, select: { id: true, listingId: true, requesterId: true, status: true, listing: { select: { ownerId: true, status: true } } } });
        if (!request) throw new NotFoundException('Request not found.');
        if (request.listing.ownerId !== ownerId) throw new ForbiddenException('Only the listing owner can accept this request.');
        if (request.status !== RequestStatus.PENDING) throw new ConflictException('Only pending requests can be accepted.');
        if (request.listing.status !== ListingStatus.AVAILABLE) throw new ConflictException('Listing is no longer available.');
        await tx.request.update({ where: { id }, data: { status: RequestStatus.ACCEPTED } });
        await tx.request.updateMany({ where: { listingId: request.listingId, id: { not: id }, status: RequestStatus.PENDING }, data: { status: RequestStatus.REJECTED } });
        await tx.listing.update({ where: { id: request.listingId }, data: { status: ListingStatus.RESERVED } });
        const transaction = await tx.transaction.create({ data: { requestId: id }, select: { id: true, requestId: true, status: true, createdAt: true } });
        return { request: await tx.request.findUniqueOrThrow({ where: { id }, select: requestSelect }), transaction };
      });
    } catch (error) { return translateRequestError(error); }
  }

  async reject(id: string, ownerId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const initial = await tx.request.findUnique({ where: { id }, select: { id: true, listingId: true } });
        if (!initial) throw new NotFoundException('Request not found.');
        await tx.$queryRaw`SELECT "id" FROM "Listing" WHERE "id" = ${initial.listingId} FOR UPDATE`;
        const request = await tx.request.findUnique({ where: { id }, select: { id: true, status: true, listing: { select: { ownerId: true } } } });
        if (!request) throw new NotFoundException('Request not found.');
        if (request.listing.ownerId !== ownerId) throw new ForbiddenException('Only the listing owner can reject this request.');
        if (request.status !== RequestStatus.PENDING) throw new ConflictException('Only pending requests can be rejected.');
        return tx.request.update({ where: { id }, data: { status: RequestStatus.REJECTED }, select: requestSelect });
      });
    } catch (error) { return translateRequestError(error); }
  }
}

function translateRequestError(error: unknown): never {
  if (error instanceof Error && 'getStatus' in error) throw error;
  if (typeof error === 'object' && error && 'code' in error) {
    const code = String(error.code);
    if (code === 'P2002') throw new ConflictException('A pending request already exists or this listing has an accepted request.');
    if (code === 'P2025' || code === 'P2034') throw new ConflictException('The request or listing changed concurrently.');
  }
  throw error;
}
