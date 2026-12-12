import { IsEmail, IsString, ValidateIf } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

// These fields belong to the shared users table.
export class UpdateUserDto {
    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @ApiPropertyOptional({ example: 'Updated Name' })
    name?: string;

    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @ApiPropertyOptional({ example: '+8801712345678' })
    phone?: string;

    @ValidateIf((_, value) => value !== undefined)
    @IsEmail()
    @ApiPropertyOptional({ example: 'updated@example.com' })
    email?: string;
}
