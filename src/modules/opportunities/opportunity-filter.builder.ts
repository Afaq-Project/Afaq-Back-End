import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ListOpportunitiesDto } from './dto/list-opportunities.dto';

/**
 * Builds a Prisma Where clause for filtering canonical PUBLISHED opportunities.
 * Can be reused across modules that need to apply opportunity filters.
 */
export function buildOpportunityWhere(
  dto: Partial<ListOpportunitiesDto>,
): Prisma.OpportunityWhereInput {
  if (dto.deadline_from && dto.deadline_to) {
    if (new Date(dto.deadline_from) > new Date(dto.deadline_to)) {
      throw new BadRequestException(
        `deadline_from must not be later than deadline_to`,
        'INVALID_DATE_RANGE',
      );
    }
  }

  const where: Prisma.OpportunityWhereInput = {
    publicationStatus: 'PUBLISHED',
  };

  if (dto.country) {
    where.countries = {
      some: {
        country: {
          OR: [
            { nameEn: { equals: dto.country, mode: 'insensitive' } },
            { isoCode: { equals: dto.country, mode: 'insensitive' } },
            { isoCode2: { equals: dto.country, mode: 'insensitive' } },
          ],
        },
      },
    };
  }
  if (dto.opportunity_type) {
    where.opportunityType = {
      is: {
        OR: [
          { code: { equals: dto.opportunity_type, mode: 'insensitive' } },
          { nameEn: { equals: dto.opportunity_type, mode: 'insensitive' } },
        ],
      },
    };
  }
  if (dto.funding_type) {
    where.fundingDescription = {
      equals: dto.funding_type,
      mode: 'insensitive',
    };
  }
  if (dto.is_remote !== undefined) {
    where.isRemote = { equals: dto.is_remote };
  }
  if (dto.source_id) {
    where.sourceId = { equals: dto.source_id };
  }

  if (dto.deadline_from || dto.deadline_to) {
    where.deadline = {};
    if (dto.deadline_from) {
      where.deadline.gte = new Date(dto.deadline_from);
    }
    if (dto.deadline_to) {
      where.deadline.lte = new Date(dto.deadline_to);
    }
  }

  if (dto.study_levels) {
    const levels = dto.study_levels
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (levels.length > 0) {
      where.educationLevels = {
        some: {
          educationLevel: {
            OR: [
              { code: { in: levels, mode: 'insensitive' } },
              { nameEn: { in: levels, mode: 'insensitive' } },
            ],
          },
        },
      };
    }
  }

  if (dto.fields_of_study) {
    const fields = dto.fields_of_study
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (fields.length > 0) {
      where.majors = {
        some: {
          major: {
            nameEn: { in: fields, mode: 'insensitive' },
          },
        },
      };
    }
  }

  if (dto.q) {
    const qTrimmed = dto.q.trim();
    if (qTrimmed) {
      where.OR = [
        { title: { contains: qTrimmed, mode: 'insensitive' } },
        { description: { contains: qTrimmed, mode: 'insensitive' } },
      ];
    }
  }

  return where;
}
