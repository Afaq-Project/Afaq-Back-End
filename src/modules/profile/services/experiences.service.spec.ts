import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ExperienceType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { GetExperiencesDto } from '../dto/get-experiences.dto';
import { ExperiencesService } from './experiences.service';
import { ProfileService } from './profile.service';
import { SystemSettingsService } from './system-settings.service';

describe('ExperiencesService', () => {
  let service: ExperiencesService;

  const mockPrisma = {
    userExperiences: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    documents: {
      findFirst: jest.fn(),
    },
  };

  const mockProfileService = {
    recalculate: jest.fn(),
  };

  const mockSettings = {
    getNumber: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExperiencesService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProfileService, useValue: mockProfileService },
        { provide: SystemSettingsService, useValue: mockSettings },
      ],
    }).compile();

    service = module.get<ExperiencesService>(ExperiencesService);
  });

  describe('create', () => {
    it('creates an experience, clears endDate when isCurrent is true, and recalculates profile', async () => {
      mockPrisma.userExperiences.count.mockResolvedValue(0);
      mockSettings.getNumber.mockResolvedValue(10);
      mockPrisma.userExperiences.create.mockResolvedValue({
        id: 'exp-1',
        userId: 'user-1',
        title: 'Backend Engineer',
        organization: 'Afaq',
        experienceType: ExperienceType.WORK,
        location: 'Remote',
        startDate: new Date('2024-01-01'),
        endDate: null,
        isCurrent: true,
        description: 'Built APIs',
        organizationUrl: 'https://afaq.org',
        certificateUrl: null,
        certificateDocumentId: null,
        certificateDocument: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.create('user-1', {
        title: 'Backend Engineer',
        organization: 'Afaq',
        experienceType: ExperienceType.WORK,
        location: 'Remote',
        startDate: '2024-01-01',
        endDate: '2025-01-01',
        isCurrent: true,
        description: 'Built APIs',
        organizationUrl: 'https://afaq.org',
      });

      expect(mockPrisma.userExperiences.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            endDate: null,
            isCurrent: true,
          }),
        }),
      );
      expect(mockProfileService.recalculate).toHaveBeenCalledWith('user-1');
      expect(res.startDate).toBe('2024-01-01');
      expect(res.endDate).toBeNull();
    });

    it('throws ConflictException when MAX_EXPERIENCES is reached', async () => {
      mockPrisma.userExperiences.count.mockResolvedValue(10);
      mockSettings.getNumber.mockResolvedValue(10);

      await expect(
        service.create('user-1', {
          title: 'Role',
          organization: 'Org',
          startDate: '2024-01-01',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException on INVALID_DATE_RANGE', async () => {
      mockPrisma.userExperiences.count.mockResolvedValue(0);
      mockSettings.getNumber.mockResolvedValue(10);

      await expect(
        service.create('user-1', {
          title: 'Role',
          organization: 'Org',
          startDate: '2025-05-01',
          endDate: '2024-05-01',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when certificateDocumentId does not belong to user', async () => {
      mockPrisma.userExperiences.count.mockResolvedValue(0);
      mockSettings.getNumber.mockResolvedValue(10);
      mockPrisma.documents.findFirst.mockResolvedValue(null);

      await expect(
        service.create('user-1', {
          title: 'Role',
          organization: 'Org',
          startDate: '2024-01-01',
          certificateDocumentId: 'doc-other-user',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAll', () => {
    it('applies search, type, status, and withCertificate filters and returns lightweight summaries', async () => {
      mockPrisma.userExperiences.findMany.mockResolvedValue([
        {
          id: 'exp-1',
          title: 'ML Intern',
          organization: 'TechCorp',
          experienceType: ExperienceType.INTERNSHIP,
          startDate: new Date('2024-06-01'),
          endDate: null,
          isCurrent: true,
          certificateDocumentId: null,
          certificateUrl: 'https://cert.example.com/1',
        },
      ]);
      mockPrisma.userExperiences.count.mockResolvedValue(1);

      const query = Object.assign(new GetExperiencesDto(), {
        search: 'ML',
        type: ExperienceType.INTERNSHIP,
        status: 'current' as const,
        withCertificate: true,
      });
      const res = await service.findAll('user-1', query);

      expect(res.data).toEqual([
        {
          id: 'exp-1',
          title: 'ML Intern',
          organization: 'TechCorp',
          experienceType: ExperienceType.INTERNSHIP,
          startDate: '2024-06-01',
          endDate: null,
          isCurrent: true,
          withCertificate: true,
        },
      ]);
      expect(res.meta).toEqual({
        pagination: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
          hasNext: false,
          hasPrev: false,
        },
      });
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when experience does not exist', async () => {
      mockPrisma.userExperiences.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing-id')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('supports clearing optional fields with null and recalculates profile', async () => {
      mockPrisma.userExperiences.findUnique.mockResolvedValue({
        id: 'exp-1',
        userId: 'user-1',
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-06-01'),
        isCurrent: false,
      });
      mockPrisma.userExperiences.update.mockResolvedValue({
        id: 'exp-1',
        userId: 'user-1',
        title: 'Updated Role',
        organization: 'Org',
        experienceType: ExperienceType.WORK,
        location: null,
        startDate: new Date('2024-01-01'),
        endDate: null,
        isCurrent: true,
        description: null,
        organizationUrl: null,
        certificateUrl: null,
        certificateDocumentId: null,
        certificateDocument: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await service.update('exp-1', 'user-1', {
        title: 'Updated Role',
        isCurrent: true,
        organizationUrl: null,
        certificateUrl: null,
        certificateDocumentId: null,
      });

      expect(res.endDate).toBeNull();
      expect(res.organizationUrl).toBeNull();
      expect(mockProfileService.recalculate).toHaveBeenCalledWith('user-1');
    });
  });

  describe('remove', () => {
    it('deletes experience and recalculates profile', async () => {
      mockPrisma.userExperiences.delete.mockResolvedValue({ id: 'exp-1' });
      await service.remove('exp-1', 'user-1');
      expect(mockPrisma.userExperiences.delete).toHaveBeenCalledWith({
        where: { id: 'exp-1' },
      });
      expect(mockProfileService.recalculate).toHaveBeenCalledWith('user-1');
    });
  });
});
