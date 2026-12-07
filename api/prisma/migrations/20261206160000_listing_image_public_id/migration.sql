ALTER TABLE "ListingImage" ADD COLUMN "publicId" TEXT;

CREATE UNIQUE INDEX "ListingImage_publicId_key" ON "ListingImage"("publicId");
