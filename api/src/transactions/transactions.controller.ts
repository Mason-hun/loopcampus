import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { SafeUser } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { TransactionsService } from './transactions.service.js';
type AuthRequest = Request & { user: SafeUser };
@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}
  @Get('mine') mine(@Req() req: AuthRequest) { return this.service.mine(req.user.id); }
  @Patch(':id/confirm-completion') confirm(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.confirm(id, req.user.id); }
  @Patch(':id/cancel') cancel(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.cancel(id, req.user.id); }
}
