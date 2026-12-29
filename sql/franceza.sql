-- Schema „franceza”: separată de tabelele aplicației Buget. Trebuie adăugată la „Exposed schemas” în setările Data API.
-- Progresul din Carnet de franceză. Fiecare cont își vede doar rândurile lui.
create schema franceza;
grant usage on schema franceza to authenticated;
create table franceza.progres (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cheie text not null check (cheie ~ '^(meta|[so][0-7])$'),
  date jsonb not null default '{}'::jsonb,
  actualizat timestamptz not null default now(),
  primary key (user_id, cheie)
);
alter table franceza.progres enable row level security;
revoke all on franceza.progres from anon;
grant select, insert, update, delete on franceza.progres to authenticated;
create policy proprietar_select on franceza.progres for select to authenticated using ((select auth.uid()) = user_id);
create policy proprietar_insert on franceza.progres for insert to authenticated with check ((select auth.uid()) = user_id);
create policy proprietar_update on franceza.progres for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy proprietar_delete on franceza.progres for delete to authenticated using ((select auth.uid()) = user_id);
