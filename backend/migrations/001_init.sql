-- ============================================================================
-- NexaOps AI Startup SaaS Platform — PostgreSQL 16+ Authoritative Schema & RLS
-- Hardened across all 20 attack vectors:
--   - security_invoker = true views (Vector #12)
--   - Strict ASCII normalized email constraints (Vectors #2, #20)
--   - Native RLS & least-privilege nexaops_app role
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Least-Privilege Application Role (Provision login password out-of-band via vault)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexaops_app') THEN
        CREATE ROLE nexaops_app NOLOGIN;
    END IF;
END
$$;

-- 2. Admin Email Allowlist (Read-Only for runtime app role)
CREATE TABLE IF NOT EXISTS admin_allowlist (
    email_hash TEXT PRIMARY KEY,
    label TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Startup Departments
CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE CHECK (code IN (
        'UNASSIGNED', 'AI_RESEARCH', 'MLOPS_INFRA', 'PRODUCT_ENG', 'HUMAN_RESOURCES'
    )),
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Users (2-Tier System Role + Single Active Dept + Strict ASCII Email Normalization)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
    email TEXT NOT NULL UNIQUE CHECK (
        octet_length(email) <= 254
        AND email = lower(btrim(email))
        AND email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    ),
    password_hash TEXT NOT NULL,
    system_role TEXT NOT NULL CHECK (system_role IN ('ADMIN', 'EMPLOYEE')),
    active_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    authorized_departments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    position_title TEXT NOT NULL DEFAULT 'Onboarding Candidate',
    portfolio_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_onboarded BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_active_department ON users(active_department_id);
CREATE INDEX IF NOT EXISTS idx_users_system_role ON users(system_role);

-- 5. Immutable Role-Switch Audit Logs (INSERT + SELECT only for app role)
CREATE TABLE IF NOT EXISTS role_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_dept_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    new_dept_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL DEFAULT 'profile_role_switch',
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. OTP Challenges & Revoked JWT JTI Ledger
CREATE TABLE IF NOT EXISTS otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email_hash TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('ADMIN_LOGIN', 'ADMIN_REGISTER')),
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
);

-- 7. Projects & Project Members
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
    description TEXT NOT NULL DEFAULT '',
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('Backlog', 'In Progress', 'Review', 'Completed')),
    priority TEXT NOT NULL CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    due_date DATE,
    tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_members (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, user_id)
);

-- 8. Public Open Job Positions & Applications (Strict ASCII normalized email)
CREATE TABLE IF NOT EXISTS job_positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT 'Remote / Hybrid',
    compensation_band TEXT NOT NULL DEFAULT '',
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    position_id UUID NOT NULL REFERENCES job_positions(id) ON DELETE RESTRICT,
    applicant_name TEXT NOT NULL CHECK (char_length(applicant_name) BETWEEN 2 AND 120),
    applicant_email TEXT NOT NULL CHECK (
        octet_length(applicant_email) <= 254
        AND applicant_email = lower(btrim(applicant_email))
        AND applicant_email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    ),
    portfolio_url TEXT NOT NULL DEFAULT '',
    cover_note TEXT NOT NULL DEFAULT '',
    resume_storage_key TEXT NOT NULL UNIQUE,
    resume_original_name TEXT NOT NULL,
    resume_mime_type TEXT NOT NULL CHECK (resume_mime_type IN (
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )),
    resume_size_bytes INTEGER NOT NULL CHECK (resume_size_bytes > 0 AND resume_size_bytes <= 10485760),
    status TEXT NOT NULL DEFAULT 'APPLIED' CHECK (status IN (
        'APPLIED', 'HR_SCREENING', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'OFFERED', 'HIRED', 'REJECTED'
    )),
    hr_shortlisted BOOLEAN NOT NULL DEFAULT FALSE,
    hr_notes TEXT NOT NULL DEFAULT '',
    offer_code_hash TEXT UNIQUE,
    offer_code_expires_at TIMESTAMPTZ,
    offer_code_attempts INTEGER NOT NULL DEFAULT 0 CHECK (offer_code_attempts >= 0 AND offer_code_attempts <= 5),
    offer_code_used_at TIMESTAMPTZ,
    offer_code_target_department TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Tokenized Single-Use WebRTC Interviews
CREATE TABLE IF NOT EXISTS interviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
    interviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    room_id TEXT NOT NULL UNIQUE,
    scheduled_at TIMESTAMPTZ NOT NULL,
    magic_token_hash TEXT NOT NULL UNIQUE,
    token_valid_from TIMESTAMPTZ NOT NULL,
    token_expires_at TIMESTAMPTZ NOT NULL,
    token_consumed_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    score_technical INTEGER CHECK (score_technical BETWEEN 1 AND 5),
    score_ai INTEGER CHECK (score_ai BETWEEN 1 AND 5),
    score_communication INTEGER CHECK (score_communication BETWEEN 1 AND 5),
    recommendation TEXT CHECK (recommendation IN ('Strong Hire', 'Hire', 'Hold', 'No Hire')),
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Multi-Scope Announcements & Read Receipts
CREATE TABLE IF NOT EXISTS announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    scope TEXT NOT NULL CHECK (scope IN ('GLOBAL', 'DEPARTMENT', 'PROJECT_TEAM')),
    department_id UUID REFERENCES departments(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'GENERAL' CHECK (category IN (
        'GENERAL', 'DEADLINE', 'CLIENT_MEETING', 'MILESTONE'
    )),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    event_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (scope = 'GLOBAL' AND department_id IS NULL AND project_id IS NULL) OR
        (scope = 'DEPARTMENT' AND department_id IS NOT NULL AND project_id IS NULL) OR
        (scope = 'PROJECT_TEAM' AND project_id IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS announcement_reads (
    announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (announcement_id, user_id)
);

-- 11. Workspace Billing Orders, Composite Idempotency & Webhook Deduplication
CREATE TABLE IF NOT EXISTS workspace_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
    max_quantity INTEGER NOT NULL CHECK (max_quantity > 0)
);

CREATE TABLE IF NOT EXISTS billing_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    plan_id TEXT NOT NULL REFERENCES workspace_plans(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 500),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
    discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
    idempotency_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id UUID NOT NULL,
    endpoint TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, endpoint, idempotency_key)
);

CREATE TABLE IF NOT EXISTS processed_webhooks (
    event_id TEXT PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Department-Scoped Messages
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id TEXT NOT NULL,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- PostgreSQL 16+ Security-Invoker Views (Vector #12: Never bypass RLS as view owner!)
-- ============================================================================

CREATE OR REPLACE VIEW v_department_headcount
WITH (security_invoker = true) AS
SELECT
    d.id AS department_id,
    d.code AS department_code,
    d.name AS department_name,
    COUNT(u.id) FILTER (WHERE u.status = 'ACTIVE') AS active_headcount
FROM departments d
LEFT JOIN users u ON u.active_department_id = d.id
GROUP BY d.id, d.code, d.name;

CREATE OR REPLACE VIEW v_hr_shortlisted_applications
WITH (security_invoker = true) AS
SELECT
    ja.id,
    ja.position_id,
    jp.title AS position_title,
    ja.applicant_name,
    ja.applicant_email,
    ja.status,
    ja.hr_shortlisted,
    ja.hr_notes,
    ja.created_at
FROM job_applications ja
JOIN job_positions jp ON jp.id = ja.position_id
WHERE ja.hr_shortlisted = TRUE;

CREATE OR REPLACE VIEW v_public_project_showcase
WITH (security_invoker = true) AS
SELECT
    p.id,
    p.code,
    p.title,
    p.description,
    d.code AS department_code,
    p.status,
    p.progress,
    p.tags_json
FROM projects p
JOIN departments d ON d.id = p.department_id
WHERE p.is_public = TRUE;

-- ============================================================================
-- PostgreSQL Row-Level Security (RLS) Policies
-- ============================================================================

ALTER TABLE job_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_applications FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS job_applications_hr_admin_select ON job_applications;
CREATE POLICY job_applications_hr_admin_select ON job_applications
    FOR SELECT
    USING (
        current_setting('app.system_role', true) = 'ADMIN'
        OR current_setting('app.active_department', true) = 'HUMAN_RESOURCES'
        OR (
            status = 'OFFERED'
            AND lower(applicant_email) = lower(current_setting('app.user_email', true))
        )
    );

DROP POLICY IF EXISTS job_applications_public_insert ON job_applications;
CREATE POLICY job_applications_public_insert ON job_applications
    FOR INSERT
    WITH CHECK (status = 'APPLIED' AND hr_shortlisted = FALSE);

DROP POLICY IF EXISTS job_applications_hr_admin_update ON job_applications;
CREATE POLICY job_applications_hr_admin_update ON job_applications
    FOR UPDATE
    USING (
        current_setting('app.system_role', true) = 'ADMIN'
        OR current_setting('app.active_department', true) = 'HUMAN_RESOURCES'
        OR (
            status = 'OFFERED'
            AND lower(applicant_email) = lower(current_setting('app.user_email', true))
        )
    );

ALTER TABLE interviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE interviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS interviews_hr_admin_policy ON interviews;
CREATE POLICY interviews_hr_admin_policy ON interviews
    FOR ALL
    USING (
        current_setting('app.system_role', true) = 'ADMIN'
        OR current_setting('app.active_department', true) = 'HUMAN_RESOURCES'
        OR (
            magic_token_hash = current_setting('app.guest_token_hash', true)
            AND revoked_at IS NULL
            AND token_consumed_at IS NULL
        )
    );

ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS announcements_scoped_select ON announcements;
CREATE POLICY announcements_scoped_select ON announcements
    FOR SELECT
    USING (
        current_setting('app.system_role', true) = 'ADMIN'
        OR (
            current_setting('app.is_onboarded', true) = 'true'
            AND (
                scope = 'GLOBAL'
                OR (
                    scope = 'DEPARTMENT'
                    AND department_id = (
                        SELECT id FROM departments WHERE code = current_setting('app.active_department', true)
                    )
                )
                OR (
                    scope = 'PROJECT_TEAM'
                    AND EXISTS (
                        SELECT 1 FROM projects p
                        LEFT JOIN project_members pm ON pm.project_id = p.id
                        WHERE p.id = announcements.project_id
                          AND (
                              p.owner_id::text = current_setting('app.user_id', true)
                              OR pm.user_id::text = current_setting('app.user_id', true)
                          )
                    )
                )
            )
        )
    );

DROP POLICY IF EXISTS announcements_admin_write ON announcements;
CREATE POLICY announcements_admin_write ON announcements
    FOR INSERT
    WITH CHECK (current_setting('app.system_role', true) = 'ADMIN');

ALTER TABLE billing_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_orders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS billing_orders_owner_or_admin ON billing_orders;
CREATE POLICY billing_orders_owner_or_admin ON billing_orders
    FOR ALL
    USING (
        current_setting('app.system_role', true) = 'ADMIN'
        OR user_id::text = current_setting('app.user_id', true)
    );

-- Least-Privilege DML Grants
GRANT USAGE ON SCHEMA public TO nexaops_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nexaops_app;
GRANT SELECT ON v_department_headcount, v_hr_shortlisted_applications, v_public_project_showcase TO nexaops_app;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM nexaops_app;
REVOKE INSERT, UPDATE, DELETE ON admin_allowlist FROM nexaops_app;
REVOKE UPDATE, DELETE ON role_audit_logs FROM nexaops_app;

-- Seed Canonical Departments & Pricing Plans
INSERT INTO departments (code, name, description) VALUES
    ('UNASSIGNED', 'Onboarding / Unassigned', 'Awaiting onboarding offer-code verification and department assignment.'),
    ('AI_RESEARCH', 'AI Research & Foundation Models', 'Pre-training, RLHF alignment, multimodal reasoning, and benchmarks.'),
    ('MLOPS_INFRA', 'MLOps & GPU Infrastructure', 'Distributed CUDA clusters, vLLM inference routing, and observability.'),
    ('PRODUCT_ENG', 'Product Engineering', 'Mobile, web, API platform, and enterprise agent workflows.'),
    ('HUMAN_RESOURCES', 'Human Resources & Talent', 'Technical recruiting, interview loops, onboarding, and people ops.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO workspace_plans (id, name, unit_price_cents, max_quantity) VALUES
    ('ENTERPRISE_AI_SEAT', 'Enterprise AI Workspace Seat', 4900, 500),
    ('H100_INFERENCE_PACK', 'Dedicated GPU Inference Pack (100h)', 24900, 100),
    ('SOC2_COMPLIANCE_ADDON', 'SOC2 Audit & Private VPC Add-On', 99900, 20)
ON CONFLICT (id) DO NOTHING;
