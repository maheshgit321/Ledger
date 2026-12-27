-- Run in an isolated Supabase project as its database owner. Additive,
-- transaction-safe upgrade. Never rewrites existing private rows or files.
begin;
create table if not exists public.ledger_workspaces (
 owner uuid primary key references auth.users(id) on delete cascade,
 revision uuid not null,
 body jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.ledger_workspaces enable row level security;
revoke all on public.ledger_workspaces from public, anon;
grant select,insert,update,delete on public.ledger_workspaces to authenticated;
drop policy if exists ledger_private on public.ledger_workspaces;
create policy ledger_private on public.ledger_workspaces for all to authenticated
 using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);

-- The original single JSON body is read lazily. v2 clients pack data URLs
-- in immutable private objects and condition writes on the last revision.
insert into storage.buckets(id, name, public)
 values ('ledger-private','ledger-private',false)
 on conflict (id) do update set public=false;
drop policy if exists ledger_files_select on storage.objects;
drop policy if exists ledger_files_insert on storage.objects;
drop policy if exists ledger_files_delete on storage.objects;
drop policy if exists ledger_files_guard on storage.objects;
-- Restrict even if another permissive project policy exists.
create policy ledger_files_guard on storage.objects as restrictive for all
 using (bucket_id <> 'ledger-private' or
   (split_part(name,'/',1)=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}$'))
 with check (bucket_id <> 'ledger-private' or
   (split_part(name,'/',1)=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}$'));
create policy ledger_files_select on storage.objects for select to authenticated
 using (bucket_id='ledger-private' and split_part(name,'/',1)=(select auth.uid())::text);
create policy ledger_files_insert on storage.objects for insert to authenticated
 with check (bucket_id='ledger-private' and split_part(name,'/',1)=(select auth.uid())::text);
create policy ledger_files_delete on storage.objects for delete to authenticated
 using (bucket_id='ledger-private' and split_part(name,'/',1)=(select auth.uid())::text);
commit;
