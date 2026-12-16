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
