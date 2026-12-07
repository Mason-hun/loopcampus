import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { SafeUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TransactionsService } from './transactions.service';
type AuthRequest = Request & { user: SafeUser };
@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}
  @Get('mine') mine(@Req() req: AuthRequest) { return this.service.mine(req.user.id); }
  @Patch(':id/confirm-completion') confirm(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.confirm(id, req.user.id); }
  @Patch(':id/cancel') cancel(@Param('id') id: string, @Req() req: AuthRequest) { return this.service.cancel(id, req.user.id); }
}
