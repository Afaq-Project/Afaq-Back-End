import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { createHash } from 'crypto';
import { Prisma } from '@prisma/client';
import { ListOpportunitiesDto } from './dto/list-opportunities.dto';
import { OpportunitiesRepository } from './opportunities.repository';
import {
  OPPORTUNITY_FIELD_WHITELIST,
  OPPORTUNITY_DEFAULT_FIELDS,
  OPPORTUNITY_SORT_WHITELIST,
} from './dto/opportunity-fields.enum';
import { buildOpportunityWhere } from './opportunity-filter.builder';
import {
  CanonicalOpportunityRecord,
  buildOpportunitySelect,
  mapOpportunityFields,
} from './opportunity-brief.mapper';

const OPPORTUNITIES_CACHE_TTL_MS = 45_000;
const OPPORTUNITIES_RECENT_CACHE_KEY = 'opp:recent';

@Injectable()
export class OpportunitiesService {
  private readonly logger = new Logger(OpportunitiesService.name);

  constructor(
    private readonly repository: OpportunitiesRepository,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  private buildOrderBy(
    sortField: string,
    sortOrder: 'asc' | 'desc',
  ): Prisma.OpportunityOrderByWithRelationInput {
    switch (sortField) {
      case 'created_at':
        return { createdAt: sortOrder };
      case 'updated_at':
        return { updatedAt: sortOrder };
      case 'deadline':
        return { deadline: sortOrder };
      case 'title':
        return { title: sortOrder };
      case 'opportunity_type':
        return { opportunityType: { code: sortOrder } };
      default:
        return { createdAt: sortOrder };
    }
  }

  /**
   * Retrieves a paginated list of opportunities based on query parameters.
   *
   * @param dto - The ListOpportunitiesDto containing pagination, sorting, and filter params.
   * @returns An object containing the data array and pagination metadata.
   */
  async findMany(dto: ListOpportunitiesDto) {
    this.logger.debug('Fetching opportunities');
    const limit = Math.min(dto.limit ?? 20, 100);
    const page = dto.page ?? 1;
    const skip = (page - 1) * limit;

    // Field selection
    let selectedFields: readonly string[] = OPPORTUNITY_DEFAULT_FIELDS;
    if (dto.fields === '*') {
      selectedFields = OPPORTUNITY_FIELD_WHITELIST;
    } else if (dto.fields) {
      const parsedFields = dto.fields.split(',').map((f) => f.trim());
      const invalid = parsedFields.filter(
        (f) => !(OPPORTUNITY_FIELD_WHITELIST as readonly string[]).includes(f),
      );
      if (invalid.length > 0) {
        throw new BadRequestException(
          `Fields not allowed: ${invalid.join(', ')}`,
          'INVALID_FIELD',
        );
      }
      selectedFields = parsedFields;
    }

    const select = buildOpportunitySelect(selectedFields);

    // Sort parsing
    const sortParam = dto.sort || 'created_at:desc';
    const [sortField, sortOrder] = sortParam.split(':');

    if (
      !(OPPORTUNITY_SORT_WHITELIST as readonly string[]).includes(sortField)
    ) {
      throw new BadRequestException(
        `Sort field '${sortField}' is not allowed`,
        'INVALID_SORT_FIELD',
      );
    }
    if (sortOrder !== 'asc' && sortOrder !== 'desc') {
      throw new BadRequestException(
        `Sort direction must be 'asc' or 'desc'`,
        'VALIDATION_ERROR',
      );
    }

    // Where clause building
    const where = buildOpportunityWhere(dto);

    const normalizedDto: Record<string, unknown> = Object.keys(dto)
      .filter((k) => dto[k as keyof ListOpportunitiesDto] !== undefined)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = dto[key as keyof ListOpportunitiesDto];
        return acc;
      }, {});
    normalizedDto.page = page;
    normalizedDto.limit = limit;
    normalizedDto.sort = sortParam;
    normalizedDto.fields = selectedFields.join(',');
    const hash = createHash('sha1')
      .update(JSON.stringify(normalizedDto))
      .digest('hex');
    const cacheKey = `opp:list:${hash}`;

    try {
      const cached = await this.cacheManager.get<{
        data: unknown[];
        meta: {
          pagination: {
            total: number;
            page: number;
            limit: number;
            totalPages: number;
            hasNext: boolean;
            hasPrev: boolean;
          };
        };
      }>(cacheKey);
      if (cached) {
        return cached;
      }
    } catch (e: unknown) {
      this.logger.warn(
        `Cache get error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    const { data, total } =
      sortField === 'country'
        ? await this.repository.findManySortedByCountry({
            skip,
            take: limit,
            where,
            filters: dto,
            sortOrder,
            select,
          })
        : await this.repository.findMany({
            skip,
            take: limit,
            where,
            orderBy: this.buildOrderBy(sortField, sortOrder),
            select,
          });

    const mappedData = data.map((row) =>
      mapOpportunityFields(
        row as unknown as CanonicalOpportunityRecord,
        selectedFields,
      ),
    );

    const totalPages = Math.ceil(total / limit);
    const result = {
      data: mappedData,
      meta: {
        pagination: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1,
        },
      },
    };

    try {
      await this.cacheManager.set(cacheKey, result, OPPORTUNITIES_CACHE_TTL_MS);
    } catch (e: unknown) {
      this.logger.warn(
        `Cache set error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    return result;
  }

  /**
   * Retrieves a single opportunity by its ID.
   *
   * @param id - The UUID of the opportunity.
   * @param fields - Optional comma-separated fields to return.
   * @returns The opportunity object.
   */
  async findById(id: string, fields?: string) {
    let selectedFields: readonly string[] = OPPORTUNITY_FIELD_WHITELIST;
    if (fields === '*') {
      selectedFields = OPPORTUNITY_FIELD_WHITELIST;
    } else if (fields) {
      const parsedFields = fields.split(',').map((f) => f.trim());
      const invalid = parsedFields.filter(
        (f) => !(OPPORTUNITY_FIELD_WHITELIST as readonly string[]).includes(f),
      );
      if (invalid.length > 0) {
        throw new BadRequestException(
          `Fields not allowed: ${invalid.join(', ')}`,
          'INVALID_FIELD',
        );
      }
      selectedFields = parsedFields;
    }

    const select = buildOpportunitySelect(selectedFields);

    const opportunity = await this.repository.findById({
      where: { id, publicationStatus: 'PUBLISHED' },
      select,
    });

    if (!opportunity) {
      throw new NotFoundException(
        'Opportunity not found',
        'OPPORTUNITY_NOT_FOUND',
      );
    }

    return mapOpportunityFields(opportunity, selectedFields);
  }

  /**
   * Retrieves the 10 most recent opportunities.
   */
  async findTopTen() {
    this.logger.debug('Fetching top 10 recent opportunities');

    try {
      const cached = await this.cacheManager.get<unknown[]>(
        OPPORTUNITIES_RECENT_CACHE_KEY,
      );
      if (cached) {
        return cached;
      }
    } catch (e: unknown) {
      this.logger.warn(
        `Cache get error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    const select = buildOpportunitySelect(OPPORTUNITY_DEFAULT_FIELDS);

    const rawData = await this.repository.findManyDataOnly({
      skip: 0,
      take: 10,
      orderBy: { createdAt: 'desc' },
      select,
      where: { publicationStatus: 'PUBLISHED' },
    });

    const data = rawData.map((row) =>
      mapOpportunityFields(
        row as unknown as CanonicalOpportunityRecord,
        OPPORTUNITY_DEFAULT_FIELDS,
      ),
    );

    try {
      await this.cacheManager.set(
        OPPORTUNITIES_RECENT_CACHE_KEY,
        data,
        OPPORTUNITIES_CACHE_TTL_MS,
      );
    } catch (e: unknown) {
      this.logger.warn(
        `Cache set error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    return data;
  }
}
