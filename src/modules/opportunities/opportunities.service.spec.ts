import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { OpportunitiesService } from './opportunities.service';
import { OpportunitiesRepository } from './opportunities.repository';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

describe('OpportunitiesService', () => {
  let service: OpportunitiesService;
  let repository: OpportunitiesRepository;

  const mockRepository = {
    findMany: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findManySortedByCountry: jest
      .fn()
      .mockResolvedValue({ data: [], total: 0 }),
    findManyDataOnly: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue({ id: 'some-id' }),
  };

  const mockCacheManager = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OpportunitiesService,
        { provide: OpportunitiesRepository, useValue: mockRepository },
        { provide: CACHE_MANAGER, useValue: mockCacheManager },
      ],
    }).compile();

    service = module.get<OpportunitiesService>(OpportunitiesService);
    repository = module.get<OpportunitiesRepository>(OpportunitiesRepository);
    jest.clearAllMocks();
    mockCacheManager.get.mockResolvedValue(null);
    mockCacheManager.set.mockResolvedValue(undefined);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(repository).toBeDefined();
  });

  describe('findMany', () => {
    it('Default params → skip=0, take=20, orderBy: { createdAt: desc }, 7-field canonical select (EC-001)', async () => {
      await service.findMany({});

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
          orderBy: { createdAt: 'desc' },
          where: expect.objectContaining({ publicationStatus: 'PUBLISHED' }),
          select: expect.objectContaining({
            id: true,
            title: true,
            providerInstitution: { select: { nameEn: true } },
            countries: {
              select: { country: { select: { nameEn: true } } },
              orderBy: { country: { nameEn: 'asc' } },
              take: 1,
            },
            deadline: true,
            opportunityType: { select: { code: true, nameEn: true } },
            isRemote: true,
          }),
        }),
      );

      const callArgs = mockRepository.findMany.mock.calls[0][0];

      expect(Object.keys(callArgs.select)).toHaveLength(7);
    });

    it('sort=country:asc → delegates to findManySortedByCountry with sortOrder asc and dto filters', async () => {
      mockRepository.findManySortedByCountry.mockResolvedValueOnce({
        total: 2,
        data: [
          { id: '1', countries: [{ country: { nameEn: 'Austria' } }] },
          { id: '2', countries: [{ country: { nameEn: 'Germany' } }] },
        ],
      });

      const dto = { sort: 'country:asc', is_remote: false };
      const res = await service.findMany(dto);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findManySortedByCountry).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
          sortOrder: 'asc',
          filters: dto,
          where: expect.objectContaining({ publicationStatus: 'PUBLISHED' }),
        }),
      );
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).not.toHaveBeenCalled();
      expect(res.data).toHaveLength(2);
      expect((res.data[0] as { country: string }).country).toBe('Austria');
      expect((res.data[1] as { country: string }).country).toBe('Germany');
    });

    it('sort=country:desc → delegates to findManySortedByCountry with sortOrder desc and dto filters', async () => {
      const dto = { sort: 'country:desc', page: 2, limit: 5, q: 'ai' };
      await service.findMany(dto);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findManySortedByCountry).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 5,
          take: 5,
          sortOrder: 'desc',
          filters: dto,
        }),
      );
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).not.toHaveBeenCalled();
    });

    it('sort=opportunity_type:asc → orders by opportunityType.code to match emitted field', async () => {
      await service.findMany({ sort: 'opportunity_type:asc' });

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { opportunityType: { code: 'asc' } },
        }),
      );
    });

    it('limit=9999 → repository receives take=100 (EC-002)', async () => {
      await service.findMany({ limit: 9999 });

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 100 }),
      );
    });

    it('page=99999 → returns empty data array + correct meta (EC-003)', async () => {
      const res = await service.findMany({ page: 99999, limit: 10 });
      expect(res.data).toEqual([]);
      expect(res.meta).toEqual({
        pagination: {
          page: 99999,
          limit: 10,
          total: 0,
          totalPages: 0,
          hasNext: false,
          hasPrev: true,
        },
      });
    });

    it('sort=forbidden:asc → throws BadRequestException with INVALID_SORT_FIELD (EC-004)', async () => {
      await expect(service.findMany({ sort: 'forbidden:asc' })).rejects.toThrow(
        new BadRequestException(
          `Sort field 'forbidden' is not allowed`,
          'INVALID_SORT_FIELD',
        ),
      );
    });

    it('sort=title:sideways → throws BadRequestException with VALIDATION_ERROR (EC-005)', async () => {
      await expect(
        service.findMany({ sort: 'title:sideways' }),
      ).rejects.toThrow(
        new BadRequestException(
          `Sort direction must be 'asc' or 'desc'`,
          'VALIDATION_ERROR',
        ),
      );
    });

    it('fields=not_real → throws BadRequestException with INVALID_FIELD (EC-006)', async () => {
      await expect(service.findMany({ fields: 'not_real' })).rejects.toThrow(
        new BadRequestException('Fields not allowed: not_real'),
      );
    });

    it('fields=* → select has all 18 canonical keys (EC-007)', async () => {
      await service.findMany({ fields: '*' });

      const callArgs = mockRepository.findMany.mock.calls[0][0];

      expect(Object.keys(callArgs.select)).toHaveLength(18);
    });

    it('fields omitted → select has exactly 7 keys (EC-008)', async () => {
      await service.findMany({});

      const callArgs = mockRepository.findMany.mock.calls[0][0];

      expect(Object.keys(callArgs.select)).toHaveLength(7);
    });

    it('deadline_from=2027-01-01, deadline_to=2026-01-01 → throws BadRequestException with INVALID_DATE_RANGE (EC-009)', async () => {
      await expect(
        service.findMany({
          deadline_from: '2027-01-01',
          deadline_to: '2026-01-01',
        }),
      ).rejects.toThrow(
        new BadRequestException(
          `deadline_from must not be later than deadline_to`,
          'INVALID_DATE_RANGE',
        ),
      );
    });

    it('study_levels=Master,PhD → where clause filters educationLevels relation (EC-012)', async () => {
      await service.findMany({ study_levels: 'Master,PhD' });

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            educationLevels: {
              some: {
                educationLevel: {
                  OR: [
                    { code: { in: ['Master', 'PhD'], mode: 'insensitive' } },
                    { nameEn: { in: ['Master', 'PhD'], mode: 'insensitive' } },
                  ],
                },
              },
            },
          }),
        }),
      );
    });

    it('fields_of_study=CS,Math → where clause filters majors relation (EC-012)', async () => {
      await service.findMany({ fields_of_study: 'CS,Math' });

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            majors: {
              some: {
                major: {
                  nameEn: { in: ['CS', 'Math'], mode: 'insensitive' },
                },
              },
            },
          }),
        }),
      );
    });

    it('q=master → where clause contains OR with contains: master + mode: insensitive on title and description (EC-014)', async () => {
      await service.findMany({ q: 'master' });

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { title: { contains: 'master', mode: 'insensitive' } },
              { description: { contains: 'master', mode: 'insensitive' } },
            ],
          }),
        }),
      );
    });
  });

  it('sort=forbidden:asc → error code is INVALID_SORT_FIELD, not SYSTEM_BAD_REQUEST', async () => {
    try {
      await service.findMany({ sort: 'forbidden:asc' });
      throw new Error('expected exception');
    } catch (err) {
      const response = (err as BadRequestException).getResponse() as {
        error?: string;
      };
      expect(response.error).toBe('INVALID_SORT_FIELD');
    }
  });

  it('study_levels=Master,,PhD → educationLevels filter contains only non-empty entries (EC-012)', async () => {
    await service.findMany({ study_levels: 'Master,,PhD' });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(repository.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          educationLevels: {
            some: {
              educationLevel: {
                OR: [
                  { code: { in: ['Master', 'PhD'], mode: 'insensitive' } },
                  { nameEn: { in: ['Master', 'PhD'], mode: 'insensitive' } },
                ],
              },
            },
          },
        }),
      }),
    );
  });

  describe('findById', () => {
    it('findById error code check', async () => {
      mockRepository.findById.mockResolvedValueOnce(null);
      try {
        await service.findById('some-id');
        throw new Error('expected exception');
      } catch (err) {
        const response = (err as NotFoundException).getResponse() as {
          error?: string;
        };
        expect(response.error).toBe('OPPORTUNITY_NOT_FOUND');
      }
    });

    it('Valid ID, Prisma returns record → record returned with all 18 mapped fields (EC-019, FR-015)', async () => {
      const mockRecord = {
        id: 'some-id',
        title: 'Test Title',
        providerInstitution: { nameEn: 'DAAD' },
        countries: [{ country: { nameEn: 'Germany' } }],
        cities: [
          { city: { nameEn: 'Berlin', country: { nameEn: 'Germany' } } },
        ],
        deadline: null,
        opportunityType: { code: 'scholarship', nameEn: 'Scholarship' },
        isRemote: false,
        description: 'Desc',
        eligibilityText: 'Elig',
        fundingDescription: 'fully_funded',
        applicationUrl: 'https://apply.example.com',
        sourceUrl: 'https://source.example.com',
        educationLevels: [
          { educationLevel: { code: 'masters', nameEn: 'Masters' } },
        ],
        majors: [{ major: { nameEn: 'CS' } }],
        sourceId: 'src-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      };
      mockRepository.findById.mockResolvedValueOnce(mockRecord);

      const res = await service.findById('some-id', '*');
      expect(Object.keys(res)).toHaveLength(18);
      expect(res.id).toBe('some-id');
      expect(res.organization).toBe('DAAD');
      expect(res.location).toBe('Berlin, Germany');
      expect(res.studyLevels).toEqual(['masters']);
      expect(res.fieldsOfStudy).toEqual(['CS']);

      const callArgs = mockRepository.findById.mock.calls[0][0];
      expect(Object.keys(callArgs.select)).toHaveLength(18);
    });

    it('Valid ID, fields=id,title → the generated select object has 2 keys (EC-022)', async () => {
      mockRepository.findById.mockResolvedValueOnce({
        id: 'some-id',
        title: 'Some Title',
      });
      const res = await service.findById('some-id', 'id,title');

      expect(res).toEqual({ id: 'some-id', title: 'Some Title' });
      const callArgs = mockRepository.findById.mock.calls[0][0];
      expect(Object.keys(callArgs.select)).toHaveLength(2);
    });

    it('Valid ID, fields=forbidden → throws BadRequestException with INVALID_FIELD (EC-022)', async () => {
      await expect(service.findById('some-id', 'forbidden')).rejects.toThrow(
        new BadRequestException('Fields not allowed: forbidden'),
      );
    });

    it('Valid ID, not found (Prisma returns null) → throws NotFoundException with message "Opportunity not found" and key OPPORTUNITY_NOT_FOUND (EC-021)', async () => {
      mockRepository.findById.mockResolvedValueOnce(null);
      await expect(service.findById('some-id')).rejects.toThrow(
        new NotFoundException('Opportunity not found', 'OPPORTUNITY_NOT_FOUND'),
      );
    });

    it('Prisma connection error during findById → throws ServiceUnavailableException (EC-024)', async () => {
      mockRepository.findById.mockRejectedValueOnce(
        new ServiceUnavailableException(),
      );
      await expect(service.findById('some-id')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('caching & findTopTen', () => {
    it('findMany returns cached result on cache hit without calling repository', async () => {
      const cachedResult = {
        data: [{ id: 'opp-1', title: 'Cached' }],
        meta: {
          pagination: {
            total: 1,
            page: 1,
            limit: 20,
            totalPages: 1,
            hasNext: false,
            hasPrev: false,
          },
        },
      };
      mockCacheManager.get.mockResolvedValueOnce(cachedResult);

      const res = await service.findMany({ page: 1, limit: 20 });

      expect(res).toEqual(cachedResult);
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).not.toHaveBeenCalled();
    });

    it('findMany fails open when cache throws and still queries repository', async () => {
      mockCacheManager.get.mockRejectedValueOnce(new Error('Redis down'));
      mockCacheManager.set.mockRejectedValueOnce(new Error('Redis down'));

      const res = await service.findMany({});

      expect(res.data).toEqual([]);
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).toHaveBeenCalledTimes(1);
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        expect.stringMatching(/^opp:list:[a-f0-9]{40}$/),
        res,
        45_000,
      );
    });

    it('findTopTen uses findManyDataOnly (not findMany/count) and caches under opp:recent for 45s', async () => {
      const recentRaw = [
        {
          id: 'opp-1',
          title: 'Recent',
          providerInstitution: { nameEn: 'Org' },
          countries: [{ country: { nameEn: 'Germany' } }],
          deadline: null,
          opportunityType: { code: 'scholarship', nameEn: 'Scholarship' },
          isRemote: false,
        },
      ];
      mockRepository.findManyDataOnly.mockResolvedValueOnce(recentRaw);

      const res = await service.findTopTen();

      expect(res).toEqual([
        {
          id: 'opp-1',
          title: 'Recent',
          organization: 'Org',
          country: 'Germany',
          deadline: null,
          opportunityType: 'scholarship',
          isRemote: false,
        },
      ]);
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findManyDataOnly).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 10,
          orderBy: { createdAt: 'desc' },
          where: { publicationStatus: 'PUBLISHED' },
        }),
      );
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).not.toHaveBeenCalled();
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'opp:recent',
        res,
        45_000,
      );
    });

    it('findTopTen returns cached result on cache hit without calling repository', async () => {
      const cachedRecent = [{ id: 'opp-cached', title: 'Cached Recent' }];
      mockCacheManager.get.mockResolvedValueOnce(cachedRecent);

      const res = await service.findTopTen();

      expect(res).toEqual(cachedRecent);
      expect(mockCacheManager.get).toHaveBeenCalledWith('opp:recent');
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findManyDataOnly).not.toHaveBeenCalled();
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(repository.findMany).not.toHaveBeenCalled();
    });
  });
});
