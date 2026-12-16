-- ============================================================================
-- NexaOps AI — Migration 002: Automated PDF Resume Parsing & HR Auto-Shortlist
-- PostgreSQL 16+ with Row-Level Security & security_invoker views
-- ============================================================================

-- 1. Extend job_positions with structured requirement matching rubric fields
ALTER TABLE job_positions
  ADD COLUMN IF NOT EXISTS min_years_experience INT NOT NULL DEFAULT 0 CHECK (min_years_experience >= 0 AND min_years_experience <= 50),
  ADD COLUMN IF NOT EXISTS required_degree TEXT NOT NULL DEFAULT 'ANY' CHECK (required_degree IN ('ANY', 'B.Sc.', 'M.Sc.', 'Ph.D.')),
  ADD COLUMN IF NOT EXISTS must_have_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS preferred_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_shortlist_threshold INT NOT NULL DEFAULT 75 CHECK (auto_shortlist_threshold BETWEEN 1 AND 100);

-- 2. Extend job_applications with deterministic parsed resume intelligence
ALTER TABLE job_applications
  ADD COLUMN IF NOT EXISTS parsed_summary TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS extracted_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS extracted_years_exp DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (extracted_years_exp >= 0 AND extracted_years_exp <= 60),
  ADD COLUMN IF NOT EXISTS extracted_degree TEXT NOT NULL DEFAULT 'None',
  ADD COLUMN IF NOT EXISTS match_score INT NOT NULL DEFAULT 0 CHECK (match_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS matched_must_haves JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS missing_must_haves JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS screening_tier TEXT NOT NULL DEFAULT 'HR_REVIEW' CHECK (screening_tier IN ('AUTO_SHORTLISTED', 'HR_REVIEW', 'BELOW_THRESHOLD')),
  ADD COLUMN IF NOT EXISTS prompt_injection_flagged BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_job_applications_screening_score
  ON job_applications (screening_tier, match_score DESC);

-- 3. Update security_invoker view to surface match scores & screening tiers while preserving RLS
CREATE OR REPLACE VIEW v_hr_shortlisted_applications
WITH (security_invoker = true) AS
SELECT
  a.id,
  a.position_id,
  p.title AS position_title,
  a.applicant_name,
  a.applicant_email,
  a.status,
  a.hr_shortlisted,
  a.hr_notes,
  a.match_score,
  a.screening_tier,
  a.extracted_years_exp,
  a.extracted_degree,
  a.matched_must_haves,
  a.missing_must_haves,
  a.created_at
FROM job_applications a
JOIN job_positions p ON p.id = a.position_id
WHERE a.hr_shortlisted = TRUE
ORDER BY a.match_score DESC, a.created_at DESC;
