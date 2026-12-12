import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ name: 'UpdateVolunteerProfileDto' })
export class UpdateVolunteerDto {
  @ApiPropertyOptional({ example: 'Updated Volunteer Name', maxLength: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @ApiPropertyOptional({ example: '+8801712345678', maxLength: 20 })
  phone?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiPropertyOptional({ example: 'Dhanmondi, Dhaka', maxLength: 255 })
  address?: string;
}
