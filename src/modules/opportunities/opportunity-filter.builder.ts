import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ListOpportunitiesDto } from './dto/list-opportunities.dto';

const FUNDING_TYPE_KEYWORD_MAP = new Map<string, string>([
  ['full', 'full'],
  ['fully_funded', 'full'],
  ['fully-funded', 'full'],
  ['fully funded', 'full'],
  ['partial', 'partial'],
  ['partially_funded', 'partial'],
  ['partially-funded', 'partial'],
  ['partially funded', 'partial'],
  ['self', 'self'],
  ['self_funded', 'self'],
  ['self-funded', 'self'],
  ['self funded', 'self'],
]);

function resolveFundingTypeKeyword(fundingType?: string): string | null {
  if (!fundingType) {
    return null;
  }
  const trimmed = fundingType.trim();
  if (!trimmed) {
    return null;
  }
  const normalizedKey = trimmed.toLowerCase();
  return FUNDING_TYPE_KEYWORD_MAP.get(normalizedKey) ?? trimmed;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function validateDeadlineRange(dto: Partial<ListOpportunitiesDto>): void {
  if (dto.deadline_from && dto.deadline_to) {
    if (new Date(dto.deadline_from) > new Date(dto.deadline_to)) {
      throw new BadRequestException(
        `deadline_from must not be later than deadline_to`,
        'INVALID_DATE_RANGE',
      );
    }
  }
}

/**
 * Builds a Prisma Where clause for filtering canonical PUBLISHED opportunities.
 * Can be reused across modules that need to apply opportunity filters.
 */
export function buildOpportunityWhere(
  dto: Partial<ListOpportunitiesDto>,
): Prisma.OpportunityWhereInput {
  validateDeadlineRange(dto);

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
  const fundingKeyword = resolveFundingTypeKeyword(dto.funding_type);
  if (fundingKeyword) {
    where.fundingDescription = {
      contains: fundingKeyword,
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

/**
 * Builds a parameterized PostgreSQL WHERE fragment (for alias `o` on `opportunities`)
 * matching `buildOpportunityWhere` semantics for raw SQL queries.
 */
export function buildOpportunitySqlWhere(
  dto: Partial<ListOpportunitiesDto>,
): Prisma.Sql {
  validateDeadlineRange(dto);

  const conditions: Prisma.Sql[] = [
    Prisma.sql`o.publication_status = 'PUBLISHED'::opportunity_publication_status`,
  ];

  if (dto.country) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM opportunity_countries oc_f
      JOIN countries c_f ON c_f.id = oc_f.country_id
      WHERE oc_f.opportunity_id = o.id
        AND (
          LOWER(c_f.name_en) = LOWER(${dto.country})
          OR LOWER(c_f.iso_code) = LOWER(${dto.country})
          OR LOWER(c_f.iso_code2) = LOWER(${dto.country})
        )
    )`);
  }

  if (dto.opportunity_type) {
    conditions.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM opportunity_types ot
      WHERE ot.id = o.opportunity_type_id
        AND (
          LOWER(ot.code) = LOWER(${dto.opportunity_type})
          OR LOWER(ot.name_en) = LOWER(${dto.opportunity_type})
        )
    )`);
  }

  const fundingKeyword = resolveFundingTypeKeyword(dto.funding_type);
  if (fundingKeyword) {
    const pattern = `%${escapeLikePattern(fundingKeyword)}%`;
    conditions.push(
      Prisma.sql`o.funding_description ILIKE ${pattern} ESCAPE '\\'`,
    );
  }

  if (dto.is_remote !== undefined) {
    conditions.push(Prisma.sql`o.is_remote = ${dto.is_remote}`);
  }

  if (dto.source_id) {
    conditions.push(Prisma.sql`o.source_id = ${dto.source_id}::uuid`);
  }

  if (dto.deadline_from) {
    conditions.push(Prisma.sql`o.deadline >= ${new Date(dto.deadline_from)}`);
  }

  if (dto.deadline_to) {
    conditions.push(Prisma.sql`o.deadline <= ${new Date(dto.deadline_to)}`);
  }

  if (dto.study_levels) {
    const lowerLevels = dto.study_levels
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (lowerLevels.length > 0) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1
        FROM opportunity_education_levels oel
        JOIN education_levels el ON el.id = oel.education_level_id
        WHERE oel.opportunity_id = o.id
          AND (
            LOWER(el.code) IN (${Prisma.join(lowerLevels)})
            OR LOWER(el.name_en) IN (${Prisma.join(lowerLevels)})
          )
      )`);
    }
  }

  if (dto.fields_of_study) {
    const lowerFields = dto.fields_of_study
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (lowerFields.length > 0) {
      conditions.push(Prisma.sql`EXISTS (
        SELECT 1
        FROM opportunity_majors om
        JOIN majors m ON m.id = om.major_id
        WHERE om.opportunity_id = o.id
          AND LOWER(m.name_en) IN (${Prisma.join(lowerFields)})
      )`);
    }
  }

  if (dto.q) {
    const qTrimmed = dto.q.trim();
    if (qTrimmed) {
      const pattern = `%${escapeLikePattern(qTrimmed)}%`;
      conditions.push(
        Prisma.sql`(o.title ILIKE ${pattern} ESCAPE '\\' OR o.description ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
  }

  return Prisma.join(conditions, ' AND ');
}
