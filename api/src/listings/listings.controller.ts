import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { SafeUser } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { MAX_LISTING_IMAGE_BYTES } from './cloudinary.service.js';
import type { ImageUploadFile } from './cloudinary.service.js';
import {
  BrowseListingsDto,
  CreateListingDto,
  UpdateListingDto,
} from './listings.dto.js';
import { ListingsService } from './listings.service.js';

type AuthenticatedRequest = Request & { user: SafeUser };

@Controller('listings')
export class ListingsController {
  constructor(private readonly listingsService: ListingsService) {}

  @Post('images/upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: MAX_LISTING_IMAGE_BYTES, files: 1, fields: 0, parts: 1 },
  }))
  uploadNewListingImage(
    @UploadedFile() file: ImageUploadFile | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.listingsService.uploadNewListingImage(request.user.id, file);
  }

  @Post(':id/images/upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: MAX_LISTING_IMAGE_BYTES, files: 1, fields: 0, parts: 1 },
  }))
  uploadListingImage(
    @Param('id') id: string,
    @UploadedFile() file: ImageUploadFile | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.listingsService.uploadListingImage(id, request.user.id, file);
  }

  @Get()
  browse(@Query() query: BrowseListingsDto) {
    return this.listingsService.browse(query);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  mine(@Req() request: AuthenticatedRequest) {
    return this.listingsService.mine(request.user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.listingsService.findAvailableById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateListingDto,
  ) {
    return this.listingsService.create(request.user.id, body);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateListingDto,
  ) {
    return this.listingsService.update(id, request.user.id, body);
  }

  @Patch(':id/withdraw')
  @UseGuards(JwtAuthGuard)
  withdraw(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.listingsService.withdraw(id, request.user.id);
  }
}
