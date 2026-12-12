import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength, NotContains } from 'class-validator';

export class CreateFoodCategoryDto {
  @ApiProperty({ example: 'Prepared Meals', minLength: 2, maxLength: 100 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @NotContains('\0', { message: 'name must not contain a NUL character.' })
  name: string;
}
