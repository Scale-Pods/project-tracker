-- SaaS Product and Internal projects have no Testing/Support timeline: only a
-- development timeline. Client projects keep both.
--
-- Clears the support window already saved on the existing SaaS project (HR SaaS).

alter table public.projects alter column support_start_date drop not null;
alter table public.projects alter column support_end_date drop not null;

update public.projects
   set support_start_date = null,
       support_end_date = null
 where project_type <> 'Client';

-- A client project must have a support window; a SaaS or internal one must not.
alter table public.projects
  add constraint projects_support_timeline_check
  check (
    (project_type = 'Client' and support_start_date is not null and support_end_date is not null)
    or (project_type <> 'Client' and support_start_date is null and support_end_date is null)
  );
