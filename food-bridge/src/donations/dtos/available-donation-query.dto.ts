import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  NotContains,
} from 'class-validator';
import { DonationQueryDto } from './donation-query.dto.js';

export class AvailableDonationQueryDto extends OmitType(DonationQueryDto, [
  'status',
] as const) {
  @ApiPropertyOptional({
    example: 'Dhanmondi',
    maxLength: 100,
    description: 'Case-insensitive search for part of the pickup area.',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @NotContains('\0', { message: 'area must not contain a NUL character.' })
  area?: string;
}
