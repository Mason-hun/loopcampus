ALTER TABLE "Transaction"
  ADD COLUMN "requesterConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "ownerConfirmedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Request_one_pending_per_requester_listing_key"
ON "Request" ("requesterId", "listingId")
WHERE "status" = 'PENDING';
