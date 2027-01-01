-- ============================================================================
-- Sahabat Mabar - Migrasi 006: Kiper Auto AI (GK) & 12 Slot Pemain (Opsi A)
-- Formasi lapangan tetap 7 vs 7 (1-3-2-1), slot 0 (GK) dikunci otomatis AI.
-- Pemain hanya memilih slot 1..6 (LB, CB, RB, LM, RM, ST) -> maks 12 slot user.
-- Jalankan SETELAH 001, 002, 003, 004, dan 005.
-- ============================================================================

-- 1. Turunkan max_slots sesi sepak bola lama (14 -> 12 slot user outfield)
update public.sessions
set max_slots = 12
where game_id = 'sepak-bola'
  and max_slots > 12;

-- 2. Pindahkan tiket lama di slot 0 / role 'kiper' ke slot outfield 1..6 kosong
do $$
declare
  r record;
  v_target integer;
begin
  for r in
    select ticket_code, session_id, preferred_team
    from public.tickets
    where preferred_slot = 0 or preferred_role = 'kiper'
    order by
      case when status = 'approved' then 0 else 1 end,
      created_at asc,
      ticket_code asc
  loop
    v_target := null;

    -- Prioritas 1: slot 1..6 yang belum dipakai tiket approved maupun pending_acc
    select s into v_target
    from generate_series(1, 6) as s
    where not exists (
      select 1
      from public.tickets t2
      where t2.session_id = r.session_id
        and t2.preferred_team = r.preferred_team
        and t2.status in ('approved', 'pending_acc')
        and t2.preferred_slot = s
        and t2.ticket_code <> r.ticket_code
    )
    order by s
    limit 1;

    -- Prioritas 2: slot 1..6 yang belum ditempati tiket approved
    if v_target is null then
      select s into v_target
      from generate_series(1, 6) as s
      where not exists (
        select 1
        from public.tickets t2
        where t2.session_id = r.session_id
          and t2.preferred_team = r.preferred_team
          and t2.status = 'approved'
          and t2.preferred_slot = s
          and t2.ticket_code <> r.ticket_code
      )
      order by s
      limit 1;
    end if;

    update public.tickets
    set preferred_slot = v_target,
        preferred_role = 'inti'
    where ticket_code = r.ticket_code;
  end loop;
end
$$;

-- 3. Perbarui CHECK constraint preferred_slot menjadi 1..6 (0 dikunci untuk GK Auto AI)
alter table public.tickets
  drop constraint if exists tickets_preferred_slot_check;

alter table public.tickets
  add constraint tickets_preferred_slot_check
  check (preferred_slot is null or preferred_slot between 1 and 6);

-- 4. Kunci slot 0 & paksa role 'inti' untuk semua tiket pemain
create or replace function public.sync_ticket_slot_and_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.preferred_slot = 0 then
    raise exception 'Posisi Kiper (GK) diisi otomatis oleh AI. Silakan pilih slot outfield 1-6 (LB, CB, RB, LM, RM, ST).';
  end if;
  if new.preferred_role = 'kiper' then
    new.preferred_role := 'inti';
  end if;
  if new.preferred_slot is not null and new.preferred_slot between 1 and 6 then
    new.preferred_role := 'inti';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_00_sync_ticket_slot_and_role on public.tickets;
create trigger trg_00_sync_ticket_slot_and_role
before insert or update of preferred_slot, preferred_role on public.tickets
for each row execute function public.sync_ticket_slot_and_role();