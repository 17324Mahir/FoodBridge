import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DeliveryRecordsService } from './delivery-records.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt.guards.js';
import { RolesGuard } from '../common/roles.guard.js';
import { Roles } from '../common/roles.decorator.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import type { AuthUser } from '../common/current-user.decorator.js';
import { UserRole } from '../common/user-role.enum.js';
import { DisputeDeliveryDto } from './dto/dispute-delivery.dto.js';
import { QueryDeliveryRecordsDto } from './dto/query-delivery-records.dto.js';
import { ReportDeliveryDto } from './dto/report-delivery.dto.js';
import { ResolveDeliveryDto } from './dto/resolve-delivery.dto.js';

@ApiTags('Delivery records')
@ApiBearerAuth('access-token')
@Controller('delivery-records')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DeliveryRecordsController {
  constructor(
    private readonly deliveryRecordsService: DeliveryRecordsService,
  ) {}

  @Get()
  @Roles(UserRole.NGO, UserRole.VOLUNTEER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'List delivery records visible to the authenticated user.',
  })
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryDeliveryRecordsDto) {
    return this.deliveryRecordsService.findAll(user, query);
  }

  @Get(':id')
  @Roles(UserRole.NGO, UserRole.VOLUNTEER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get one delivery record visible to the authenticated user.',
  })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deliveryRecordsService.findOne(user, id);
  }

  @Post('assignments/:assignmentId/report')
  @HttpCode(201)
  @Roles(UserRole.VOLUNTEER)
  @ApiOperation({ summary: 'Report the delivered quantity and recipient after pickup.' })
  report(
    @CurrentUser() user: AuthUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: ReportDeliveryDto,
  ) {
    return this.deliveryRecordsService.report(user.userId, assignmentId, dto);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Roles(UserRole.NGO)
  @ApiOperation({ summary: 'Confirm a reported delivery and complete the collection.' })
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.deliveryRecordsService.confirm(user.userId, id);
  }

  @Post(':id/dispute')
  @HttpCode(200)
  @Roles(UserRole.NGO)
  @ApiOperation({ summary: 'Dispute a reported delivery and record the reason.' })
  dispute(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DisputeDeliveryDto,
  ) {
    return this.deliveryRecordsService.dispute(user.userId, id, dto);
  }

  @Post(':id/resolve')
  @HttpCode(200)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Resolve a disputed delivery or late report.' })
  resolve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDeliveryDto,
  ) {
    return this.deliveryRecordsService.resolve(user.userId, id, dto);
  }
}

