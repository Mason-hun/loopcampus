import { Module } from '@nestjs/common';
import { ListingsController } from './listings.controller.js';
import { CloudinaryService } from './cloudinary.service.js';
import { ListingsService } from './listings.service.js';

@Module({
  controllers: [ListingsController],
  providers: [ListingsService, CloudinaryService],
})
export class ListingsModule {}
