import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma';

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
    sortOrder: 'asc' | 'desc';
    select: Prisma.OpportunitySelect;
  }) {
    try {
      const candidates = await this.prisma.opportunity.findMany({
        where: params.where,
        select: {
          id: true,
          countries: {
            select: { country: { select: { nameEn: true } } },
            orderBy: { country: { nameEn: 'asc' } },
            take: 1,
          },
        },
      });

      const total = candidates.length;
      if (total === 0) {
        return { total: 0, data: [] };
      }

      const direction = params.sortOrder === 'asc' ? 1 : -1;
      candidates.sort((a, b) => {
        const countryA = a.countries[0]?.country?.nameEn ?? null;
        const countryB = b.countries[0]?.country?.nameEn ?? null;

        if (countryA === null && countryB === null) {
          return a.id.localeCompare(b.id);
        }
        if (countryA === null) {
          return 1;
        }
        if (countryB === null) {
          return -1;
        }

        const cmp = countryA.localeCompare(countryB, 'en', {
          sensitivity: 'base',
        });
        if (cmp !== 0) {
          return cmp * direction;
        }
        return a.id.localeCompare(b.id);
      });

      const pageIds = candidates
        .slice(params.skip, params.skip + params.take)
        .map((c) => c.id);

      if (pageIds.length === 0) {
        return { total, data: [] };
      }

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
