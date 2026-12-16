import { BadRequestException } from '@nestjs/common';
import {
  buildOpportunitySqlWhere,
  buildOpportunityWhere,
} from './opportunity-filter.builder';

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

  it.each(['constructor', 'toString', '__proto__'])(
    'does not resolve Object.prototype properties for funding_type=%s',
    (protoKey) => {
      const where = buildOpportunityWhere({ funding_type: protoKey });
      expect(where.fundingDescription).toEqual({
        contains: protoKey,
        mode: 'insensitive',
      });
      expect(
        typeof (where.fundingDescription as { contains: unknown }).contains,
      ).toBe('string');
    },
  );
});

describe('buildOpportunitySqlWhere', () => {
  it('always filters by PUBLISHED status with no extra parameters when dto is empty', () => {
    const sql = buildOpportunitySqlWhere({});
    expect(sql.strings.join('?')).toContain(
      "o.publication_status = 'PUBLISHED'::opportunity_publication_status",
    );
    expect(sql.values).toEqual([]);
  });

  it('builds parameterized SQL fragments for all ListOpportunitiesDto filter fields', () => {
    const sql = buildOpportunitySqlWhere({
      country: 'Germany',
      opportunity_type: 'scholarship',
      funding_type: 'fully_funded',
      is_remote: true,
      source_id: '11111111-1111-4111-8111-111111111111',
      deadline_from: '2026-01-01T00:00:00.000Z',
      deadline_to: '2026-12-31T23:59:59.000Z',
      study_levels: 'Master, PhD',
      fields_of_study: 'Computer Science, Math',
      q: '100% AI_grant',
    });

    const queryText = sql.strings.join('?');
    expect(queryText).toContain('opportunity_countries');
    expect(queryText).toContain('opportunity_types');
    expect(queryText).toContain('o.funding_description ILIKE ?');
    expect(queryText).toContain('o.is_remote = ?');
    expect(queryText).toContain('o.source_id = ?::uuid');
    expect(queryText).toContain('o.deadline >= ?');
    expect(queryText).toContain('o.deadline <= ?');
    expect(queryText).toContain('opportunity_education_levels');
    expect(queryText).toContain('opportunity_majors');
    expect(queryText).toContain('o.title ILIKE ?');
    expect(queryText).toContain('o.description ILIKE ?');

    expect(sql.values).toContain('Germany');
    expect(sql.values).toContain('scholarship');
    expect(sql.values).toContain('%full%');
    expect(sql.values).toContain(true);
    expect(sql.values).toContain('11111111-1111-4111-8111-111111111111');
    expect(sql.values).toContain('master');
    expect(sql.values).toContain('phd');
    expect(sql.values).toContain('computer science');
    expect(sql.values).toContain('math');
    expect(sql.values).toContain('%100\\% AI\\_grant%');
  });

  it('treats prototype keys as plain strings in SQL funding_type filter', () => {
    for (const protoKey of ['constructor', 'toString', '__proto__']) {
      const sql = buildOpportunitySqlWhere({ funding_type: protoKey });
      expect(sql.values).toEqual([`%${protoKey.replace(/_/g, '\\_')}%`]);
    }
  });

  it('throws BadRequestException when deadline_from is later than deadline_to', () => {
    expect(() =>
      buildOpportunitySqlWhere({
        deadline_from: '2027-01-01',
        deadline_to: '2026-01-01',
      }),
    ).toThrow(BadRequestException);
  });
});
