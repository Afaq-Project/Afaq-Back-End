-- Idempotent index definitions for the external Python AI service database.
-- Do NOT manage via `prisma migrate` (owned by Python Core Service).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- cleaned_opportunities B-tree indexes
CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_status_created_at
  ON cleaned_opportunities (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_deadline
  ON cleaned_opportunities (deadline);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_country
  ON cleaned_opportunities (country);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_opportunity_type
  ON cleaned_opportunities (opportunity_type);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_funding_type
  ON cleaned_opportunities (funding_type);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_is_remote
  ON cleaned_opportunities (is_remote);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_source_id
  ON cleaned_opportunities (source_id);

-- cleaned_opportunities GIN indexes for array filtering
CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_study_levels_gin
  ON cleaned_opportunities USING GIN (study_levels);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_fields_of_study_gin
  ON cleaned_opportunities USING GIN (fields_of_study);

-- cleaned_opportunities pg_trgm GIN indexes for ILIKE / text search
CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_title_trgm
  ON cleaned_opportunities USING GIN (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_cleaned_opportunities_description_trgm
  ON cleaned_opportunities USING GIN (description gin_trgm_ops);

-- match_scores B-tree indexes
CREATE INDEX IF NOT EXISTS idx_match_scores_user_id_score_pct
  ON match_scores (user_id, score_pct DESC);

CREATE INDEX IF NOT EXISTS idx_match_scores_user_id_calculated_at
  ON match_scores (user_id, calculated_at DESC);
