-- Comments can now be edited and deleted from the project detail page.
-- edited_at is set on every edit, so an edited comment shows it was changed
-- (created_at keeps the original posting time). Deletes are logged to
-- audit_log by the app before the row is removed.

alter table public.project_comments
  add column if not exists edited_at timestamptz;
