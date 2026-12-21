import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { SystemSettingsService } from './system-settings.service';
import { SystemSettingKeys } from '../constants/system-settings.keys';
import { CreateExperienceDto } from '../dto/create-experience.dto';
import { GetExperiencesDto } from '../dto/get-experiences.dto';
import { UpdateExperienceDto } from '../dto/update-experience.dto';
import { ProfileService } from './profile.service';

export const EXPERIENCE_SUMMARY_SELECT = {
  id: true,
  title: true,
  organization: true,
  experienceType: true,
  startDate: true,
  endDate: true,
  isCurrent: true,
  certificateDocumentId: true,
  certificateUrl: true,
} as const;

const EXPERIENCE_DETAIL_INCLUDE = {
  certificateDocument: {
    select: {
      id: true,
      displayName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
    },
  },
} as const;

@Injectable()
export class ExperiencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profileService: ProfileService,
    private readonly settings: SystemSettingsService,
  ) {}

  private formatDate(d: Date | null | undefined): string | null {
    return d ? d.toISOString().split('T')[0] : null;
  }

  private toSummary(exp: {
    id: string;
    title: string;
    organization: string;
    experienceType: string;
    startDate: Date;
    endDate: Date | null;
    isCurrent: boolean;
    certificateDocumentId: string | null;
    certificateUrl: string | null;
  }) {
    return {
      id: exp.id,
      title: exp.title,
      organization: exp.organization,
      experienceType: exp.experienceType,
      startDate: this.formatDate(exp.startDate),
      endDate: this.formatDate(exp.endDate),
      isCurrent: exp.isCurrent,
      withCertificate: Boolean(exp.certificateDocumentId || exp.certificateUrl),
    };
  }

  private toDetail<
    T extends {
      startDate: Date;
      endDate: Date | null;
    },
  >(exp: T) {
    return {
      ...exp,
      startDate: this.formatDate(exp.startDate),
      endDate: this.formatDate(exp.endDate),
    };
  }

  private async verifyDocumentOwnership(
    userId: string,
    documentId: string,
  ): Promise<void> {
    const doc = await this.prisma.documents.findFirst({
      where: { id: documentId, userId },
      select: { id: true },
    });
    if (!doc) {
      throw new BadRequestException({
        code: 'INVALID_DOCUMENT',
        message: 'Certificate document not found or does not belong to user',
      });
    }
  }

  async create(userId: string, dto: CreateExperienceDto) {
    const [count, maxExperiences] = await Promise.all([
      this.prisma.userExperiences.count({ where: { userId } }),
      this.settings.getNumber(SystemSettingKeys.MAX_EXPERIENCES, 10),
    ]);

    if (count >= maxExperiences) {
      throw new ConflictException({
        code: 'MAX_EXPERIENCES_REACHED',
        message: `Maximum of ${maxExperiences} experience records allowed`,
      });
    }

    const startDate = new Date(dto.startDate);
    const isCurrent = dto.isCurrent ?? false;
    const endDate = isCurrent
      ? null
      : dto.endDate
        ? new Date(dto.endDate)
        : null;

    if (endDate && endDate < startDate) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'endDate must be after or equal to startDate',
      });
    }

    if (dto.certificateDocumentId) {
      await this.verifyDocumentOwnership(userId, dto.certificateDocumentId);
    }

    const experience = await this.prisma.userExperiences.create({
      data: {
        userId,
        title: dto.title,
        organization: dto.organization,
        experienceType: dto.experienceType,
        location: dto.location,
        startDate,
        endDate,
        isCurrent,
        description: dto.description,
        organizationUrl: dto.organizationUrl,
        certificateUrl: dto.certificateUrl,
        certificateDocumentId: dto.certificateDocumentId,
      },
      include: EXPERIENCE_DETAIL_INCLUDE,
    });

    await this.profileService.recalculate(userId);
    return this.toDetail(experience);
  }

  async findAll(userId: string, query: GetExperiencesDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? 'startDate';
    const sortOrder = query.sortOrder ?? 'desc';

    const andConditions: Prisma.UserExperiencesWhereInput[] = [{ userId }];

    if (query.type) {
      andConditions.push({ experienceType: query.type });
    }

    if (query.status === 'current') {
      andConditions.push({ isCurrent: true });
    } else if (query.status === 'past') {
      andConditions.push({ isCurrent: false });
    }

    if (query.withCertificate === true) {
      andConditions.push({
        OR: [
          { certificateDocumentId: { not: null } },
          { certificateUrl: { not: null } },
        ],
      });
    } else if (query.withCertificate === false) {
      andConditions.push({
        certificateDocumentId: null,
        certificateUrl: null,
      });
    }

    const trimmedSearch = query.search?.trim();
    if (trimmedSearch) {
      andConditions.push({
        OR: [
          { title: { contains: trimmedSearch, mode: 'insensitive' } },
          { organization: { contains: trimmedSearch, mode: 'insensitive' } },
          { location: { contains: trimmedSearch, mode: 'insensitive' } },
          { description: { contains: trimmedSearch, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.UserExperiencesWhereInput = { AND: andConditions };
    const orderBy: Prisma.UserExperiencesOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { updatedAt: 'desc' },
    ];

    const [items, total] = await Promise.all([
      this.prisma.userExperiences.findMany({
        where,
        select: EXPERIENCE_SUMMARY_SELECT,
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.userExperiences.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: items.map((item) => this.toSummary(item)),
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
  }

  async findOne(id: string) {
    const experience = await this.prisma.userExperiences.findUnique({
      where: { id },
      include: EXPERIENCE_DETAIL_INCLUDE,
    });
    if (!experience) {
      throw new NotFoundException({
        code: 'EXPERIENCE_NOT_FOUND',
        message: 'Experience record not found',
      });
    }
    return this.toDetail(experience);
  }

  async update(id: string, userId: string, dto: UpdateExperienceDto) {
    const existing = await this.prisma.userExperiences.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'EXPERIENCE_NOT_FOUND',
        message: 'Experience record not found',
      });
    }

    const effectiveStartDate = dto.startDate
      ? new Date(dto.startDate)
      : existing.startDate;
    const effectiveIsCurrent =
      dto.isCurrent !== undefined ? dto.isCurrent : existing.isCurrent;
    let effectiveEndDate: Date | null;
    if (effectiveIsCurrent) {
      effectiveEndDate = null;
    } else if (dto.endDate === null) {
      effectiveEndDate = null;
    } else if (dto.endDate !== undefined) {
      effectiveEndDate = new Date(dto.endDate);
    } else {
      effectiveEndDate = existing.endDate;
    }

    if (effectiveEndDate && effectiveEndDate < effectiveStartDate) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'endDate must be after or equal to startDate',
      });
    }

    if (
      dto.certificateDocumentId !== undefined &&
      dto.certificateDocumentId !== null
    ) {
      await this.verifyDocumentOwnership(userId, dto.certificateDocumentId);
    }

    const updateData: Prisma.UserExperiencesUncheckedUpdateInput = {
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.organization !== undefined && { organization: dto.organization }),
      ...(dto.experienceType !== undefined && {
        experienceType: dto.experienceType,
      }),
      ...(dto.location !== undefined && { location: dto.location }),
      ...(dto.startDate !== undefined && { startDate: effectiveStartDate }),
      ...(dto.isCurrent !== undefined && { isCurrent: effectiveIsCurrent }),
      ...(dto.endDate !== undefined || dto.isCurrent === true
        ? { endDate: effectiveEndDate }
        : {}),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.organizationUrl !== undefined && {
        organizationUrl: dto.organizationUrl,
      }),
      ...(dto.certificateUrl !== undefined && {
        certificateUrl: dto.certificateUrl,
      }),
      ...(dto.certificateDocumentId !== undefined && {
        certificateDocumentId: dto.certificateDocumentId,
      }),
    };

    const updated = await this.prisma.userExperiences.update({
      where: { id },
      data: updateData,
      include: EXPERIENCE_DETAIL_INCLUDE,
    });

    await this.profileService.recalculate(userId);
    return this.toDetail(updated);
  }

  async remove(id: string, userId: string) {
    await this.prisma.userExperiences.delete({ where: { id } });
    await this.profileService.recalculate(userId);
  }
}
