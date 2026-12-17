import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma';
import { ListOpportunitiesDto } from './dto/list-opportunities.dto';
import { buildOpportunitySqlWhere } from './opportunity-filter.builder';

@Injectable()
export class OpportunitiesRepository {
  private readonly logger = new Logger(OpportunitiesRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async findMany(args: Prisma.OpportunityFindManyArgs) {
    try {
      const [total, data] = await Promise.all([
        this.prisma.opportunity.count({ where: args.where }),
        this.prisma.opportunity.findMany(args),
      ]);
      return { total, data };
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async findManySortedByCountry(params: {
    skip: number;
    take: number;
    where?: Prisma.OpportunityWhereInput;
    filters?: Partial<ListOpportunitiesDto>;
    sortOrder: 'asc' | 'desc';
    select: Prisma.OpportunitySelect;
  }) {
    try {
      const whereSql = buildOpportunitySqlWhere(params.filters ?? {});
      const orderDirectionSql =
        params.sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

      const [total, idRows] = await Promise.all([
        this.prisma.opportunity.count({ where: params.where }),
        this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT o.id
          FROM opportunities o
          LEFT JOIN LATERAL (
            SELECT c.name_en
            FROM opportunity_countries oc
            JOIN countries c ON c.id = oc.country_id
            WHERE oc.opportunity_id = o.id
            ORDER BY c.name_en ASC
            LIMIT 1
          ) pc ON TRUE
          WHERE ${whereSql}
          ORDER BY pc.name_en ${orderDirectionSql} NULLS LAST, o.id ASC
          LIMIT ${params.take} OFFSET ${params.skip}
        `),
      ]);

      if (total === 0 || idRows.length === 0) {
        return { total, data: [] };
      }

      const pageIds = idRows.map((row) => row.id);

      const rows = await this.prisma.opportunity.findMany({
        where: { id: { in: pageIds } },
        select: {
          ...params.select,
          id: true,
        },
      });

      const rowById = new Map(
        rows.map((row) => [(row as { id: string }).id, row]),
      );
      const orderedData = pageIds
        .map((id) => rowById.get(id))
        .filter((row): row is (typeof rows)[number] => row !== undefined);

      return { total, data: orderedData };
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async findManyDataOnly(args: Prisma.OpportunityFindManyArgs) {
    try {
      return await this.prisma.opportunity.findMany(args);
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async findById(args: Prisma.OpportunityFindUniqueArgs) {
    try {
      return await this.prisma.opportunity.findUnique(args);
    } catch (error) {
      this.handleDbError(error);
    }
  }

  private handleDbError(error: unknown): never {
    const e = error as Error;
    this.logger.error(
      `Opportunities DB failure [${e.constructor.name}]: ${e.message}`,
      e.stack,
    );
    if (
      e instanceof Prisma.PrismaClientInitializationError ||
      (e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code.startsWith('P1'))
    ) {
      throw new ServiceUnavailableException('SERVICE_UNAVAILABLE');
    }
    throw error;
  }
}
