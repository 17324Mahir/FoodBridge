import { IsEnum, ValidateIf } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { AvailabilityStatus } from '../../common/availability-status.enum.js';
import { UpdateProfileDto } from "./update-profile.dto.js";

export class UpdateVolunteerDto extends UpdateProfileDto {
    @ValidateIf((_, value) => value !== undefined)
    @IsEnum(AvailabilityStatus)
    @ApiPropertyOptional({ enum: AvailabilityStatus, example: AvailabilityStatus.AVAILABLE })
    availability?: AvailabilityStatus;
}
