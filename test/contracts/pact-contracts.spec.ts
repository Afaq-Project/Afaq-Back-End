import * as fs from 'fs';
import * as path from 'path';
import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Type,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { HealthCheckService } from '@nestjs/terminus';
import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import * as request from 'supertest';
import { AppModule } from '@/app.module';
import { AllExceptionsFilter } from '@common/filters';
import { AuthGuard } from '@common/guards';
import { TransformInterceptor } from '@common/interceptors';
import { HealthController } from '@modules/health/health.controller';
import { PrismaHealthIndicator } from '@modules/health/prisma-health.indicator';
import { RedisHealthIndicator } from '@modules/health/redis-health.indicator';
import { AuthController } from '@modules/auth/auth.controller';
import { AuthService } from '@modules/auth/auth.service';
import { InvitationsController } from '@modules/auth/invitations.controller';
import { InvitationsService } from '@modules/auth/invitations.service';
import { OAuthProcessorService } from '@modules/auth/services/oauth-processor.service';
import {
  CsrfOriginGuard,
  EmailRateLimitGuard,
  OAuthGuard,
} from '@modules/auth/guards';
import { UsersController } from '@modules/users/users.controller';
import { UsersService } from '@modules/users/users.service';
import { ProfileController } from '@modules/profile/controllers/profile.controller';
import { ProfileService } from '@modules/profile/services/profile.service';
import { DocumentsController } from '@modules/profile/controllers/documents.controller';
import { DocumentsService } from '@modules/profile/services/documents.service';
import { EducationsController } from '@modules/profile/controllers/educations.controller';
import { EducationsService } from '@modules/profile/services/educations.service';
import { LanguagesController } from '@modules/profile/controllers/languages.controller';
import { LanguagesService } from '@modules/profile/services/languages.service';
import { LocalStorageController } from '@modules/profile/controllers/local-storage.controller';
import { LocalStorageService } from '@modules/profile/storage/local-storage.service';
import { PreferencesController } from '@modules/profile/controllers/preferences.controller';
import { PreferencesService } from '@modules/profile/services/preferences.service';
import { ReferenceController } from '@modules/profile/controllers/reference.controller';
import { ReferenceService } from '@modules/profile/services/reference.service';
import { SpecialStatusesController } from '@modules/profile/controllers/special-statuses.controller';
import { SpecialStatusesService } from '@modules/profile/services/special-statuses.service';
import { TestResultsController } from '@modules/profile/controllers/test-results.controller';
import { TestResultsService } from '@modules/profile/services/test-results.service';
import { DocumentOwnershipGuard } from '@modules/profile/guards/document-ownership.guard';
import { EducationOwnershipGuard } from '@modules/profile/guards/education-ownership.guard';
import { LanguageOwnershipGuard } from '@modules/profile/guards/language-ownership.guard';
import { PreferenceOwnershipGuard } from '@modules/profile/guards/preference-ownership.guard';
import { SpecialStatusOwnershipGuard } from '@modules/profile/guards/special-status-ownership.guard';
import { TestResultOwnershipGuard } from '@modules/profile/guards/test-result-ownership.guard';
import { encryptFile } from '@modules/profile/utils/encryption.util';
import { OpportunitiesController } from '@modules/opportunities/opportunities.controller';
import { OpportunitiesService } from '@modules/opportunities/opportunities.service';
import { OpportunitiesRepository } from '@modules/opportunities/opportunities.repository';
import { RecommendationsController } from '@modules/recommendations/recommendations.controller';
import { RecommendationsService } from '@modules/recommendations/recommendations.service';
import { RecommendationsRepository } from '@modules/recommendations/recommendations.repository';
import { NotificationsController } from '@modules/notifications/notifications.controller';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { DraftSpacesController } from '@modules/drafts/spaces/draft-spaces.controller';
import { DraftSpacesService } from '@modules/drafts/spaces/draft-spaces.service';
import { DraftPagesController } from '@modules/drafts/pages/draft-pages.controller';
import { DraftPagesService } from '@modules/drafts/pages/draft-pages.service';
import { DraftAttachmentsController } from '@modules/drafts/attachments/draft-attachments.controller';
import { DraftAttachmentsService } from '@modules/drafts/attachments/draft-attachments.service';
import { DraftTagsController } from '@modules/drafts/tags/draft-tags.controller';
import { DraftTagsService } from '@modules/drafts/tags/draft-tags.service';
import { DraftTemplatesController } from '@modules/drafts/templates/draft-templates.controller';
import { DraftTemplatesService } from '@modules/drafts/templates/draft-templates.service';
import { DraftVersionsController } from '@modules/drafts/versions/draft-versions.controller';
import { DraftVersionsService } from '@modules/drafts/versions/draft-versions.service';
import { DraftExportController } from '@modules/drafts/export/draft-export.controller';
import { DraftExportService } from '@modules/drafts/export/draft-export.service';
import { AiChatController } from '@modules/ai-assistant/ai-chat/ai-chat.controller';
import { AiConversationsController } from '@modules/ai-assistant/ai-conversations/ai-conversations.controller';
import { AiProposalsController } from '@modules/ai-assistant/ai-proposals/ai-proposals.controller';
import { AiProposalsService } from '@modules/ai-assistant/ai-proposals/ai-proposals.service';
import { AiTransformController } from '@modules/ai-assistant/ai-transform/ai-transform.controller';
import { AiAssistantService } from '@modules/ai-assistant/ai-assistant.service';

interface PactInteraction {
  description: string;
  providerState?: string;
  request: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    headers?: Record<string, string>;
    query?: Record<string, string>;
    body?: unknown;
  };
  response: {
    status: number;
    headers?: Record<string, string>;
    body?: unknown;
  };
}

interface PactDocument {
  consumer: { name: string };
  provider: { name: string };
  interactions: PactInteraction[];
  metadata?: {
    pactSpecification?: { version: string };
  };
}

interface RegisteredRoute {
  method: string;
  path: string;
}

interface ExpressLayer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
  };
  name?: string;
  handle?: {
    stack?: ExpressLayer[];
  };
}

const PACT_FILE = path.resolve(
  __dirname,
  '../../pacts/afaq-backend-contract-guard-afaq-backend.json',
);

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROFILE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OPPORTUNITY_ID = '11111111-1111-4111-8111-111111111111';
const SOURCE_ID = '22222222-2222-4222-8222-222222222222';
const NOTIFICATION_ID = '33333333-3333-4333-8333-333333333333';
const SPACE_ID = '44444444-4444-4444-8444-444444444444';
const CONVERSATION_ID = '55555555-5555-4555-8555-555555555555';
const DOCUMENT_ID = '66666666-6666-4666-8666-666666666666';
const DOCUMENT_TYPE_ID = '66666666-6666-4666-8666-666666666601';
const EDUCATION_ID = '77777777-7777-4777-8777-777777777777';
const EDUCATION_LEVEL_ID = '77777777-7777-4777-8777-777777777701';
const INSTITUTION_ID = '77777777-7777-4777-8777-777777777702';
const MAJOR_ID = '77777777-7777-4777-8777-777777777703';
const LANGUAGE_ID = '88888888-8888-4888-8888-888888888888';
const PROFICIENCY_LEVEL_ID = '88888888-8888-4888-8888-888888888801';
const SPECIAL_STATUS_ID = '99999999-9999-4999-8999-999999999999';
const TEST_RESULT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const STANDARDIZED_TEST_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const PAGE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ATTACHMENT_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const TAG_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
const TEMPLATE_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3';
const VERSION_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';
const PROPOSAL_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const COUNTRY_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
const CITY_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
const MAJOR_CATEGORY_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff3';
const MARITAL_STATUS_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff4';

const LOCAL_STORAGE_KEY = '11111111-sample.pdf';
const TEST_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const ALL_CONTROLLERS: Type<unknown>[] = [
  HealthController,
  AuthController,
  InvitationsController,
  UsersController,
  ProfileController,
  DocumentsController,
  EducationsController,
  LanguagesController,
  LocalStorageController,
  PreferencesController,
  ReferenceController,
  SpecialStatusesController,
  TestResultsController,
  OpportunitiesController,
  RecommendationsController,
  NotificationsController,
  DraftSpacesController,
  DraftPagesController,
  DraftAttachmentsController,
  DraftTagsController,
  DraftTemplatesController,
  DraftVersionsController,
  DraftExportController,
  AiChatController,
  AiConversationsController,
  AiProposalsController,
  AiTransformController,
];

const FULL_OPPORTUNITY = {
  id: OPPORTUNITY_ID,
  title: 'DAAD Research Scholarship',
  providerInstitution: { nameEn: 'DAAD' },
  countries: [{ country: { nameEn: 'Germany' } }],
  cities: [{ city: { nameEn: 'Berlin' } }],
  deadline: new Date('2026-12-31T23:59:59.000Z'),
  opportunityType: { code: 'scholarship', nameEn: 'Scholarship' },
  isRemote: false,
  description: 'Fully funded graduate research scholarship in Germany.',
  eligibilityText: 'Open to international graduate applicants.',
  fundingDescription: 'fully_funded',
  applicationUrl: 'https://www.daad.de/apply',
  sourceUrl: 'https://www.daad.de/scholarships/research',
  educationLevels: [
    { educationLevel: { code: 'masters', nameEn: 'Masters' } },
    { educationLevel: { code: 'phd', nameEn: 'PhD' } },
  ],
  majors: [
    { major: { nameEn: 'Computer Science' } },
    { major: { nameEn: 'Engineering' } },
  ],
  sourceId: SOURCE_ID,
  createdAt: new Date('2026-01-10T08:00:00.000Z'),
  updatedAt: new Date('2026-01-12T09:30:00.000Z'),
};

function collectModuleControllers(
  rootModule: Type<unknown>,
  visited = new Set<unknown>(),
  found = new Set<Type<unknown>>(),
): Set<Type<unknown>> {
  if (visited.has(rootModule)) {
    return found;
  }
  visited.add(rootModule);

  const controllers =
    (Reflect.getMetadata('controllers', rootModule) as
      Type<unknown>[] | undefined) ?? [];
  for (const ctrl of controllers) {
    found.add(ctrl);
  }

  const imports =
    (Reflect.getMetadata('imports', rootModule) as unknown[] | undefined) ?? [];
  for (const imported of imports) {
    if (typeof imported === 'function') {
      collectModuleControllers(imported as Type<unknown>, visited, found);
    } else if (
      imported &&
      typeof imported === 'object' &&
      'module' in imported &&
      typeof imported.module === 'function'
    ) {
      collectModuleControllers(
        (imported as { module: Type<unknown> }).module,
        visited,
        found,
      );
    }
  }

  return found;
}

function collectExpressRoutes(nestApp: INestApplication): RegisteredRoute[] {
  const instance = nestApp.getHttpAdapter().getInstance() as {
    router?: { stack?: ExpressLayer[] };
    _router?: { stack?: ExpressLayer[] };
  };
  const stack = instance.router?.stack ?? instance._router?.stack ?? [];
  const routes: RegisteredRoute[] = [];

  const walk = (layers: ExpressLayer[]): void => {
    for (const layer of layers) {
      if (layer.route) {
        const routePath = layer.route.path;
        for (const [method, enabled] of Object.entries(layer.route.methods)) {
          const upper = method.toUpperCase();
          if (enabled && HTTP_METHODS.has(upper)) {
            routes.push({ method: upper, path: routePath });
          }
        }
      } else if (layer.handle?.stack) {
        walk(layer.handle.stack);
      }
    }
  };

  walk(stack);
  return routes;
}

function routeTemplateToRegex(templatePath: string): RegExp {
  const escaped = templatePath
    .split('/')
    .map((segment) =>
      segment.startsWith(':')
        ? '[^/]+'
        : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('/');
  return new RegExp(`^${escaped}$`);
}

function matchInteractionToRoute(
  interaction: PactInteraction,
  routes: RegisteredRoute[],
): RegisteredRoute | undefined {
  const { method, path: concretePath } = interaction.request;
  const candidates = routes.filter((r) => r.method === method);

  const exactMatch = candidates.find((r) => r.path === concretePath);
  if (exactMatch) {
    return exactMatch;
  }

  return candidates.find((r) =>
    routeTemplateToRegex(r.path).test(concretePath),
  );
}

function projectFields(
  record: Record<string, unknown>,
  select?: Record<string, unknown>,
): Record<string, unknown> {
  if (!select) {
    return { ...record };
  }
  const projected: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled && key in record) {
      projected[key] = record[key];
    }
  }
  return projected;
}

function assertContractSubset(
  actual: unknown,
  expected: unknown,
  location = 'response.body',
): void {
  if (
    expected !== null &&
    typeof expected === 'object' &&
    !Array.isArray(expected)
  ) {
    expect(actual).not.toBeNull();
    expect(typeof actual).toBe('object');
    expect(Array.isArray(actual)).toBe(false);
    const actualObj = actual as Record<string, unknown>;
    for (const [key, expectedValue] of Object.entries(
      expected as Record<string, unknown>,
    )) {
      expect(actualObj).toHaveProperty(key);
      assertContractSubset(actualObj[key], expectedValue, `${location}.${key}`);
    }
    return;
  }

  if (Array.isArray(expected)) {
    expect(Array.isArray(actual)).toBe(true);
    const actualArr = actual as unknown[];
    expect(actualArr.length).toBe(expected.length);
    expected.forEach((item, index) => {
      assertContractSubset(actualArr[index], item, `${location}[${index}]`);
    });
    return;
  }

  expect(actual).toEqual(expected);
}

class MockAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      user?: { id: string; email: string; roles: string[]; role: string };
    }>();
    req.user = {
      id: USER_ID,
      email: 'candidate@afaq.edu',
      roles: ['user', 'admin', 'system_admin'],
      role: 'user',
    };
    return true;
  }
}

class MockOAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<
      Request & {
        user?: {
          profile: {
            id: string;
            email: string;
            firstName: string;
            lastName: string;
            provider: string;
          };
          accessToken: string;
          refreshToken: string | null;
        };
      }
    >();
    const res = context.switchToHttp().getResponse<Response>();

    if (req.path.endsWith('/callback')) {
      req.user = {
        profile: {
          id: 'google-oauth-123',
          email: 'candidate@afaq.edu',
          firstName: 'Amina',
          lastName: 'Hassan',
          provider: 'google',
        },
        accessToken: 'provider-access-token',
        refreshToken: 'provider-refresh-token',
      };
      return true;
    }

    res.redirect(302, 'https://accounts.google.com/o/oauth2/v2/auth');
    return true;
  }
}

describe('Afaq-Back-End Pact API Contract Baseline', () => {
  let app: INestApplication;
  let contract: PactDocument;

  beforeAll(async () => {
    contract = JSON.parse(fs.readFileSync(PACT_FILE, 'utf-8')) as PactDocument;

    const mockAuthGuard = new MockAuthGuard();
    const mockOAuthGuard = new MockOAuthGuard();
    const allowGuard: CanActivate = { canActivate: () => true };

    const { encrypted, iv } = encryptFile(
      Buffer.from('%PDF-1.4\n%pact-test'),
      TEST_ENCRYPTION_KEY,
    );
    const encryptedStorageBuffer = Buffer.concat([
      Buffer.from(iv, 'hex'),
      encrypted,
    ]);

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: ALL_CONTROLLERS,
      providers: [
        OpportunitiesService,
        RecommendationsService,
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn().mockResolvedValue(undefined),
            set: jest.fn().mockResolvedValue(undefined),
            del: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest
              .fn()
              .mockImplementation((key: string, fallback?: unknown) => {
                if (key === 'storage.encryption.key') {
                  return TEST_ENCRYPTION_KEY;
                }
                return fallback;
              }),
          },
        },
        {
          provide: HealthCheckService,
          useValue: {
            check: jest.fn().mockResolvedValue({
              status: 'ok',
              info: {
                database: { status: 'up' },
                redis: { status: 'up' },
              },
              error: {},
              details: {
                database: { status: 'up' },
                redis: { status: 'up' },
              },
            }),
          },
        },
        {
          provide: PrismaHealthIndicator,
          useValue: {
            isHealthy: jest.fn().mockResolvedValue({
              database: { status: 'up' },
            }),
          },
        },
        {
          provide: RedisHealthIndicator,
          useValue: {
            isHealthy: jest.fn().mockResolvedValue({
              redis: { status: 'up' },
            }),
          },
        },
        {
          provide: AuthService,
          useValue: {
            register: jest.fn().mockResolvedValue({
              message:
                'Registration successful. Please check your email to verify your account.',
              data: null,
            }),
            verifyEmail: jest.fn().mockResolvedValue(undefined),
            resendVerificationEmail: jest.fn().mockResolvedValue(undefined),
            forgotPassword: jest.fn().mockResolvedValue(undefined),
            resetPassword: jest.fn().mockResolvedValue(undefined),
            changePassword: jest.fn().mockResolvedValue(undefined),
            login: jest.fn().mockResolvedValue({
              accessToken: 'pact-access-token',
              refreshToken: 'pact-refresh-token',
            }),
            refreshToken: jest.fn().mockResolvedValue({
              accessToken: 'pact-refreshed-access-token',
              refreshToken: 'pact-refreshed-refresh-token',
            }),
            logout: jest.fn().mockResolvedValue(undefined),
            getMe: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'candidate@afaq.edu',
              firstName: 'Amina',
              lastName: 'Hassan',
              isActive: true,
              isEmailVerified: true,
              roles: ['user'],
            }),
          },
        },
        {
          provide: InvitationsService,
          useValue: {
            issueInvitation: jest.fn().mockResolvedValue({
              email: 'invited@afaq.edu',
              inviteToken: 'invite-token-pact-001',
              expiresAt: '2026-12-23T00:00:00.000Z',
            }),
            validateToken: jest.fn().mockResolvedValue({
              valid: true,
              email: 'invited@afaq.edu',
              expiresAt: '2026-12-23T00:00:00.000Z',
            }),
            registerWithInvite: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'invited@afaq.edu',
              firstName: 'Fatima',
              lastName: 'Al-Mansoor',
            }),
          },
        },
        {
          provide: OAuthProcessorService,
          useValue: {
            processOAuthLogin: jest.fn().mockResolvedValue({
              accessToken: 'pact-oauth-access-token',
              refreshToken: 'pact-oauth-refresh-token',
            }),
          },
        },
        {
          provide: JwtService,
          useValue: {
            decode: jest.fn().mockReturnValue({ sub: USER_ID }),
          },
        },
        {
          provide: UsersService,
          useValue: {
            getUserWithProfile: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'candidate@afaq.edu',
              firstName: 'Amina',
              lastName: 'Hassan',
              isActive: true,
              isEmailVerified: true,
              userRoles: [{ role: { name: 'user' } }],
            }),
            create: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'created.user@afaq.edu',
              firstName: 'Tariq',
              lastName: 'Khalil',
              isActive: true,
            }),
            findAll: jest.fn().mockResolvedValue({
              data: [
                {
                  id: USER_ID,
                  email: 'candidate@afaq.edu',
                  firstName: 'Amina',
                  lastName: 'Hassan',
                  isActive: true,
                },
              ],
              meta: {
                pagination: {
                  total: 1,
                  page: 1,
                  limit: 10,
                  totalPages: 1,
                  hasNext: false,
                  hasPrev: false,
                },
              },
            }),
            findOne: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'candidate@afaq.edu',
              firstName: 'Amina',
              lastName: 'Hassan',
              isActive: true,
            }),
            update: jest.fn().mockResolvedValue({
              id: USER_ID,
              email: 'candidate@afaq.edu',
              firstName: 'Amina',
              lastName: 'Updated',
              isActive: true,
            }),
            remove: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ProfileService,
          useValue: {
            getProfile: jest.fn().mockResolvedValue({
              id: PROFILE_ID,
              userId: USER_ID,
              firstName: 'Amina',
              lastName: 'Hassan',
              completionPct: 80,
              isMatchable: true,
              matchingVersion: 3,
              specialStatuses: [],
              targetDegrees: [],
              targetMajors: [],
              targetInstitutions: [],
              educations: [],
              languages: [],
              testResults: [],
              documents: [],
            }),
            updateProfile: jest.fn().mockResolvedValue({
              id: PROFILE_ID,
              userId: USER_ID,
              firstName: 'Amina',
              lastName: 'Hassan',
              bio: 'Graduate computer science researcher',
            }),
          },
        },
        {
          provide: DocumentsService,
          useValue: {
            upload: jest.fn().mockResolvedValue({
              id: DOCUMENT_ID,
              documentTypeId: DOCUMENT_TYPE_ID,
              fileName: 'transcript.pdf',
              mimeType: 'application/pdf',
            }),
            findAll: jest.fn().mockResolvedValue({
              data: [
                {
                  id: DOCUMENT_ID,
                  documentTypeId: DOCUMENT_TYPE_ID,
                  fileName: 'transcript.pdf',
                },
              ],
              meta: {
                pagination: {
                  total: 1,
                  page: 1,
                  limit: 10,
                  totalPages: 1,
                  hasNext: false,
                  hasPrev: false,
                },
              },
            }),
            getDownloadUrl: jest.fn().mockResolvedValue({
              url: `http://localhost:3000/api/v1/local-storage/${LOCAL_STORAGE_KEY}`,
              expiresIn: 900,
            }),
            delete: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: EducationsService,
          useValue: {
            create: jest.fn().mockResolvedValue({
              id: EDUCATION_ID,
              educationLevelId: EDUCATION_LEVEL_ID,
              institutionId: INSTITUTION_ID,
              majorId: MAJOR_ID,
            }),
            findAll: jest.fn().mockResolvedValue({
              data: [
                {
                  id: EDUCATION_ID,
                  educationLevelId: EDUCATION_LEVEL_ID,
                  institutionId: INSTITUTION_ID,
                  majorId: MAJOR_ID,
                },
              ],
              meta: {
                pagination: {
                  total: 1,
                  page: 1,
                  limit: 10,
                  totalPages: 1,
                  hasNext: false,
                  hasPrev: false,
                },
              },
            }),
            findOne: jest.fn().mockResolvedValue({
              id: EDUCATION_ID,
              educationLevelId: EDUCATION_LEVEL_ID,
              institutionId: INSTITUTION_ID,
              majorId: MAJOR_ID,
            }),
            update: jest.fn().mockResolvedValue({
              id: EDUCATION_ID,
              educationLevelId: EDUCATION_LEVEL_ID,
              institutionId: INSTITUTION_ID,
              majorId: MAJOR_ID,
            }),
            remove: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: LanguagesService,
          useValue: {
            create: jest.fn().mockResolvedValue({
              languageId: LANGUAGE_ID,
              proficiencyLevelId: PROFICIENCY_LEVEL_ID,
              isNative: false,
            }),
            findAll: jest.fn().mockResolvedValue([
              {
                languageId: LANGUAGE_ID,
                proficiencyLevelId: PROFICIENCY_LEVEL_ID,
                isNative: false,
              },
            ]),
            findOne: jest.fn().mockResolvedValue({
              languageId: LANGUAGE_ID,
              proficiencyLevelId: PROFICIENCY_LEVEL_ID,
              isNative: false,
            }),
            update: jest.fn().mockResolvedValue({
              languageId: LANGUAGE_ID,
              proficiencyLevelId: PROFICIENCY_LEVEL_ID,
              isNative: true,
            }),
            delete: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: LocalStorageService,
          useValue: {
            download: jest.fn().mockResolvedValue(encryptedStorageBuffer),
          },
        },
        {
          provide: PreferencesService,
          useValue: {
            getAll: jest.fn().mockResolvedValue({
              degrees: [{ id: EDUCATION_LEVEL_ID, nameEn: 'Masters' }],
              majors: [{ id: MAJOR_ID, nameEn: 'Computer Science' }],
              institutions: [{ id: INSTITUTION_ID, nameEn: 'TU Munich' }],
            }),
            addDegree: jest.fn().mockResolvedValue(undefined),
            removeDegree: jest.fn().mockResolvedValue(undefined),
            addMajor: jest.fn().mockResolvedValue(undefined),
            removeMajor: jest.fn().mockResolvedValue(undefined),
            addInstitution: jest.fn().mockResolvedValue(undefined),
            removeInstitution: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: ReferenceService,
          useValue: {
            getLanguages: jest
              .fn()
              .mockResolvedValue([
                { id: LANGUAGE_ID, code: 'en', nameEn: 'English' },
              ]),
            getProficiencyLevels: jest
              .fn()
              .mockResolvedValue([
                { id: PROFICIENCY_LEVEL_ID, code: 'C1', nameEn: 'Advanced' },
              ]),
            getCountries: jest
              .fn()
              .mockResolvedValue([
                { id: COUNTRY_ID, isoCode: 'DE', nameEn: 'Germany' },
              ]),
            getCities: jest
              .fn()
              .mockResolvedValue([
                { id: CITY_ID, countryId: COUNTRY_ID, nameEn: 'Berlin' },
              ]),
            getMaritalStatuses: jest
              .fn()
              .mockResolvedValue([
                { id: MARITAL_STATUS_ID, code: 'SINGLE', nameEn: 'Single' },
              ]),
            getEducationLevels: jest
              .fn()
              .mockResolvedValue([
                { id: EDUCATION_LEVEL_ID, code: 'MASTERS', nameEn: 'Masters' },
              ]),
            getAppLanguages: jest.fn().mockReturnValue([
              { code: 'en', name: 'English', nativeName: 'English' },
              { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
            ]),
            getMajorCategories: jest
              .fn()
              .mockResolvedValue([
                { id: MAJOR_CATEGORY_ID, nameEn: 'Engineering & Technology' },
              ]),
            getMajors: jest
              .fn()
              .mockResolvedValue([
                { id: MAJOR_ID, nameEn: 'Computer Science' },
              ]),
            getInstitutions: jest
              .fn()
              .mockResolvedValue([{ id: INSTITUTION_ID, nameEn: 'TU Munich' }]),
            getStandardizedTests: jest.fn().mockResolvedValue([
              {
                id: STANDARDIZED_TEST_ID,
                code: 'IELTS',
                nameEn: 'IELTS Academic',
              },
            ]),
            getSpecialStatuses: jest.fn().mockResolvedValue([
              {
                id: SPECIAL_STATUS_ID,
                code: 'FIRST_GEN',
                nameEn: 'First-Generation Student',
              },
            ]),
            getDocumentTypes: jest.fn().mockResolvedValue([
              {
                id: DOCUMENT_TYPE_ID,
                code: 'TRANSCRIPT',
                nameEn: 'Academic Transcript',
              },
            ]),
          },
        },
        {
          provide: SpecialStatusesService,
          useValue: {
            add: jest.fn().mockResolvedValue({
              specialStatusId: SPECIAL_STATUS_ID,
              code: 'FIRST_GEN',
            }),
            findAll: jest.fn().mockResolvedValue([
              {
                specialStatusId: SPECIAL_STATUS_ID,
                code: 'FIRST_GEN',
              },
            ]),
            remove: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: TestResultsService,
          useValue: {
            create: jest.fn().mockResolvedValue({
              id: TEST_RESULT_ID,
              testId: STANDARDIZED_TEST_ID,
              score: 7.5,
            }),
            findAll: jest.fn().mockResolvedValue({
              data: [
                {
                  id: TEST_RESULT_ID,
                  testId: STANDARDIZED_TEST_ID,
                  score: 7.5,
                },
              ],
              meta: {
                pagination: {
                  total: 1,
                  page: 1,
                  limit: 10,
                  totalPages: 1,
                  hasNext: false,
                  hasPrev: false,
                },
              },
            }),
            findOne: jest.fn().mockResolvedValue({
              id: TEST_RESULT_ID,
              testId: STANDARDIZED_TEST_ID,
              score: 7.5,
            }),
            update: jest.fn().mockResolvedValue({
              id: TEST_RESULT_ID,
              testId: STANDARDIZED_TEST_ID,
              score: 8.0,
            }),
            remove: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OpportunitiesRepository,
          useValue: {
            findMany: jest
              .fn()
              .mockImplementation(
                ({ select }: { select?: Record<string, unknown> }) =>
                  Promise.resolve({
                    total: 1,
                    data: [projectFields(FULL_OPPORTUNITY, select)],
                  }),
              ),
            findManyDataOnly: jest
              .fn()
              .mockImplementation(
                ({ select }: { select?: Record<string, unknown> }) =>
                  Promise.resolve([projectFields(FULL_OPPORTUNITY, select)]),
              ),
            findById: jest
              .fn()
              .mockImplementation(
                ({ select }: { select?: Record<string, unknown> }) =>
                  Promise.resolve(projectFields(FULL_OPPORTUNITY, select)),
              ),
          },
        },
        {
          provide: RecommendationsRepository,
          useValue: {
            findMatches: jest.fn().mockResolvedValue({
              total: 1,
              data: [
                {
                  opportunityId: OPPORTUNITY_ID,
                  scorePct: 88,
                  scoreBreakdown: { academic: 90, language: 85 },
                  calculationVersion: 1,
                  calculatedAt: new Date('2026-01-15T10:00:00.000Z'),
                },
              ],
            }),
            findMatchesWithOpportunity: jest.fn().mockResolvedValue({
              total: 1,
              data: [
                {
                  opportunityId: OPPORTUNITY_ID,
                  scorePct: 88,
                  scoreBreakdown: { academic: 90, language: 85 },
                  calculationVersion: 1,
                  calculatedAt: new Date('2026-01-15T10:00:00.000Z'),
                  opportunity: {
                    id: FULL_OPPORTUNITY.id,
                    title: FULL_OPPORTUNITY.title,
                    providerInstitution: FULL_OPPORTUNITY.providerInstitution,
                    deadline: FULL_OPPORTUNITY.deadline,
                    countries: FULL_OPPORTUNITY.countries,
                    opportunityType: FULL_OPPORTUNITY.opportunityType,
                    isRemote: FULL_OPPORTUNITY.isRemote,
                  },
                },
              ],
            }),
          },
        },
        {
          provide: NotificationsService,
          useValue: {
            findAll: jest.fn().mockResolvedValue({
              data: [
                {
                  id: NOTIFICATION_ID,
                  userId: USER_ID,
                  readAt: null,
                  payload: { opportunityId: OPPORTUNITY_ID },
                  notificationType: {
                    code: 'NEW_MATCH',
                    nameEn: 'New Match',
                  },
                },
              ],
              meta: {
                pagination: {
                  page: 1,
                  limit: 10,
                  total: 1,
                  totalPages: 1,
                  hasNext: false,
                  hasPrev: false,
                },
              },
            }),
            getUnreadCount: jest.fn().mockResolvedValue({ unreadCount: 2 }),
            markAsRead: jest.fn().mockResolvedValue({
              id: NOTIFICATION_ID,
              userId: USER_ID,
              readAt: '2026-01-16T10:00:00.000Z',
            }),
            markAllAsRead: jest.fn().mockResolvedValue({ count: 2 }),
          },
        },
        {
          provide: DraftSpacesService,
          useValue: {
            findAll: jest.fn().mockResolvedValue([
              {
                id: SPACE_ID,
                ownerId: USER_ID,
                slug: 'scholarship-essays',
                name: 'Scholarship Essays',
                description: 'Personal statement and SOP drafts',
                icon: 'book',
                _count: { pages: 3 },
              },
            ]),
            create: jest.fn().mockResolvedValue({
              id: SPACE_ID,
              ownerId: USER_ID,
              slug: 'scholarship-essays',
              name: 'Scholarship Essays',
            }),
            findBySlug: jest.fn().mockResolvedValue({
              id: SPACE_ID,
              slug: 'scholarship-essays',
              name: 'Scholarship Essays',
              pages: [],
            }),
            update: jest.fn().mockResolvedValue({
              id: SPACE_ID,
              slug: 'scholarship-essays',
              name: 'Scholarship Essays 2026',
            }),
            delete: jest.fn().mockResolvedValue({ deleted: true }),
          },
        },
        {
          provide: DraftPagesService,
          useValue: {
            create: jest.fn().mockResolvedValue({
              id: PAGE_ID,
              spaceId: SPACE_ID,
              title: 'Statement of Purpose',
              status: 'IN_PROGRESS',
            }),
            findBySpaceAndId: jest.fn().mockResolvedValue({
              id: PAGE_ID,
              spaceId: SPACE_ID,
              title: 'Statement of Purpose',
              status: 'IN_PROGRESS',
              contentJson: { type: 'doc', content: [] },
            }),
            update: jest.fn().mockResolvedValue({
              id: PAGE_ID,
              title: 'Statement of Purpose v2',
              status: 'IN_PROGRESS',
            }),
            softDelete: jest.fn().mockResolvedValue({ deleted: true }),
          },
        },
        {
          provide: DraftAttachmentsService,
          useValue: {
            upload: jest.fn().mockResolvedValue({
              id: ATTACHMENT_ID,
              pageId: PAGE_ID,
              filename: 'notes.txt',
              mimeType: 'text/plain',
            }),
            getDownloadUrl: jest.fn().mockResolvedValue({
              downloadUrl: 'https://storage.afaq.edu/signed/notes.txt',
              filename: 'notes.txt',
            }),
            delete: jest.fn().mockResolvedValue({ deleted: true }),
          },
        },
        {
          provide: DraftTagsService,
          useValue: {
            listTags: jest
              .fn()
              .mockResolvedValue([
                { id: TAG_ID, name: 'Urgent', color: '#EF4444' },
              ]),
            createTag: jest.fn().mockResolvedValue({
              id: TAG_ID,
              name: 'Urgent',
              color: '#EF4444',
            }),
            deleteTag: jest.fn().mockResolvedValue({ deleted: true }),
            assignTagToPage: jest
              .fn()
              .mockResolvedValue({ tagId: TAG_ID, pageId: PAGE_ID }),
            removeTagFromPage: jest.fn().mockResolvedValue({ removed: true }),
          },
        },
        {
          provide: DraftTemplatesService,
          useValue: {
            findAll: jest.fn().mockResolvedValue([
              {
                id: TEMPLATE_ID,
                title: 'Chevening Leadership Essay Template',
                category: 'General',
              },
            ]),
            findById: jest.fn().mockResolvedValue({
              id: TEMPLATE_ID,
              title: 'Chevening Leadership Essay Template',
              category: 'General',
              contentJson: { type: 'doc', content: [] },
            }),
            create: jest.fn().mockResolvedValue({
              id: TEMPLATE_ID,
              title: 'Chevening Leadership Essay Template',
              category: 'General',
            }),
            delete: jest.fn().mockResolvedValue({ deleted: true }),
          },
        },
        {
          provide: DraftVersionsService,
          useValue: {
            listVersions: jest.fn().mockResolvedValue([
              {
                id: VERSION_ID,
                pageId: PAGE_ID,
                versionNumber: 1,
                createdAt: '2026-01-14T12:00:00.000Z',
              },
            ]),
            revertToVersion: jest.fn().mockResolvedValue({
              id: PAGE_ID,
              revertedToVersionId: VERSION_ID,
              status: 'IN_PROGRESS',
            }),
          },
        },
        {
          provide: DraftExportService,
          useValue: {
            finalize: jest.fn().mockResolvedValue({
              pageId: PAGE_ID,
              documentId: DOCUMENT_ID,
              status: 'FINALIZED',
            }),
            unlock: jest.fn().mockResolvedValue({
              id: PAGE_ID,
              status: 'IN_PROGRESS',
            }),
          },
        },
        {
          provide: AiAssistantService,
          useValue: {
            chat: jest.fn().mockResolvedValue({
              conversationId: CONVERSATION_ID,
              reply:
                'Tie your past lab projects directly to the target German research group.',
            }),
            listConversations: jest.fn().mockResolvedValue({
              items: [
                {
                  id: CONVERSATION_ID,
                  title: 'DAAD Statement Review',
                  messageCount: 4,
                  lastMessagePreview:
                    'Strengthen your research motivation section.',
                  createdAt: new Date('2026-01-14T12:00:00.000Z'),
                  updatedAt: new Date('2026-01-14T12:15:00.000Z'),
                },
              ],
              meta: {
                total: 1,
                page: 1,
                limit: 10,
                totalPages: 1,
              },
            }),
            getConversationMessages: jest.fn().mockResolvedValue({
              conversationId: CONVERSATION_ID,
              title: 'DAAD Statement Review',
              messages: [
                {
                  id: '55555555-5555-4555-8555-555555555501',
                  role: 'assistant',
                  content: 'Strengthen your research motivation section.',
                  createdAt: new Date('2026-01-14T12:15:00.000Z'),
                },
              ],
              meta: {
                total: 1,
                page: 1,
                limit: 20,
                totalPages: 1,
              },
            }),
            transformText: jest.fn().mockResolvedValue({
              transformedText:
                'I aim to pursue graduate research in artificial intelligence in Germany.',
              mode: 'academic_tone',
            }),
            generateContent: jest.fn().mockResolvedValue({
              generatedText:
                'My commitment to applied machine learning began during my undergraduate capstone project.',
            }),
          },
        },
        {
          provide: AiProposalsService,
          useValue: {
            getProposalsForPage: jest.fn().mockResolvedValue([
              {
                id: PROPOSAL_ID,
                pageId: PAGE_ID,
                status: 'PENDING',
              },
            ]),
            acceptProposal: jest.fn().mockResolvedValue({
              proposalId: PROPOSAL_ID,
              status: 'ACCEPTED',
            }),
            rejectProposal: jest.fn().mockResolvedValue({
              proposalId: PROPOSAL_ID,
              status: 'REJECTED',
            }),
          },
        },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue(mockAuthGuard)
      .overrideGuard(OAuthGuard)
      .useValue(mockOAuthGuard)
      .overrideGuard(CsrfOriginGuard)
      .useValue(allowGuard)
      .overrideGuard(EmailRateLimitGuard)
      .useValue(allowGuard)
      .overrideGuard(DocumentOwnershipGuard)
      .useValue(allowGuard)
      .overrideGuard(EducationOwnershipGuard)
      .useValue(allowGuard)
      .overrideGuard(LanguageOwnershipGuard)
      .useValue(allowGuard)
      .overrideGuard(PreferenceOwnershipGuard)
      .useValue(allowGuard)
      .overrideGuard(SpecialStatusOwnershipGuard)
      .useValue(allowGuard)
      .overrideGuard(TestResultOwnershipGuard)
      .useValue(allowGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

    const reflector = app.get(Reflector);
    app.useGlobalGuards(mockAuthGuard);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new TransformInterceptor(reflector));

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('has valid Pact 2.0.0 metadata and mounts 100% of AppModule controllers', () => {
    expect(contract.consumer.name).toBe('afaq-backend-contract-guard');
    expect(contract.provider.name).toBe('afaq-backend');
    expect(contract.metadata?.pactSpecification?.version).toBe('2.0.0');

    const appControllers = [...collectModuleControllers(AppModule)]
      .map((ctrl) => ctrl.name)
      .sort();
    const mountedControllers = ALL_CONTROLLERS.map((ctrl) => ctrl.name).sort();

    expect(mountedControllers).toEqual(appControllers);
  });

  it('covers 100% of registered NestJS HTTP routes 1:1 with zero uncovered or stale interactions', () => {
    const registeredRoutes = collectExpressRoutes(app);
    const registeredKeys = new Set(
      registeredRoutes.map((route) => `${route.method} ${route.path}`),
    );
    const matchedKeys = new Set<string>();
    const staleInteractions: string[] = [];
    const duplicateRouteMatches: string[] = [];

    for (const interaction of contract.interactions) {
      const matched = matchInteractionToRoute(interaction, registeredRoutes);
      if (!matched) {
        staleInteractions.push(
          `${interaction.request.method} ${interaction.request.path}`,
        );
        continue;
      }

      const routeKey = `${matched.method} ${matched.path}`;
      if (matchedKeys.has(routeKey)) {
        duplicateRouteMatches.push(routeKey);
      }
      matchedKeys.add(routeKey);
    }

    const uncoveredRoutes = [...registeredKeys]
      .filter((key) => !matchedKeys.has(key))
      .sort();

    expect({
      uncoveredRoutes,
      staleInteractions,
      duplicateRouteMatches,
      registeredRouteCount: registeredKeys.size,
      pactInteractionCount: contract.interactions.length,
    }).toEqual({
      uncoveredRoutes: [],
      staleInteractions: [],
      duplicateRouteMatches: [],
      registeredRouteCount: registeredKeys.size,
      pactInteractionCount: registeredKeys.size,
    });
  });

  it('verifies every interaction in the Pact baseline against real NestJS controllers', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    for (const interaction of contract.interactions) {
      const {
        method,
        path: reqPath,
        headers,
        query,
        body,
      } = interaction.request;
      const expected = interaction.response;

      const methodName = method.toLowerCase() as
        'get' | 'post' | 'put' | 'patch' | 'delete';
      let req = request(httpServer)[methodName](reqPath);

      if (query) {
        req = req.query(query);
      }
      if (headers) {
        for (const [headerName, headerValue] of Object.entries(headers)) {
          req = req.set(headerName, headerValue);
        }
      }
      if (body !== undefined) {
        req = req.send(body as string | Record<string, unknown>);
      }

      const res = await req;

      expect({
        interaction: interaction.description,
        status: res.status,
      }).toEqual({
        interaction: interaction.description,
        status: expected.status,
      });

      if (expected.headers) {
        for (const [headerName, expectedValue] of Object.entries(
          expected.headers,
        )) {
          expect(res.headers[headerName.toLowerCase()]).toContain(
            expectedValue.split(';')[0],
          );
        }
      }

      if (expected.body !== undefined) {
        assertContractSubset(
          res.body,
          expected.body,
          `${interaction.description} -> response.body`,
        );
      }
    }
  });
});
