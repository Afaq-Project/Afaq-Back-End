import { buildOpportunityWhere } from './opportunity-filter.builder';

describe('buildOpportunityWhere', () => {
  it('normalizes canonical funding_type values to case-insensitive contains', () => {
    expect(
      buildOpportunityWhere({ funding_type: 'fully_funded' })
        .fundingDescription,
    ).toEqual({
      contains: 'full',
      mode: 'insensitive',
    });

    expect(
      buildOpportunityWhere({ funding_type: 'Partial' }).fundingDescription,
    ).toEqual({
      contains: 'partial',
      mode: 'insensitive',
    });

    expect(
      buildOpportunityWhere({ funding_type: 'self_funded' }).fundingDescription,
    ).toEqual({
      contains: 'self',
      mode: 'insensitive',
    });
  });

  it('uses case-insensitive contains for custom free-text funding_type values', () => {
    expect(
      buildOpportunityWhere({ funding_type: '  tuition waiver  ' })
        .fundingDescription,
    ).toEqual({
      contains: 'tuition waiver',
      mode: 'insensitive',
    });
  });
});
