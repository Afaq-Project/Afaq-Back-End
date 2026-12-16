import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '@/prisma';
import { OpportunitiesRepository } from './opportunities.repository';

describe('OpportunitiesRepository', () => {
  let repository: OpportunitiesRepository;
  let mockPrisma: {
    opportunity: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
  };

  beforeEach(async () => {
    mockPrisma = {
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
    const candidates = [
      { id: 'opp-3', countries: [{ country: { nameEn: 'Germany' } }] },
      { id: 'opp-1', countries: [{ country: { nameEn: 'Austria' } }] },
      { id: 'opp-4', countries: [] },
      { id: 'opp-2', countries: [{ country: { nameEn: 'France' } }] },
    ];

    it('sorts alphabetically ascending by primary country name with nulls last', async () => {
      mockPrisma.opportunity.findMany
        .mockResolvedValueOnce(candidates)
        .mockResolvedValueOnce([
          { id: 'opp-3', title: 'DE' },
          { id: 'opp-1', title: 'AT' },
          { id: 'opp-2', title: 'FR' },
          { id: 'opp-4', title: 'None' },
        ]);

      const result = await repository.findManySortedByCountry({
        skip: 0,
        take: 10,
        where: { publicationStatus: 'PUBLISHED' },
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
    });

    it('sorts alphabetically descending by primary country name with nulls last and respects pagination', async () => {
      mockPrisma.opportunity.findMany
        .mockResolvedValueOnce(candidates)
        .mockResolvedValueOnce([
          { id: 'opp-2', title: 'FR' },
          { id: 'opp-3', title: 'DE' },
        ]);

      const result = await repository.findManySortedByCountry({
        skip: 0,
        take: 2,
        where: { publicationStatus: 'PUBLISHED' },
        sortOrder: 'desc',
        select: { id: true, title: true },
      });

      expect(result.total).toBe(4);
      expect(result.data.map((r) => (r as { id: string }).id)).toEqual([
        'opp-3',
        'opp-2',
      ]);
    });

    it('returns empty data without second query when skip exceeds total', async () => {
      mockPrisma.opportunity.findMany.mockResolvedValueOnce(candidates);

      const result = await repository.findManySortedByCountry({
        skip: 10,
        take: 5,
        sortOrder: 'asc',
        select: { id: true },
      });

      expect(result).toEqual({ total: 4, data: [] });
      expect(mockPrisma.opportunity.findMany).toHaveBeenCalledTimes(1);
    });
  });
});
