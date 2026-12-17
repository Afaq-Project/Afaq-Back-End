import {
  BRIEF_OPPORTUNITY_SELECT,
  buildOpportunitySelect,
  mapOpportunityFields,
} from './opportunity-brief.mapper';

describe('opportunity-brief.mapper', () => {
  describe('deterministic relation ordering', () => {
    it('BRIEF_OPPORTUNITY_SELECT orders countries deterministically by nameEn asc', () => {
      expect(BRIEF_OPPORTUNITY_SELECT.countries).toEqual({
        select: { country: { select: { nameEn: true } } },
        orderBy: { country: { nameEn: 'asc' } },
        take: 1,
      });
    });

    it('buildOpportunitySelect orders cities and countries deterministically and includes city.country', () => {
      const select = buildOpportunitySelect(['country', 'location']);

      expect(select.countries).toEqual({
        select: { country: { select: { nameEn: true } } },
        orderBy: { country: { nameEn: 'asc' } },
        take: 1,
      });
      expect(select.cities).toEqual({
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
      });
    });
  });

  describe('mapOpportunityFields location coherence', () => {
    it('pairs displayed city with its own country rather than an unrelated countries[0]', () => {
      const mapped = mapOpportunityFields(
        {
          cities: [
            {
              city: {
                nameEn: 'Berlin',
                country: { nameEn: 'Germany' },
              },
            },
          ],
          countries: [{ country: { nameEn: 'France' } }],
        },
        ['location'],
      );

      expect(mapped.location).toBe('Berlin, Germany');
    });

    it('falls back to countries[0] when no city is present', () => {
      const mapped = mapOpportunityFields(
        {
          cities: [],
          countries: [{ country: { nameEn: 'France' } }],
        },
        ['location'],
      );

      expect(mapped.location).toBe('France');
    });

    it('returns null when neither city nor country is present', () => {
      const mapped = mapOpportunityFields(
        {
          cities: [],
          countries: [],
        },
        ['location'],
      );

      expect(mapped.location).toBeNull();
    });
  });
});
