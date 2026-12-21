import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExperienceType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export const EXPERIENCE_STATUS_VALUES = ['current', 'past'] as const;
export type ExperienceStatusFilter = (typeof EXPERIENCE_STATUS_VALUES)[number];

export const EXPERIENCE_SORT_BY_VALUES = [
  'startDate',
  'updatedAt',
  'createdAt',
] as const;
export type ExperienceSortBy = (typeof EXPERIENCE_SORT_BY_VALUES)[number];

export const EXPERIENCE_SORT_ORDER_VALUES = ['asc', 'desc'] as const;
export type ExperienceSortOrder = (typeof EXPERIENCE_SORT_ORDER_VALUES)[number];

export class GetExperiencesDto extends PaginationDto {
  @ApiPropertyOptional({
    enum: ExperienceType,
    description: 'Filter by experience type',
  })
  @IsOptional()
  @IsEnum(ExperienceType)
  type?: ExperienceType;

  @ApiPropertyOptional({
    enum: EXPERIENCE_STATUS_VALUES,
    description: 'Filter by ongoing (current) or completed (past) experiences',
  })
  @IsOptional()
  @IsIn(EXPERIENCE_STATUS_VALUES)
  status?: ExperienceStatusFilter;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Filter experiences that have a certificate attached or linked',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) {
      return true;
    }
    if (value === 'false' || value === false) {
      return false;
    }
    return value;
  })
  @IsBoolean()
  withCertificate?: boolean;

  @ApiPropertyOptional({
    enum: EXPERIENCE_SORT_BY_VALUES,
    default: 'startDate',
  })
  @IsOptional()
  @IsIn(EXPERIENCE_SORT_BY_VALUES)
  sortBy?: ExperienceSortBy = 'startDate';

  @ApiPropertyOptional({
    enum: EXPERIENCE_SORT_ORDER_VALUES,
    default: 'desc',
  })
  @IsOptional()
  @IsIn(EXPERIENCE_SORT_ORDER_VALUES)
  sortOrder?: ExperienceSortOrder = 'desc';
}
