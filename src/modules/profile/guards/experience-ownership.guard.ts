import {
  Injectable,
  CanActivate,
  ExecutionContext,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

interface AuthenticatedExperienceRequest {
  user?: { id: string };
  params?: { id?: string };
}

@Injectable()
export class ExperienceOwnershipGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedExperienceRequest>();
    const user = request.user;
    const experienceId = request.params?.id;

    if (!user || !experienceId) {
      return false;
    }

    const experience = await this.prisma.userExperiences.findUnique({
      where: { id: experienceId },
      select: { userId: true },
    });

    if (!experience || experience.userId !== user.id) {
      throw new NotFoundException({
        code: 'EXPERIENCE_NOT_FOUND',
        message: 'Experience record not found',
      });
    }

    return true;
  }
}
