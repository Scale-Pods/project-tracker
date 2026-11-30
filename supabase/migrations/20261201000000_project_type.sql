-- Project type: "Client" (an external client project, with a client name and a
-- deal size), "SaaS Product" or "Internal" (no client, no deal size).
--
-- Existing projects are all client projects, so they get the 'Client' default
-- and keep their client name and deal size.

alter table public.projects
  add column if not exists project_type text not null default 'Client'
    check (project_type in ('Client', 'SaaS Product', 'Internal'));

alter table public.projects alter column client_name drop not null;
alter table public.projects alter column project_value drop not null;

-- A client project must have a client name and a deal size.
alter table public.projects
  add constraint projects_client_fields_check
  check (project_type <> 'Client' or (client_name is not null and project_value is not null));

-- A SaaS or internal project has neither, so nothing can be stored for them.
alter table public.projects
  add constraint projects_non_client_fields_check
  check (project_type = 'Client' or (client_name is null and project_value is null));
