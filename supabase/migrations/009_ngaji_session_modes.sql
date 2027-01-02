-- 009_ngaji_session_modes.sql
-- Tabel catatan koreksi Tahsin, nilai Setoran Hafalan, dan ringkasan/poin Kajian.
-- Menjaga privasi: catatan pribadi santri hanya terbaca Admin, Ustadz ditunjuk, & santri terkait.

create table if not exists public.ngaji_notes (
  id uuid primary key default gen_random_uuid(),
  session_id text not null references public.sessions(id) on delete cascade,
  room_code text not null,
  note_type text not null check (note_type in ('tahsin', 'setoran', 'kajian')),
  target_ticket_code text,
  status_label text,
  tags text[] not null default '{}',
  page_number integer check (page_number is null or (page_number between 1 and 604)),
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ngaji_notes_session_type_created
  on public.ngaji_notes (session_id, note_type, created_at desc);

alter table public.ngaji_notes enable row level security;

revoke all on table public.ngaji_notes from public, anon;
grant select on table public.ngaji_notes to authenticated;

drop policy if exists ngaji_notes_select_policy on public.ngaji_notes;
create policy ngaji_notes_select_policy
  on public.ngaji_notes
  for select
  to authenticated
  using (
    public.is_ngaji_moderator(session_id)
    or (
      target_ticket_code is null
      and exists (
        select 1
        from public.tickets t
        where t.session_id = ngaji_notes.session_id
          and t.user_id = auth.uid()
          and t.status = 'approved'
      )
    )
    or (
      target_ticket_code is not null
      and exists (
        select 1
        from public.tickets t
        where t.session_id = ngaji_notes.session_id
          and t.ticket_code = ngaji_notes.target_ticket_code
          and t.user_id = auth.uid()
          and t.status = 'approved'
      )
    )
  );

-- RPC aman untuk Admin maupun Ustadz ditunjuk menambah catatan tanpa melanggar RLS tickets
create or replace function public.ngaji_add_note(
  p_session_id text,
  p_note_type text,
  p_target_ticket_code text default null,
  p_status_label text default null,
  p_tags text[] default '{}',
  p_page_number integer default null,
  p_content text default ''
)
returns public.ngaji_notes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_code text;
  v_clean_content text;
  v_target text;
  v_status text;
  v_row public.ngaji_notes;
begin
  if not public.is_ngaji_moderator(p_session_id) then
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat menambah catatan sesi.';
  end if;

  select s.room_code
    into v_room_code
  from public.sessions s
  where s.id = p_session_id
    and s.game_id = 'ngaji';

  if v_room_code is null then
    raise exception 'Sesi mengaji tidak ditemukan.';
  end if;

  if p_note_type not in ('tahsin', 'setoran', 'kajian') then
    raise exception 'Jenis catatan tidak valid.';
  end if;

  v_clean_content := trim(coalesce(p_content, ''));
  if char_length(v_clean_content) < 1 or char_length(v_clean_content) > 1000 then
    raise exception 'Isi catatan wajib 1 sampai 1000 karakter.';
  end if;

  v_target := case
    when p_note_type = 'kajian' then null
    when p_target_ticket_code is null or trim(p_target_ticket_code) = '' then null
    else trim(p_target_ticket_code)
  end;

  if v_target is not null and not exists (
    select 1
    from public.tickets t
    where t.session_id = p_session_id
      and t.ticket_code = v_target
      and t.status = 'approved'
  ) then
    raise exception 'Tiket santri tidak ditemukan atau belum disetujui.';
  end if;

  v_status := case
    when p_status_label is null or trim(p_status_label) = '' then null
    else left(trim(p_status_label), 40)
  end;

  insert into public.ngaji_notes (
    session_id,
    room_code,
    note_type,
    target_ticket_code,
    status_label,
    tags,
    page_number,
    content,
    created_by
  )
  values (
    p_session_id,
    v_room_code,
    p_note_type,
    v_target,
    v_status,
    coalesce(p_tags, '{}'),
    case when p_page_number between 1 and 604 then p_page_number else null end,
    v_clean_content,
    auth.uid()
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.ngaji_add_note(text, text, text, text, text[], integer, text) from public, anon;
grant execute on function public.ngaji_add_note(text, text, text, text, text[], integer, text) to authenticated;

create or replace function public.ngaji_delete_note(p_note_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id text;
begin
  select n.session_id
    into v_session_id
  from public.ngaji_notes n
  where n.id = p_note_id;

  if v_session_id is null then
    return false;
  end if;

  if not public.is_ngaji_moderator(v_session_id) then
    raise exception 'Hanya Admin atau Ustadz yang ditunjuk yang dapat menghapus catatan.';
  end if;

  delete from public.ngaji_notes where id = p_note_id;
  return true;
end;
$$;

revoke all on function public.ngaji_delete_note(uuid) from public, anon;
grant execute on function public.ngaji_delete_note(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'ngaji_notes'
     ) then
    alter publication supabase_realtime add table public.ngaji_notes;
  end if;
end $$;