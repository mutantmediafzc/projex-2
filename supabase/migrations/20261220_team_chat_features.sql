-- Team chat WhatsApp features: attachments, GIFs, voice notes, replies, edits, deletes, reactions.
alter table public.team_chat_messages
  add column if not exists attachments jsonb not null default '[]'::jsonb,
  add column if not exists gif_url text,
  add column if not exists reply_to uuid references public.team_chat_messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

-- A message needs text, an attachment or a GIF.
alter table public.team_chat_messages drop constraint if exists team_chat_messages_body_check;
alter table public.team_chat_messages alter column body set default '';
alter table public.team_chat_messages add constraint team_chat_messages_content_check
  check (deleted_at is not null or length(btrim(body)) > 0 or jsonb_array_length(attachments) > 0 or gif_url is not null);

-- Senders edit or delete their own messages (delete = mark deleted and clear the content).
drop policy if exists "Senders change their own messages" on public.team_chat_messages;
create policy "Senders change their own messages" on public.team_chat_messages for update to authenticated
  using (sender_id = auth.uid()) with check (sender_id = auth.uid() and public.is_team_chat_member(conversation_id));

create table if not exists public.team_chat_reactions (
  message_id uuid not null references public.team_chat_messages(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  emoji text not null check (length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.team_chat_reactions enable row level security;
drop policy if exists "Members see reactions" on public.team_chat_reactions;
create policy "Members see reactions" on public.team_chat_reactions for select to authenticated
  using (exists (select 1 from public.team_chat_messages m where m.id = message_id and public.is_team_chat_member(m.conversation_id)));
drop policy if exists "Members react" on public.team_chat_reactions;
create policy "Members react" on public.team_chat_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.team_chat_messages m where m.id = message_id and public.is_team_chat_member(m.conversation_id)));
drop policy if exists "Members change their reaction" on public.team_chat_reactions;
create policy "Members change their reaction" on public.team_chat_reactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Members remove their reaction" on public.team_chat_reactions;
create policy "Members remove their reaction" on public.team_chat_reactions for delete to authenticated using (user_id = auth.uid());

-- Chat list preview for attachments, GIFs and deleted messages.
create or replace function public.team_chat_after_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  preview text;
begin
  preview := case
    when length(btrim(new.body)) > 0 then left(new.body, 140)
    when new.gif_url is not null then 'GIF'
    when jsonb_array_length(new.attachments) > 0 then
      case coalesce(new.attachments->0->>'kind', '')
        when 'image' then 'Photo'
        when 'video' then 'Video'
        when 'audio' then 'Voice message'
        else coalesce(new.attachments->0->>'name', 'File')
      end
    else ''
  end;
  update public.team_chat_conversations
     set last_message_at = new.created_at, last_message_preview = preview, last_message_sender = new.sender_id
   where id = new.conversation_id;
  update public.team_chat_members set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;

-- Leave a group; rename and add people are covered by the earlier policies and team_chat_add_members.
create or replace function public.team_chat_leave(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.team_chat_conversations where id = cid and is_group) then raise exception 'Only groups can be left'; end if;
  delete from public.team_chat_members where conversation_id = cid and user_id = auth.uid();
end;
$$;
grant execute on function public.team_chat_leave(uuid) to authenticated;

-- Private storage for chat attachments: files live under <conversation id>/..., readable and uploadable by that chat's members.
insert into storage.buckets (id, name, public, file_size_limit)
values ('team-chat', 'team-chat', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
-- Checks the folder is a chat id before casting, so other buckets' files never hit a bad cast.
create or replace function public.team_chat_can_use_path(object_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare folder text := split_part(object_name, '/', 1);
begin
  if folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.is_team_chat_member(folder::uuid);
end;
$$;
grant execute on function public.team_chat_can_use_path(text) to authenticated;
drop policy if exists "Team chat members read attachments" on storage.objects;
create policy "Team chat members read attachments" on storage.objects for select to authenticated
  using (bucket_id = 'team-chat' and public.team_chat_can_use_path(name));
drop policy if exists "Team chat members upload attachments" on storage.objects;
create policy "Team chat members upload attachments" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-chat' and public.team_chat_can_use_path(name));

do $$ begin begin alter publication supabase_realtime add table public.team_chat_reactions; exception when duplicate_object then null; end; end $$;
alter table public.team_chat_messages replica identity full;
alter table public.team_chat_reactions replica identity full;
