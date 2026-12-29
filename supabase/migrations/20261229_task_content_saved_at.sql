-- When a task's notes were last saved, shown above the notes on deals ("29 Dec 2026, 09:33 AM:").
alter table public.tasks add column if not exists content_saved_at timestamptz;

create or replace function public.tasks_stamp_content_saved_at() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.content is not null and btrim(new.content) <> '' and new.content_saved_at is null then
      new.content_saved_at := now();
    end if;
  elsif new.content is distinct from old.content then
    new.content_saved_at := case when new.content is null or btrim(new.content) = '' then null else now() end;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_stamp_content_saved_at on public.tasks;
create trigger tasks_stamp_content_saved_at before insert or update on public.tasks
  for each row execute function public.tasks_stamp_content_saved_at();

-- Existing notes: the last time the task was saved is the best record there is.
update public.tasks set content_saved_at = coalesce(updated_at, created_at)
where content_saved_at is null and content is not null and btrim(content) <> '';
