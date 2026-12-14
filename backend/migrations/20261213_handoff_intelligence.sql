BEGIN;

DO $migration$
DECLARE
    case_id_type text;
    user_id_type text;
    task_id_type text;
    department_id_type text;
    department_id_attnum smallint;
    existing_type oid;
    department_type_oid oid;
BEGIN
    IF to_regclass('public.recovery_cases') IS NULL
       OR to_regclass('public.users') IS NULL
       OR to_regclass('public.follow_up_tasks') IS NULL
       OR to_regclass('public.departments') IS NULL
       OR to_regclass('public.department_referrals') IS NULL
       OR to_regclass('public.case_timeline') IS NULL THEN
        RAISE EXCEPTION 'Expected SECOND CHANCE tables were not found in schema public.';
    END IF;

    IF (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.recovery_cases'::regclass
           AND attname = ANY (ARRAY[
               'id', 'status', 'originating_department_id',
               'current_department_id', 'next_action', 'due_date', 'last_updated'
           ]::name[])
           AND NOT attisdropped
    ) <> 7 OR (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.users'::regclass
           AND attname = ANY (ARRAY['id', 'name', 'role']::name[])
           AND NOT attisdropped
    ) <> 3 OR (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.follow_up_tasks'::regclass
           AND attname = ANY (ARRAY[
               'id', 'case_id', 'title', 'assigned_to',
               'due_date', 'completed', 'completed_at'
           ]::name[])
           AND NOT attisdropped
    ) <> 7 OR (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.departments'::regclass
           AND attname = ANY (ARRAY['id', 'name', 'sla_hours']::name[])
           AND NOT attisdropped
    ) <> 3 OR (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.department_referrals'::regclass
           AND attname = ANY (ARRAY[
               'id', 'case_id', 'sending_department_id',
               'receiving_department_id', 'referral_date',
               'last_updated', 'acknowledgment_status', 'referral_status'
           ]::name[])
           AND NOT attisdropped
    ) <> 8 OR (
        SELECT count(*) FROM pg_attribute
         WHERE attrelid = 'public.case_timeline'::regclass
           AND attname = ANY (ARRAY[
               'id', 'case_id', 'stage', 'completed', 'event_timestamp'
           ]::name[])
           AND NOT attisdropped
    ) <> 5 THEN
        RAISE EXCEPTION 'Existing SECOND CHANCE tables do not match the columns required by this migration.';
    END IF;

    SELECT format_type(a.atttypid, a.atttypmod), a.atttypid
      INTO case_id_type, existing_type
      FROM pg_attribute a
     WHERE a.attrelid = 'public.recovery_cases'::regclass
       AND a.attname = 'id' AND NOT a.attisdropped;
    IF case_id_type IS NULL THEN
        RAISE EXCEPTION 'public.recovery_cases.id was not found.';
    END IF;

    SELECT format_type(a.atttypid, a.atttypmod)
      INTO user_id_type
      FROM pg_attribute a
     WHERE a.attrelid = 'public.users'::regclass
       AND a.attname = 'id' AND NOT a.attisdropped;
    IF user_id_type IS NULL THEN
        RAISE EXCEPTION 'public.users.id was not found.';
    END IF;

    SELECT format_type(a.atttypid, a.atttypmod)
      INTO task_id_type
      FROM pg_attribute a
     WHERE a.attrelid = 'public.follow_up_tasks'::regclass
       AND a.attname = 'id' AND NOT a.attisdropped;
    IF task_id_type IS NULL THEN
        RAISE EXCEPTION 'public.follow_up_tasks.id was not found.';
    END IF;

    SELECT format_type(a.atttypid, a.atttypmod), a.atttypid
      INTO department_id_type, department_type_oid
      FROM pg_attribute a
     WHERE a.attrelid = 'public.departments'::regclass
       AND a.attname = 'id' AND NOT a.attisdropped;
    IF department_id_type IS NULL THEN
        RAISE EXCEPTION 'public.departments.id was not found.';
    END IF;

    SELECT a.attnum, a.atttypid
      INTO department_id_attnum, existing_type
      FROM pg_attribute a
     WHERE a.attrelid = 'public.follow_up_tasks'::regclass
       AND a.attname = 'department_id' AND NOT a.attisdropped;
    IF department_id_attnum IS NULL THEN
        EXECUTE format(
            'ALTER TABLE public.follow_up_tasks ADD COLUMN department_id %s',
            department_id_type
        );
    ELSIF existing_type <> department_type_oid THEN
        RAISE EXCEPTION 'follow_up_tasks.department_id has a type incompatible with departments.id.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.follow_up_tasks'::regclass
           AND conname = 'follow_up_tasks_department_id_fkey'
    ) THEN
        ALTER TABLE public.follow_up_tasks
            ADD CONSTRAINT follow_up_tasks_department_id_fkey
            FOREIGN KEY (department_id) REFERENCES public.departments(id)
            ON DELETE SET NULL;
    END IF;

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.handoff_analysis_runs (
            id uuid PRIMARY KEY,
            case_id %s NOT NULL REFERENCES public.recovery_cases(id) ON DELETE CASCADE,
            requested_by %s REFERENCES public.users(id) ON DELETE SET NULL,
            status text NOT NULL CHECK (status IN (''running'', ''completed'', ''failed'')),
            input_hash char(64) NOT NULL,
            engine_version varchar(100) NOT NULL,
            requested_at timestamptz NOT NULL DEFAULT now(),
            completed_at timestamptz,
            error_detail text,
            response_json jsonb,
            CONSTRAINT handoff_analysis_runs_snapshot_unique
                UNIQUE (case_id, input_hash, engine_version)
        )',
        case_id_type,
        user_id_type
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.handoff_findings (
            id uuid PRIMARY KEY,
            analysis_run_id uuid NOT NULL REFERENCES public.handoff_analysis_runs(id) ON DELETE CASCADE,
            case_id %s NOT NULL REFERENCES public.recovery_cases(id) ON DELETE CASCADE,
            code varchar(100) NOT NULL,
            severity varchar(20) NOT NULL CHECK (severity IN (''low'', ''medium'', ''high'')),
            title varchar(200) NOT NULL,
            explanation varchar(1200) NOT NULL,
            evidence jsonb NOT NULL,
            affected_task_ids jsonb NOT NULL,
            affected_department_ids jsonb NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )',
        case_id_type
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.handoff_recommendations (
            id uuid PRIMARY KEY,
            finding_id uuid NOT NULL REFERENCES public.handoff_findings(id) ON DELETE CASCADE,
            code varchar(100) NOT NULL,
            suggested_action varchar(500) NOT NULL,
            suggested_team_id %s REFERENCES public.departments(id) ON DELETE SET NULL,
            rationale varchar(1000) NOT NULL,
            human_approval_required boolean NOT NULL DEFAULT true CHECK (human_approval_required)
        )',
        department_id_type
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.handoff_review_decisions (
            id uuid PRIMARY KEY,
            finding_id uuid NOT NULL REFERENCES public.handoff_findings(id) ON DELETE CASCADE,
            recommendation_id uuid REFERENCES public.handoff_recommendations(id) ON DELETE SET NULL,
            reviewer_id %s NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
            decision varchar(20) NOT NULL CHECK (decision IN (''accepted'', ''dismissed'', ''deferred'')),
            rationale varchar(2000),
            recorded_at timestamptz NOT NULL DEFAULT now()
        )',
        user_id_type
    );

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.follow_up_task_dependencies (
            id uuid PRIMARY KEY,
            case_id %s NOT NULL REFERENCES public.recovery_cases(id) ON DELETE CASCADE,
            task_id %s NOT NULL REFERENCES public.follow_up_tasks(id) ON DELETE CASCADE,
            depends_on_task_id %s NOT NULL REFERENCES public.follow_up_tasks(id) ON DELETE CASCADE,
            created_by %s REFERENCES public.users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT follow_up_task_dependencies_distinct_tasks CHECK (task_id <> depends_on_task_id),
            CONSTRAINT follow_up_task_dependencies_unique UNIQUE (task_id, depends_on_task_id)
        )',
        case_id_type,
        task_id_type,
        task_id_type,
        user_id_type
    );
END
$migration$;

CREATE INDEX IF NOT EXISTS handoff_analysis_runs_case_requested_idx
    ON public.handoff_analysis_runs (case_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS handoff_findings_case_created_idx
    ON public.handoff_findings (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS handoff_findings_run_idx
    ON public.handoff_findings (analysis_run_id);
CREATE INDEX IF NOT EXISTS handoff_recommendations_finding_idx
    ON public.handoff_recommendations (finding_id);
CREATE INDEX IF NOT EXISTS handoff_review_decisions_finding_recorded_idx
    ON public.handoff_review_decisions (finding_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS follow_up_task_dependencies_case_idx
    ON public.follow_up_task_dependencies (case_id);
CREATE INDEX IF NOT EXISTS follow_up_tasks_department_idx
    ON public.follow_up_tasks (department_id);

ALTER TABLE public.handoff_analysis_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handoff_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handoff_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handoff_review_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_up_task_dependencies ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.validate_follow_up_task_dependency()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    task_case_id text;
    prerequisite_case_id text;
    creates_cycle boolean;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.case_id::text), hashtext('follow_up_task_dependencies'));

    SELECT case_id::text INTO task_case_id
      FROM public.follow_up_tasks WHERE id = NEW.task_id;
    SELECT case_id::text INTO prerequisite_case_id
      FROM public.follow_up_tasks WHERE id = NEW.depends_on_task_id;

    IF task_case_id IS NULL OR prerequisite_case_id IS NULL
       OR task_case_id <> NEW.case_id::text
       OR prerequisite_case_id <> NEW.case_id::text THEN
        RAISE EXCEPTION 'Task dependencies must reference tasks belonging to the declared case.'
            USING ERRCODE = '23514';
    END IF;

    WITH RECURSIVE reachable(task_id) AS (
        SELECT NEW.task_id
        UNION
        SELECT dependency.task_id
          FROM public.follow_up_task_dependencies dependency
          JOIN reachable previous ON dependency.depends_on_task_id = previous.task_id
         WHERE dependency.case_id = NEW.case_id
           AND (TG_OP = 'INSERT' OR dependency.id <> NEW.id)
    )
    SELECT EXISTS (
        SELECT 1 FROM reachable WHERE task_id = NEW.depends_on_task_id
    ) INTO creates_cycle;

    IF creates_cycle THEN
        RAISE EXCEPTION 'Task dependency would create a cycle.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS follow_up_task_dependencies_validate
    ON public.follow_up_task_dependencies;
CREATE TRIGGER follow_up_task_dependencies_validate
    BEFORE INSERT OR UPDATE OF case_id, task_id, depends_on_task_id
    ON public.follow_up_task_dependencies
    FOR EACH ROW EXECUTE FUNCTION public.validate_follow_up_task_dependency();

CREATE OR REPLACE FUNCTION public.prevent_handoff_review_decision_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    RAISE EXCEPTION 'Handoff review decisions are append-only.'
        USING ERRCODE = '55000';
END
$function$;

DROP TRIGGER IF EXISTS handoff_review_decisions_append_only
    ON public.handoff_review_decisions;
CREATE TRIGGER handoff_review_decisions_append_only
    BEFORE UPDATE OR DELETE ON public.handoff_review_decisions
    FOR EACH ROW EXECUTE FUNCTION public.prevent_handoff_review_decision_mutation();

COMMIT;
