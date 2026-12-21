import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CreateExperienceDto } from '../dto/create-experience.dto';
import { GetExperiencesDto } from '../dto/get-experiences.dto';
import { UpdateExperienceDto } from '../dto/update-experience.dto';
import { ExperienceOwnershipGuard } from '../guards/experience-ownership.guard';
import { ExperiencesService } from '../services/experiences.service';

@ApiTags('Profile - Experiences')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('profile/experiences')
export class ExperiencesController {
  constructor(private readonly experiencesService: ExperiencesService) {}

  @Post()
  @ApiOperation({ summary: 'Add an experience record' })
  create(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateExperienceDto,
  ) {
    return this.experiencesService.create(user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List all experience records (summaries) with search & filters',
  })
  findAll(
    @CurrentUser() user: { id: string },
    @Query() query: GetExperiencesDto,
  ) {
    return this.experiencesService.findAll(user.id, query);
  }

  @Get(':id')
  @UseGuards(ExperienceOwnershipGuard)
  @ApiOperation({ summary: 'Get full details of an experience record' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.experiencesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(ExperienceOwnershipGuard)
  @ApiOperation({ summary: 'Update an experience record' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: UpdateExperienceDto,
  ) {
    return this.experiencesService.update(id, user.id, dto);
  }

  @Delete(':id')
  @UseGuards(ExperienceOwnershipGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an experience record' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.experiencesService.remove(id, user.id);
  }
}
