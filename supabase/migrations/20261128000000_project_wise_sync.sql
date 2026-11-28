-- Project-wise Fireflies processing.
--
-- 1. remarks_log.author_name: who gave the update (resolved roster name), so a
--    project's activity log can show each member's update with attribution.
-- 2. project_meeting_log: one row per (project, meeting) recording that the
--    project was explicitly discussed, independent of whether anything was
--    written. Feeds the staleness window (lib/sync/prune-stale-items.ts) and the
--    DPI "presumed done" rule, which previously inferred "meeting happened"
--    from audit_log rows and so missed meetings where nothing changed.
-- 3. apply_transcript_segment: same signature and behaviour as before, plus
--    (a) remarks carry an optional author_name, and (b) when p_writes contains a
--    "speakers" array, a project_meeting_log row is upserted. Fully backward
--    compatible with the legacy roll-call path, which sends neither.
--
-- NOT applied automatically. Review, then apply to a Supabase branch first.

alter table public.remarks_log
  add column if not exists author_name text;

create table if not exists public.project_meeting_log (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  fireflies_transcript_id text not null,
  meeting_date date not null,
  speakers text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint project_meeting_log_project_transcript_key unique (project_id, fireflies_transcript_id)
);

create index if not exists project_meeting_log_project_date_idx
  on public.project_meeting_log (project_id, meeting_date);

-- Every other table has RLS on and is accessed via the service-role client.
alter table public.project_meeting_log enable row level security;

create or replace function public.apply_transcript_segment(
  p_project_id uuid,
  p_writes jsonb,
  p_transcript_id text,
  p_meeting_date date,
  p_meeting_title text,
  p_is_last_segment boolean
)
returns jsonb
language plpgsql
as $function$
declare
  v_item jsonb;
  v_blocker_id uuid;
  v_task_id uuid;
  v_milestone_id uuid;
  v_old_stage text;
  v_old_due_date date;
  v_new_due_date date;
  v_first_mentioned date;
  v_delay_days int;
  v_total_days int;
  v_speakers text[];
  v_result jsonb := jsonb_build_object('blockers', '[]'::jsonb, 'pending_tasks', '[]'::jsonb, 'milestones', 0, 'remarks', 0);
begin
  perform pg_advisory_xact_lock(hashtext(p_transcript_id));

  for v_item in select * from jsonb_array_elements(coalesce(p_writes->'blockers', '[]'::jsonb))
  loop
    if v_item->>'action' = 'insert' then
      insert into public.blockers (
        project_id, description, side, status, raised_by,
        first_seen_date, last_mentioned_date, resolved_date,
        unverified, source_meeting_id
      ) values (
        p_project_id, v_item->>'description', v_item->>'side', v_item->>'status',
        v_item->>'raised_by',
        (v_item->>'first_seen_date')::date, (v_item->>'last_mentioned_date')::date,
        nullif(v_item->>'resolved_date', '')::date,
        coalesce((v_item->>'unverified')::boolean, false), p_transcript_id
      ) returning id into v_blocker_id;

      insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
      values (p_project_id, 'blockers', null, v_item->>'description', 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);
    else
      update public.blockers set
        status = v_item->>'status',
        last_mentioned_date = greatest(last_mentioned_date, (v_item->>'last_mentioned_date')::date),
        resolved_date = coalesce(nullif(v_item->>'resolved_date', '')::date, resolved_date)
      where id = (v_item->>'matchedBlockerId')::uuid
      returning id into v_blocker_id;

      insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
      values (p_project_id, 'blockers', null, 'updated: ' || (v_item->>'description'), 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_writes->'pending_tasks', '[]'::jsonb))
  loop
    v_new_due_date := nullif(v_item->>'due_date', '')::date;

    if v_item->>'action' = 'insert' then
      insert into public.pending_tasks (
        project_id, assignee_name, description, status,
        first_mentioned_date, last_mentioned_date, completed_date, due_date,
        unverified, source_meeting_id
      ) values (
        p_project_id, v_item->>'assignee_name', v_item->>'description', v_item->>'status',
        (v_item->>'first_mentioned_date')::date, (v_item->>'last_mentioned_date')::date,
        nullif(v_item->>'completed_date', '')::date, v_new_due_date,
        coalesce((v_item->>'unverified')::boolean, false), p_transcript_id
      ) returning id into v_task_id;

      insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
      values (p_project_id, 'pending_tasks', null, v_item->>'description', 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);
    else
      select due_date, first_mentioned_date into v_old_due_date, v_first_mentioned
      from public.pending_tasks where id = (v_item->>'matchedTaskId')::uuid;

      update public.pending_tasks set
        status = v_item->>'status',
        last_mentioned_date = greatest(last_mentioned_date, (v_item->>'last_mentioned_date')::date),
        completed_date = coalesce(nullif(v_item->>'completed_date', '')::date, completed_date),
        due_date = coalesce(v_new_due_date, due_date)
      where id = (v_item->>'matchedTaskId')::uuid
      returning id into v_task_id;

      insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
      values (p_project_id, 'pending_tasks', null, 'updated: ' || (v_item->>'description'), 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);

      if v_new_due_date is not null and v_old_due_date is not null and v_new_due_date <> v_old_due_date then
        v_delay_days := v_new_due_date - v_old_due_date;
        v_total_days := v_new_due_date - v_first_mentioned;

        insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
        values (p_project_id, 'pending_tasks.due_date', v_old_due_date::text, v_new_due_date::text, 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);

        insert into public.remarks_log (project_id, source, summary, source_meeting_id, author_name)
        values (
          p_project_id, 'fireflies',
          format(
            '%s''s estimate for "%s" slipped by %s day(s): new target %s (originally raised %s, %s day(s) total).',
            v_item->>'assignee_name', v_item->>'description', v_delay_days, v_new_due_date, v_first_mentioned, v_total_days
          ),
          p_transcript_id,
          nullif(v_item->>'assignee_name', '')
        );
      elsif v_new_due_date is not null and v_old_due_date is null then
        insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
        values (p_project_id, 'pending_tasks.due_date', null, v_new_due_date::text, 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);
      end if;
    end if;
  end loop;

  -- Milestones: an update carries the id of the existing milestone the caller
  -- (lib/sync/apply-writes.ts, backed by Claude's dedup + a milestone-key match)
  -- resolved this checkpoint to, so a recurring checkpoint moves its own row
  -- instead of creating a near-duplicate. A missing/stale id falls back to the
  -- name-keyed upsert.
  for v_item in select * from jsonb_array_elements(coalesce(p_writes->'milestones', '[]'::jsonb))
  loop
    v_milestone_id := null;

    if v_item->>'action' = 'update' and nullif(v_item->>'matchedMilestoneId', '') is not null then
      update public.milestones
        set status = v_item->>'status', updated_at = now()
      where id = (v_item->>'matchedMilestoneId')::uuid and project_id = p_project_id
      returning id into v_milestone_id;
    end if;

    if v_milestone_id is null then
      insert into public.milestones (project_id, name, status)
      values (p_project_id, v_item->>'name', v_item->>'status')
      on conflict (project_id, lower(name)) do update set status = excluded.status, updated_at = now();
    end if;

    insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
    values (p_project_id, 'milestones', null, (v_item->>'name') || ': ' || (v_item->>'status'), 'fireflies', p_transcript_id, null);
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_writes->'remarks', '[]'::jsonb))
  loop
    insert into public.remarks_log (project_id, source, summary, unverified, source_meeting_id, author_name)
    values (
      p_project_id, 'fireflies', v_item->>'summary',
      coalesce((v_item->>'unverified')::boolean, false), p_transcript_id,
      nullif(v_item->>'author_name', '')
    );

    insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
    values (p_project_id, 'remarks_log', null, v_item->>'summary', 'fireflies', p_transcript_id, (v_item->>'confidence')::numeric);
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_writes->'pending_review_queue', '[]'::jsonb))
  loop
    insert into public.pending_review_queue (project_id, field_name, proposed_value, confidence, source_meeting_id)
    values (p_project_id, v_item->>'field_name', v_item->>'proposed_value', (v_item->>'confidence')::numeric, p_transcript_id);
  end loop;

  if p_writes ? 'stage_change' and p_writes->'stage_change' is not null and p_writes->'stage_change' != 'null'::jsonb then
    select stage into v_old_stage from public.projects where id = p_project_id;

    update public.projects
    set stage = p_writes->'stage_change'->>'new_stage',
        unverified = case
          when coalesce((p_writes->'stage_change'->>'unverified')::boolean, false) then true
          else unverified
        end
    where id = p_project_id and actual_end_date is null;

    insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
    values (p_project_id, 'stage', v_old_stage, p_writes->'stage_change'->>'new_stage', 'fireflies', p_transcript_id, (p_writes->'stage_change'->>'confidence')::numeric);
  end if;

  if coalesce((p_writes->>'awaiting_closure')::boolean, false) then
    update public.projects set awaiting_closure_data = true where id = p_project_id and actual_end_date is null;

    insert into public.audit_log (project_id, field_changed, old_value, new_value, source, source_meeting_id, confidence)
    values (p_project_id, 'awaiting_closure_data', 'false', 'true', 'fireflies', p_transcript_id, null);
  end if;

  -- Project-wise mode only: record that this project was explicitly discussed
  -- in this meeting. Idempotent per (project, transcript); a project revisited
  -- later in the same meeting (a second call) merges its speakers.
  if p_writes ? 'speakers' and jsonb_typeof(p_writes->'speakers') = 'array' then
    select coalesce(array_agg(s), '{}') into v_speakers
    from jsonb_array_elements_text(p_writes->'speakers') as t(s);

    insert into public.project_meeting_log (project_id, fireflies_transcript_id, meeting_date, speakers)
    values (p_project_id, p_transcript_id, p_meeting_date, v_speakers)
    on conflict (project_id, fireflies_transcript_id) do update
      set speakers = (
        select coalesce(array_agg(distinct s), '{}')
        from unnest(public.project_meeting_log.speakers || excluded.speakers) as u(s)
      );
  end if;

  if p_is_last_segment then
    insert into public.processed_transcripts (fireflies_transcript_id, meeting_date, meeting_title)
    values (p_transcript_id, p_meeting_date, p_meeting_title)
    on conflict (fireflies_transcript_id) do nothing;
  end if;

  return v_result;
end;
$function$;
