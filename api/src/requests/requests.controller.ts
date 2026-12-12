import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { SafeUser } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CreateRequestDto } from './requests.dto.js';
import { RequestsService } from './requests.service.js';

type AuthRequest = Request & { user: SafeUser };
@Controller('requests')
@UseGuards(JwtAuthGuard)
export class RequestsController {
  constructor(private readonly service: RequestsService) {}
  @Post() create(@Req() req: AuthRequest, @Body() dto: CreateRequestDto) { return this.service.create(req.user.id, dto); }
  @Get('mine') mine(@Req() req: AuthRequest) { return this.service.mine(req.user.id); }
  @Get('received') received(@Req() req: AuthRequest) { return this.service.received(req.user.id); }
  @Patch(':id/cancel') cancel(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.cancel(id, req.user.id); }
  @Patch(':id/accept') accept(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.accept(id, req.user.id); }
  @Patch(':id/reject') reject(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.reject(id, req.user.id); }
}
