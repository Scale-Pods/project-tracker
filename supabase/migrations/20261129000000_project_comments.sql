-- Project comments: a running, append-only comment thread per project, written
-- from the project detail page. Each comment is its own row with its own
-- timestamp; the app only ever INSERTs and SELECTs (no update or delete path),
-- so posted comments can't be changed afterwards.
--
-- Applied to the "Automated Project Tracker" project on 2026-11-29.

create table if not exists public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists project_comments_project_created_idx
  on public.project_comments (project_id, created_at);

-- Same as the other tables: RLS on, accessed only through the service-role
-- client on the server.
alter table public.project_comments enable row level security;
