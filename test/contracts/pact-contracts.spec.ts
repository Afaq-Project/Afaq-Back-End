import * as fs from 'fs';
import * as path from 'path';
import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { HealthCheckService } from '@nestjs/terminus';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AllExceptionsFilter } from '@common/filters';
import { AuthGuard } from '@common/guards';
import { TransformInterceptor } from '@common/interceptors';
import { HealthController } from '@modules/health/health.controller';
import { PrismaHealthIndicator } from '@modules/health/prisma-health.indicator';
import { RedisHealthIndicator } from '@modules/health/redis-health.indicator';
import { AuthController } from '@modules/auth/auth.controller';
import { AuthService } from '@modules/auth/auth.service';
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
import { AiConversationsController } from '@modules/ai-assistant/ai-conversations/ai-conversations.controller';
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

const PACT_FILE = path.resolve(
  __dirname,
  '../../pacts/afaq-backend-contract-guard-afaq-backend.json',
);

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROFILE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OPPORTUNITY_ID = '11111111-1111-4111-8111-111111111111';
const SOURCE_ID = '22222222-2222-4222-8222-222222222222';
const NOTIFICATION_ID = '33333333-3333-4333-8333-333333333333';
const SPACE_ID = '44444444-4444-4444-8444-444444444444';
const CONVERSATION_ID = '55555555-5555-4555-8555-555555555555';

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
      user?: { id: string; email: string; roles: string[] };
    }>();
    req.user = {
      id: USER_ID,
      email: 'candidate@afaq.edu',
      roles: ['user'],
    };
    return true;
  }
}

describe('Afaq-Back-End Pact API Contract Baseline', () => {
  let app: INestApplication;
  let contract: PactDocument;

  beforeAll(async () => {
    contract = JSON.parse(fs.readFileSync(PACT_FILE, 'utf-8')) as PactDocument;

    const mockAuthGuard = new MockAuthGuard();
    const allowGuard: CanActivate = { canActivate: () => true };

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [
        HealthController,
        AuthController,
        UsersController,
        ProfileController,
        OpportunitiesController,
        RecommendationsController,
        NotificationsController,
        DraftSpacesController,
        AiConversationsController,
      ],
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
            get: jest.fn().mockReturnValue(undefined),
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
          provide: OAuthProcessorService,
          useValue: { processOAuthLogin: jest.fn() },
        },
        {
          provide: JwtService,
          useValue: { decode: jest.fn() },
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
          },
        },
        {
          provide: AiAssistantService,
          useValue: {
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
          },
        },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue(mockAuthGuard)
      .overrideGuard(OAuthGuard)
      .useValue(allowGuard)
      .overrideGuard(CsrfOriginGuard)
      .useValue(allowGuard)
      .overrideGuard(EmailRateLimitGuard)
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

  it('has valid Pact 2.0.0 metadata and non-empty interactions', () => {
    expect(contract.consumer.name).toBe('afaq-backend-contract-guard');
    expect(contract.provider.name).toBe('afaq-backend');
    expect(contract.metadata?.pactSpecification?.version).toBe('2.0.0');
    expect(contract.interactions.length).toBeGreaterThanOrEqual(10);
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
        req = req.send(body as Record<string, unknown>);
      }

      const res = await req;

      expect(res.status).toBe(expected.status);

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
        assertContractSubset(res.body, expected.body);
      }
    }
  });
});
