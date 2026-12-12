import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export enum DeliveryReviewDecision {
  CONFIRM = 'CONFIRM',
  REJECT = 'REJECT',
}

export class ResolveDeliveryDto {
  @ApiProperty({ enum: DeliveryReviewDecision })
  @IsEnum(DeliveryReviewDecision)
  decision: DeliveryReviewDecision;

  @ApiProperty({
    example: 'The NGO verified the time of delivery.',
    maxLength: 500,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'The verified delivery time, required for confirmation.',
  })
  @ValidateIf(
    (dto: ResolveDeliveryDto) =>
      dto.decision === DeliveryReviewDecision.CONFIRM ||
      dto.deliveredAt !== undefined,
  )
  @IsDateString({ strict: true })
  @Matches(/T.+(?:Z|[+-]\d{2}:\d{2})$/, {
    message: 'deliveredAt must include a time and UTC offset',
  })
  deliveredAt?: string;
}
