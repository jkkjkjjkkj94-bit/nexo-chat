-- NEXO: execute once in a NEW Supabase project (SQL Editor).
begin;
create schema if not exists nexo_private;
revoke all on schema nexo_private from public;
grant usage on schema nexo_private to authenticated;
create table public.nexo_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 username text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
 name text not null check (char_length(name) between 1 and 80),
 bio text not null default '' check (char_length(bio)<=240),
 avatar text, discoverable boolean not null default false,
 show_online boolean not null default false, last_seen timestamptz
);
create table public.nexo_chats (
 id uuid primary key default gen_random_uuid(), title text check(char_length(title)<=80),
 kind text not null check(kind in ('direct','group')), direct_key text unique,
 created_by uuid not null references public.nexo_profiles(id), created_at timestamptz default now(),
 check ((kind='direct' and direct_key is not null) or (kind='group' and direct_key is null and title is not null))
);
create table public.nexo_members (
 chat_id uuid references public.nexo_chats(id) on delete cascade,
 user_id uuid references public.nexo_profiles(id) on delete cascade,
 last_delivered timestamptz, last_read timestamptz, typing_until timestamptz,
 primary key(chat_id,user_id)
);
create table public.nexo_preferences (
 chat_id uuid not null, user_id uuid not null, archived boolean not null default false, muted boolean not null default false,
 primary key(chat_id,user_id), foreign key(chat_id,user_id) references public.nexo_members(chat_id,user_id) on delete cascade
);
create table public.nexo_blocks (
 owner uuid references public.nexo_profiles(id) on delete cascade,
 target uuid references public.nexo_profiles(id) on delete cascade,
 primary key(owner,target),check(owner<>target)
);
create table public.nexo_messages (
 id uuid primary key default gen_random_uuid(), chat_id uuid not null references public.nexo_chats(id) on delete cascade,
 sender uuid not null references public.nexo_profiles(id), body text not null default '' check(char_length(body)<=8000),
 attachment text, file_name text check(char_length(file_name)<=255), mime text,
 reply_to uuid, created_at timestamptz not null default now(), edited_at timestamptz, deleted boolean not null default false,
 unique(chat_id,id), foreign key(chat_id,reply_to) references public.nexo_messages(chat_id,id),
 check (deleted or length(btrim(body))>0 or attachment is not null),
 check (attachment is null or (split_part(attachment,'/',1)=chat_id::text and split_part(attachment,'/',2)=sender::text))
);
create table public.nexo_reports (
 id uuid primary key default gen_random_uuid(), reporter uuid not null references public.nexo_profiles(id),
 target uuid not null references public.nexo_profiles(id), reason text not null check(char_length(reason) between 1 and 1000),
 created_at timestamptz default now(),check(reporter<>target)
);
create index nexo_members_user on public.nexo_members(user_id,chat_id);
create index nexo_messages_chat on public.nexo_messages(chat_id,created_at desc);
create index nexo_blocks_target on public.nexo_blocks(target,owner);
-- Restricted helpers use a fixed search_path and the caller's authenticated identity.
create function nexo_private.member(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.nexo_members where chat_id=c and user_id=auth.uid()); $$;
create function nexo_private.shared(p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.nexo_members a join public.nexo_members b on a.chat_id=b.chat_id where a.user_id=auth.uid() and b.user_id=p); $$;
create function nexo_private.blocked(p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.nexo_blocks where (owner=auth.uid() and target=p) or (target=auth.uid() and owner=p)); $$;
create function nexo_private.can_send(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select nexo_private.member(c) and not exists(select 1 from public.nexo_chats h join public.nexo_members m on h.id=m.chat_id where h.id=c and h.kind='direct' and m.user_id<>auth.uid() and nexo_private.blocked(m.user_id)); $$;
create function nexo_private.open_chat(ids uuid[], label text) returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); cid uuid; k text; p uuid; n int;
begin
 if me is null or not exists(select 1 from public.nexo_profiles where id=me) then raise exception 'Perfil necessário'; end if;
 select array_agg(distinct x) into ids from unnest(ids) x where x<>me;
 n:=coalesce(cardinality(ids),0);
 if n<1 or n>20 or (label is null and n<>1) or (label is not null and (length(trim(label))<1 or length(label)>80)) then raise exception 'Participantes ou título inválidos'; end if;
 foreach p in array ids loop
  if nexo_private.blocked(p) or not exists(select 1 from public.nexo_profiles where id=p and (discoverable or nexo_private.shared(p))) then raise exception 'Contato indisponível'; end if;
 end loop;
 if label is null then
  k:=least(me::text,ids[1]::text)||':'||greatest(me::text,ids[1]::text);
  insert into public.nexo_chats(kind,direct_key,created_by) values('direct',k,me) on conflict(direct_key) do nothing returning id into cid;
  if cid is null then select id into cid from public.nexo_chats where direct_key=k; return cid; end if;
 else
  insert into public.nexo_chats(kind,title,created_by) values('group',trim(label),me) returning id into cid;
 end if;
 insert into public.nexo_members(chat_id,user_id) select cid,x from unnest(array_append(ids,me)) x;
 insert into public.nexo_preferences(chat_id,user_id) select cid,x from unnest(array_append(ids,me)) x;
 return cid;
end; $$;
create function public.nexo_open_chat(ids uuid[], label text default null) returns uuid language sql security invoker set search_path='' as $$ select nexo_private.open_chat(ids,label); $$;
-- Server-owned timestamps and redaction. Prevent client changes to sender, chat and reply.
create function nexo_private.message_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then new.created_at:=clock_timestamp(); new.edited_at:=null; new.deleted:=false;
 else new.edited_at:=clock_timestamp(); if new.deleted then new.body:=''; new.attachment:=null; new.file_name:=null; new.mime:=null; end if;
 end if; return new;
end; $$;
create trigger nexo_msg_guard before insert or update on public.nexo_messages for each row execute function nexo_private.message_guard();
create function nexo_private.member_guard() returns trigger language plpgsql set search_path='' as $$
begin
 new.last_delivered:=case when new.last_delivered is null then old.last_delivered else greatest(old.last_delivered,least(new.last_delivered,now())) end;
 new.last_read:=case when new.last_read is null or new.last_delivered is null then old.last_read else greatest(old.last_read,least(new.last_read,new.last_delivered)) end;
 new.typing_until:=case when new.typing_until is null then null else least(new.typing_until,now()+interval '8 seconds') end;
 return new;
end; $$;
create trigger nexo_member_guard before update on public.nexo_members for each row execute function nexo_private.member_guard();
-- Least privilege even when the project has default grants.
revoke all on all functions in schema nexo_private from public,anon,authenticated;
grant execute on function nexo_private.member(uuid),nexo_private.shared(uuid),nexo_private.blocked(uuid),nexo_private.can_send(uuid),nexo_private.open_chat(uuid[],text) to authenticated;
revoke all on function public.nexo_open_chat(uuid[],text) from public,anon,authenticated;
grant execute on function public.nexo_open_chat(uuid[],text) to authenticated;
revoke all on public.nexo_profiles,public.nexo_chats,public.nexo_members,public.nexo_blocks,public.nexo_messages,public.nexo_reports,public.nexo_preferences from public,anon,authenticated;
grant select on public.nexo_profiles,public.nexo_chats,public.nexo_members,public.nexo_messages,public.nexo_blocks to authenticated;
grant insert(id,username,name,bio,avatar,discoverable,show_online) on public.nexo_profiles to authenticated;
grant update(username,name,bio,avatar,discoverable,show_online,last_seen) on public.nexo_profiles to authenticated;
grant update(last_delivered,last_read,typing_until) on public.nexo_members to authenticated;
grant select,update(archived,muted) on public.nexo_preferences to authenticated;
grant insert(chat_id,sender,body,attachment,file_name,mime,reply_to) on public.nexo_messages to authenticated;
grant update(body,deleted) on public.nexo_messages to authenticated;
grant insert,delete on public.nexo_blocks to authenticated;
grant insert(reporter,target,reason) on public.nexo_reports to authenticated;
alter table public.nexo_profiles enable row level security;
alter table public.nexo_chats enable row level security;
alter table public.nexo_members enable row level security;
alter table public.nexo_messages enable row level security;
alter table public.nexo_blocks enable row level security;
alter table public.nexo_reports enable row level security;
alter table public.nexo_preferences enable row level security;
create policy nexo_pref_read on public.nexo_preferences for select to authenticated using(user_id=auth.uid());
create policy nexo_pref_update on public.nexo_preferences for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy nexo_profile_read on public.nexo_profiles for select to authenticated using (id=auth.uid() or ((discoverable or nexo_private.shared(id)) and not nexo_private.blocked(id)));
create policy nexo_profile_insert on public.nexo_profiles for insert to authenticated with check(id=auth.uid() and (avatar is null or split_part(avatar,'/',1)=auth.uid()::text));
create policy nexo_profile_update on public.nexo_profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid() and (avatar is null or split_part(avatar,'/',1)=auth.uid()::text) and (show_online or last_seen is null));
create policy nexo_chat_read on public.nexo_chats for select to authenticated using(nexo_private.member(id));
create policy nexo_member_read on public.nexo_members for select to authenticated using(nexo_private.member(chat_id));
create policy nexo_member_update on public.nexo_members for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and nexo_private.member(chat_id));
create policy nexo_message_read on public.nexo_messages for select to authenticated using(nexo_private.member(chat_id));
create policy nexo_message_insert on public.nexo_messages for insert to authenticated with check(sender=auth.uid() and nexo_private.can_send(chat_id) and not deleted);
create policy nexo_message_update on public.nexo_messages for update to authenticated using(sender=auth.uid() and nexo_private.member(chat_id) and not deleted) with check(sender=auth.uid() and nexo_private.member(chat_id));
create policy nexo_block_read on public.nexo_blocks for select to authenticated using(owner=auth.uid());
create policy nexo_block_insert on public.nexo_blocks for insert to authenticated with check(owner=auth.uid());
create policy nexo_block_delete on public.nexo_blocks for delete to authenticated using(owner=auth.uid());
create policy nexo_report_insert on public.nexo_reports for insert to authenticated with check(reporter=auth.uid() and nexo_private.shared(target));
-- Private buckets. File links are short-lived; deleted-message files remain until a server cleanup task.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('nexo-avatars','nexo-avatars',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('nexo-media','nexo-media',false,26214400,array['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/ogg','audio/webm','audio/wav','audio/mp4','video/mp4','video/webm','application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
create policy nexo_avatar_put on storage.objects for insert to authenticated with check(bucket_id='nexo-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
create policy nexo_avatar_get on storage.objects for select to authenticated using(bucket_id='nexo-avatars' and ((storage.foldername(name))[1]=auth.uid()::text or exists(select 1 from public.nexo_profiles p where p.avatar=storage.objects.name)));
create policy nexo_media_put on storage.objects for insert to authenticated with check(bucket_id='nexo-media' and (storage.foldername(name))[2]=auth.uid()::text and exists(select 1 from public.nexo_chats c where c.id::text=(storage.foldername(name))[1] and nexo_private.can_send(c.id)));
create policy nexo_media_get on storage.objects for select to authenticated using(bucket_id='nexo-media' and exists(select 1 from public.nexo_messages m where m.attachment=storage.objects.name and not m.deleted));
create policy nexo_media_remove_unused on storage.objects for delete to authenticated using(bucket_id='nexo-media' and (storage.foldername(name))[2]=auth.uid()::text and not exists(select 1 from public.nexo_messages m where m.attachment=storage.objects.name));
alter publication supabase_realtime add table public.nexo_messages,public.nexo_members,public.nexo_chats,public.nexo_preferences;
commit;
