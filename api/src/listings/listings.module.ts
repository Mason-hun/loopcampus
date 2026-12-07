import { Module } from '@nestjs/common';
import { ListingsController } from './listings.controller';
import { CloudinaryService } from './cloudinary.service';
import { ListingsService } from './listings.service';

@Module({
  controllers: [ListingsController],
  providers: [ListingsService, CloudinaryService],
})
export class ListingsModule {}
