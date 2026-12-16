import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma';
import { OpportunitiesRepository } from './opportunities.repository';

describe('OpportunitiesRepository', () => {
  let repository: OpportunitiesRepository;
  let mockPrisma: {
    $queryRaw: jest.Mock;
    opportunity: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
  };

  beforeEach(async () => {
    mockPrisma = {
      $queryRaw: jest.fn(),
      opportunity: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OpportunitiesRepository,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    repository = module.get<OpportunitiesRepository>(OpportunitiesRepository);
    jest.clearAllMocks();
  });

  describe('findManySortedByCountry', () => {
    it('pushes LATERAL country sort + pagination to PostgreSQL ASC and preserves returned page order', async () => {
      mockPrisma.opportunity.count.mockResolvedValueOnce(4);
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: 'opp-1' },
        { id: 'opp-2' },
        { id: 'opp-3' },
        { id: 'opp-4' },
      ]);
      mockPrisma.opportunity.findMany.mockResolvedValueOnce([
        { id: 'opp-3', title: 'DE' },
        { id: 'opp-1', title: 'AT' },
        { id: 'opp-4', title: 'None' },
        { id: 'opp-2', title: 'FR' },
      ]);

      const result = await repository.findManySortedByCountry({
        skip: 0,
        take: 10,
        where: { publicationStatus: 'PUBLISHED' },
        filters: {},
        sortOrder: 'asc',
        select: { id: true, title: true },
      });

      expect(result.total).toBe(4);
      expect(result.data.map((r) => (r as { id: string }).id)).toEqual([
        'opp-1',
        'opp-2',
        'opp-3',
        'opp-4',
      ]);

      const rawSql = mockPrisma.$queryRaw.mock.calls[0][0] as Prisma.Sql;
      const queryText = rawSql.strings.join('?');
      expect(queryText).toContain('LEFT JOIN LATERAL');
      expect(queryText).toContain(
        'ORDER BY pc.name_en ASC NULLS LAST, o.id ASC',
      );
      expect(queryText).toContain('LIMIT ? OFFSET ?');
      expect(rawSql.values.slice(-2)).toEqual([10, 0]);

      expect(mockPrisma.opportunity.findMany).toHaveBeenCalledTimes(1);
      expect(mockPrisma.opportunity.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['opp-1', 'opp-2', 'opp-3', 'opp-4'] } },
        select: { id: true, title: true },
      });
    });

    it('pushes DESC sort, active filters, and pagination to PostgreSQL', async () => {
      mockPrisma.opportunity.count.mockResolvedValueOnce(4);
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: 'opp-3' },
        { id: 'opp-2' },
      ]);
      mockPrisma.opportunity.findMany.mockResolvedValueOnce([
        { id: 'opp-2', title: 'FR' },
        { id: 'opp-3', title: 'DE' },
      ]);

      const result = await repository.findManySortedByCountry({
        skip: 2,
        take: 2,
        where: { publicationStatus: 'PUBLISHED', isRemote: { equals: false } },
        filters: { is_remote: false, q: 'engineering' },
        sortOrder: 'desc',
        select: { id: true, title: true },
      });

      expect(result.total).toBe(4);
      expect(result.data.map((r) => (r as { id: string }).id)).toEqual([
        'opp-3',
        'opp-2',
      ]);

      const rawSql = mockPrisma.$queryRaw.mock.calls[0][0] as Prisma.Sql;
      const queryText = rawSql.strings.join('?');
      expect(queryText).toContain(
        'ORDER BY pc.name_en DESC NULLS LAST, o.id ASC',
      );
      expect(rawSql.values).toContain(false);
      expect(rawSql.values).toContain('%engineering%');
      expect(rawSql.values.slice(-2)).toEqual([2, 2]);
    });

    it('returns empty data without calling findMany when paginated SQL returns no IDs', async () => {
      mockPrisma.opportunity.count.mockResolvedValueOnce(4);
      mockPrisma.$queryRaw.mockResolvedValueOnce([]);

      const result = await repository.findManySortedByCountry({
        skip: 10,
        take: 5,
        sortOrder: 'asc',
        select: { id: true },
      });

      expect(result).toEqual({ total: 4, data: [] });
      expect(mockPrisma.opportunity.findMany).not.toHaveBeenCalled();
    });
  });
});
