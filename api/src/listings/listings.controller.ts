import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { SafeUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  BrowseListingsDto,
  CreateListingDto,
  UpdateListingDto,
} from './listings.dto';
import { ListingsService } from './listings.service';

type AuthenticatedRequest = Request & { user: SafeUser };

@Controller('listings')
export class ListingsController {
  constructor(private readonly listingsService: ListingsService) {}

  @Post('images/sign')
  @UseGuards(JwtAuthGuard)
  signNewListingImageUpload(@Req() request: AuthenticatedRequest) {
    return this.listingsService.signNewListingImageUpload(request.user.id);
  }

  @Post(':id/images/sign')
  @UseGuards(JwtAuthGuard)
  signImageUpload(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.listingsService.signImageUpload(id, request.user.id);
  }

  @Get()
  browse(@Query() query: BrowseListingsDto) {
    return this.listingsService.browse(query);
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
