import { Prisma } from '@prisma/client';

/**
 * Canonical Opportunity record shape with optional nested relations
 * returned by Prisma queries against the unified `opportunities` table.
 */
export interface CanonicalOpportunityRecord {
  id?: string;
  title?: string | null;
  deadline?: Date | string | null;
  isRemote?: boolean | null;
  description?: string | null;
  eligibilityText?: string | null;
  fundingDescription?: string | null;
  applicationUrl?: string | null;
  sourceUrl?: string | null;
  sourceId?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  providerInstitution?: { nameEn: string } | null;
  opportunityType?: { code: string; nameEn: string } | null;
  countries?: Array<{ country?: { nameEn: string } | null }>;
  cities?: Array<{
    city?: {
      nameEn: string;
      country?: { nameEn: string } | null;
    } | null;
  }>;
  educationLevels?: Array<{
    educationLevel?: { code: string; nameEn: string } | null;
  }>;
  majors?: Array<{ major?: { nameEn: string } | null }>;
}

/**
 * Prisma select object for the 7 brief opportunity fields.
 */
export const BRIEF_OPPORTUNITY_SELECT = {
  id: true,
  title: true,
  deadline: true,
  isRemote: true,
  providerInstitution: {
    select: {
      nameEn: true,
    },
  },
  countries: {
    select: {
      country: {
        select: {
          nameEn: true,
        },
      },
    },
    orderBy: {
      country: {
        nameEn: 'asc',
      },
    },
    take: 1,
  },
  opportunityType: {
    select: {
      code: true,
      nameEn: true,
    },
  },
} satisfies Prisma.OpportunitySelect;

/**
 * Maps a canonical Opportunity (with brief relations) to the snake_case BriefOpportunityDto shape.
 */
export function toBriefOpportunity(opportunity: CanonicalOpportunityRecord) {
  return {
    id: opportunity.id,
    title: opportunity.title ?? null,
    organization: opportunity.providerInstitution?.nameEn ?? null,
    deadline: opportunity.deadline ?? null,
    country: opportunity.countries?.[0]?.country?.nameEn ?? null,
    opportunity_type:
      opportunity.opportunityType?.code ??
      opportunity.opportunityType?.nameEn ??
      null,
    is_remote: opportunity.isRemote ?? null,
  };
}

/**
 * Builds a Prisma.OpportunitySelect from a list of whitelisted API snake_case field names.
 */
export function buildOpportunitySelect(
  selectedFields: readonly string[],
): Prisma.OpportunitySelect {
  const select: Prisma.OpportunitySelect = {};

  for (const field of selectedFields) {
    switch (field) {
      case 'id':
        select.id = true;
        break;
      case 'title':
        select.title = true;
        break;
      case 'organization':
        select.providerInstitution = { select: { nameEn: true } };
        break;
      case 'country':
        select.countries = {
          select: { country: { select: { nameEn: true } } },
          orderBy: { country: { nameEn: 'asc' } },
          take: 1,
        };
        break;
      case 'deadline':
        select.deadline = true;
        break;
      case 'opportunity_type':
        select.opportunityType = { select: { code: true, nameEn: true } };
        break;
      case 'is_remote':
        select.isRemote = true;
        break;
      case 'description':
        select.description = true;
        break;
      case 'eligibility':
        select.eligibilityText = true;
        break;
      case 'location':
        select.cities = {
          select: {
            city: {
              select: {
                nameEn: true,
                country: { select: { nameEn: true } },
              },
            },
          },
          orderBy: { city: { nameEn: 'asc' } },
          take: 1,
        };
        select.countries = {
          select: { country: { select: { nameEn: true } } },
          orderBy: { country: { nameEn: 'asc' } },
          take: 1,
        };
        break;
      case 'funding_type':
        select.fundingDescription = true;
        break;
      case 'application_url':
        select.applicationUrl = true;
        break;
      case 'source_url':
        select.sourceUrl = true;
        break;
      case 'study_levels':
        select.educationLevels = {
          select: {
            educationLevel: { select: { code: true, nameEn: true } },
          },
        };
        break;
      case 'fields_of_study':
        select.majors = {
          select: { major: { select: { nameEn: true } } },
        };
        break;
      case 'source_id':
        select.sourceId = true;
        break;
      case 'created_at':
        select.createdAt = true;
        break;
      case 'updated_at':
        select.updatedAt = true;
        break;
      default:
        break;
    }
  }

  return select;
}

/**
 * Projects a canonical Opportunity record into the exact camelCase API shape
 * for only the requested whitelisted snake_case fields.
 */
export function mapOpportunityFields(
  opportunity: CanonicalOpportunityRecord,
  selectedFields: readonly string[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const field of selectedFields) {
    switch (field) {
      case 'id':
        result.id = opportunity.id;
        break;
      case 'title':
        result.title = opportunity.title ?? null;
        break;
      case 'organization':
        result.organization = opportunity.providerInstitution?.nameEn ?? null;
        break;
      case 'country':
        result.country = opportunity.countries?.[0]?.country?.nameEn ?? null;
        break;
      case 'deadline':
        result.deadline = opportunity.deadline ?? null;
        break;
      case 'opportunity_type':
        result.opportunityType =
          opportunity.opportunityType?.code ??
          opportunity.opportunityType?.nameEn ??
          null;
        break;
      case 'is_remote':
        result.isRemote = opportunity.isRemote ?? null;
        break;
      case 'description':
        result.description = opportunity.description ?? null;
        break;
      case 'eligibility':
        result.eligibility = opportunity.eligibilityText ?? null;
        break;
      case 'location': {
        const primaryCity = opportunity.cities?.[0]?.city;
        const city = primaryCity?.nameEn;
        const country = city
          ? (primaryCity?.country?.nameEn ??
            opportunity.countries?.[0]?.country?.nameEn)
          : opportunity.countries?.[0]?.country?.nameEn;
        const parts = [city, country].filter(Boolean);
        result.location = parts.length > 0 ? parts.join(', ') : null;
        break;
      }
      case 'funding_type':
        result.fundingType = opportunity.fundingDescription ?? null;
        break;
      case 'application_url':
        result.applicationUrl = opportunity.applicationUrl ?? null;
        break;
      case 'source_url':
        result.sourceUrl = opportunity.sourceUrl ?? null;
        break;
      case 'study_levels':
        result.studyLevels = (opportunity.educationLevels ?? [])
          .map(
            (el) => el.educationLevel?.code ?? el.educationLevel?.nameEn ?? '',
          )
          .filter(Boolean);
        break;
      case 'fields_of_study':
        result.fieldsOfStudy = (opportunity.majors ?? [])
          .map((m) => m.major?.nameEn ?? '')
          .filter(Boolean);
        break;
      case 'source_id':
        result.sourceId = opportunity.sourceId;
        break;
      case 'created_at':
        result.createdAt = opportunity.createdAt;
        break;
      case 'updated_at':
        result.updatedAt = opportunity.updatedAt;
        break;
      default:
        break;
    }
  }

  return result;
}
