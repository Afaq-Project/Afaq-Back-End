import { Test, TestingModule } from '@nestjs/testing';
import { OpportunityPublicationStatus } from '@prisma/client';
import { PrismaService } from '@/prisma';
import { RecommendationsRepository } from './recommendations.repository';

describe('RecommendationsRepository', () => {
  let repository: RecommendationsRepository;
  let mockPrisma: {
    matchScore: {
      findMany: jest.Mock;
      count: jest.Mock;
    };
  };

  beforeEach(async () => {
    mockPrisma = {
      matchScore: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecommendationsRepository,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    repository = module.get<RecommendationsRepository>(
      RecommendationsRepository,
    );
    jest.clearAllMocks();
  });

  it('enforces strict PUBLISHED allowlist when include_expired is false', async () => {
    await repository.findMatches('user-1', { include_expired: false }, 20, 0);

    const findManyArgs = mockPrisma.matchScore.findMany.mock.calls[0][0];
    expect(findManyArgs.where.opportunity.is.publicationStatus).toBe(
      OpportunityPublicationStatus.PUBLISHED,
    );
  });

  it('enforces strict PUBLISHED allowlist when include_expired is true', async () => {
    await repository.findMatchesWithOpportunity(
      'user-1',
      { include_expired: true },
      20,
      0,
    );

    const findManyArgs = mockPrisma.matchScore.findMany.mock.calls[0][0];
    expect(findManyArgs.where.opportunity.is.publicationStatus).toBe(
      OpportunityPublicationStatus.PUBLISHED,
    );
  });
});
