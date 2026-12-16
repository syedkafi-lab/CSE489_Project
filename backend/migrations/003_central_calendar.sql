-- ============================================================================
-- NexaOps AI — Migration 003: Central Calendar, Deadlines & Advance Reminders
-- PostgreSQL 16+ with strict Row-Level Security (RLS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  event_type TEXT NOT NULL CHECK (event_type IN ('PROJECT_DEADLINE', 'INTERVIEW', 'MEETING')),
  scope TEXT NOT NULL CHECK (scope IN ('GLOBAL', 'DEPARTMENT', 'PROJECT_TEAM', 'DIRECT')),
  department_id UUID NULL REFERENCES departments(id) ON DELETE SET NULL,
  project_id UUID NULL REFERENCES projects(id) ON DELETE CASCADE,
  interview_id UUID NULL REFERENCES interviews(id) ON DELETE CASCADE,
  organizer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendee_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  webrtc_room_link TEXT NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_calendar_event_window CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_start_at ON calendar_events (start_at ASC);
CREATE INDEX IF NOT EXISTS idx_calendar_events_dept ON calendar_events (department_id, start_at);
CREATE INDEX IF NOT EXISTS idx_calendar_events_project ON calendar_events (project_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_interview ON calendar_events (interview_id);

CREATE TABLE IF NOT EXISTS event_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  lead_minutes INT NOT NULL CHECK (lead_minutes BETWEEN 1 AND 43200),
  trigger_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ NULL,
  UNIQUE (event_id, lead_minutes)
);

CREATE INDEX IF NOT EXISTS idx_event_reminders_due
  ON event_reminders (trigger_at ASC)
  WHERE sent_at IS NULL;

-- Row-Level Security (RLS) on calendar_events
ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS calendar_events_visibility_policy ON calendar_events;
CREATE POLICY calendar_events_visibility_policy ON calendar_events
  FOR SELECT
  USING (
    current_setting('app.current_role', true) = 'ADMIN'
    OR scope = 'GLOBAL'
    OR organizer_id::text = current_setting('app.current_user_id', true)
    OR (
      department_id IS NOT NULL
      AND department_id::text = current_setting('app.current_department_id', true)
    )
    OR attendee_ids ? current_setting('app.current_user_id', true)
  );

DROP POLICY IF EXISTS calendar_events_mutation_policy ON calendar_events;
CREATE POLICY calendar_events_mutation_policy ON calendar_events
  FOR ALL
  USING (
    current_setting('app.current_role', true) = 'ADMIN'
    OR organizer_id::text = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'ADMIN'
    OR organizer_id::text = current_setting('app.current_user_id', true)
  );

-- Row-Level Security (RLS) on event_reminders
ALTER TABLE event_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_reminders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_reminders_visibility_policy ON event_reminders;
CREATE POLICY event_reminders_visibility_policy ON event_reminders
  FOR SELECT
  USING (
    current_setting('app.current_role', true) = 'ADMIN'
    OR EXISTS (
      SELECT 1 FROM calendar_events ce
      WHERE ce.id = event_reminders.event_id
    )
  );
