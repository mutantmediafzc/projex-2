-- Team Chat: WhatsApp-style internal messaging between staff (one-to-one and groups).
create table if not exists public.team_chat_conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  name text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  last_message_sender uuid references public.users(id) on delete set null
);

create table if not exists public.team_chat_members (
  conversation_id uuid not null references public.team_chat_conversations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- A second back, so a message sent in the same instant the chat is created still counts as unread.
  last_read_at timestamptz not null default (now() - interval '1 second'),
  primary key (conversation_id, user_id)
);
create index if not exists team_chat_members_user_idx on public.team_chat_members (user_id);

create table if not exists public.team_chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.team_chat_conversations(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.users(id) on delete cascade,
  body text not null check (length(btrim(body)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists team_chat_messages_conversation_idx on public.team_chat_messages (conversation_id, created_at desc);

-- Membership check used by the policies (security definer, so it does not recurse through team_chat_members' own policy).
create or replace function public.is_team_chat_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_chat_members where conversation_id = cid and user_id = auth.uid());
$$;

alter table public.team_chat_conversations enable row level security;
alter table public.team_chat_members enable row level security;
alter table public.team_chat_messages enable row level security;

drop policy if exists "Members see their conversations" on public.team_chat_conversations;
create policy "Members see their conversations" on public.team_chat_conversations for select to authenticated using (public.is_team_chat_member(id));
drop policy if exists "Members rename groups" on public.team_chat_conversations;
create policy "Members rename groups" on public.team_chat_conversations for update to authenticated using (public.is_team_chat_member(id) and is_group) with check (public.is_team_chat_member(id) and is_group);

drop policy if exists "Members see who is in their conversations" on public.team_chat_members;
create policy "Members see who is in their conversations" on public.team_chat_members for select to authenticated using (public.is_team_chat_member(conversation_id));
drop policy if exists "Members mark their own reads" on public.team_chat_members;
create policy "Members mark their own reads" on public.team_chat_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Members leave groups" on public.team_chat_members;
create policy "Members leave groups" on public.team_chat_members for delete to authenticated using (user_id = auth.uid());

drop policy if exists "Members read messages" on public.team_chat_messages;
create policy "Members read messages" on public.team_chat_messages for select to authenticated using (public.is_team_chat_member(conversation_id));
drop policy if exists "Members send messages" on public.team_chat_messages;
create policy "Members send messages" on public.team_chat_messages for insert to authenticated with check (sender_id = auth.uid() and public.is_team_chat_member(conversation_id));

-- Keep the conversation list's last message up to date, and count the sender's own message as read.
create or replace function public.team_chat_after_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.team_chat_conversations
     set last_message_at = new.created_at,
         last_message_preview = left(new.body, 140),
         last_message_sender = new.sender_id
   where id = new.conversation_id;
  update public.team_chat_members set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;
drop trigger if exists team_chat_after_message on public.team_chat_messages;
create trigger team_chat_after_message after insert on public.team_chat_messages for each row execute function public.team_chat_after_message();

-- Open (or reuse) the one-to-one chat with another staff member.
create or replace function public.team_chat_start_direct(other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  cid uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if other is null or other = me then raise exception 'Choose someone else'; end if;
  select c.id into cid
    from public.team_chat_conversations c
   where not c.is_group
     and exists (select 1 from public.team_chat_members m where m.conversation_id = c.id and m.user_id = me)
     and exists (select 1 from public.team_chat_members m where m.conversation_id = c.id and m.user_id = other)
   limit 1;
  if cid is not null then return cid; end if;
  insert into public.team_chat_conversations (is_group, created_by) values (false, me) returning id into cid;
  insert into public.team_chat_members (conversation_id, user_id) values (cid, me), (cid, other);
  return cid;
end;
$$;

-- Create a group with a name and members (the creator is always in it).
create or replace function public.team_chat_create_group(group_name text, member_ids uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  cid uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(btrim(group_name), '') = '' then raise exception 'Give the group a name'; end if;
  insert into public.team_chat_conversations (is_group, name, created_by) values (true, btrim(group_name), me) returning id into cid;
  insert into public.team_chat_members (conversation_id, user_id)
  select cid, u from (select unnest(array_append(member_ids, me)) as u) s
   where exists (select 1 from public.users where id = s.u)
  on conflict do nothing;
  return cid;
end;
$$;

-- Add people to a group you are in.
create or replace function public.team_chat_add_members(cid uuid, member_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team_chat_member(cid) then raise exception 'Not in this chat'; end if;
  if not exists (select 1 from public.team_chat_conversations where id = cid and is_group) then raise exception 'Only groups can have people added'; end if;
  insert into public.team_chat_members (conversation_id, user_id)
  select cid, u from unnest(member_ids) u where exists (select 1 from public.users where id = u)
  on conflict do nothing;
end;
$$;

-- Unread messages per conversation for the signed-in user.
create or replace function public.team_chat_unread_counts() returns table (conversation_id uuid, unread bigint)
language sql stable security definer set search_path = public as $$
  select m.conversation_id, count(msg.id)
    from public.team_chat_members m
    join public.team_chat_messages msg on msg.conversation_id = m.conversation_id and msg.created_at > m.last_read_at and msg.sender_id <> m.user_id
   where m.user_id = auth.uid()
   group by m.conversation_id;
$$;

grant execute on function public.is_team_chat_member(uuid), public.team_chat_start_direct(uuid), public.team_chat_create_group(text, uuid[]), public.team_chat_add_members(uuid, uuid[]), public.team_chat_unread_counts() to authenticated;

-- Live updates in the app.
do $$
begin
  begin alter publication supabase_realtime add table public.team_chat_messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.team_chat_members; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.team_chat_conversations; exception when duplicate_object then null; end;
end $$;
