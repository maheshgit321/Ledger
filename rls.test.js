import {test,expect} from "vitest";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";

// Disposable in-memory PostgreSQL. The auth UID and storage schemas are
// stand-ins. PostgreSQL itself evaluates the production policies.
test("PostgreSQL RLS isolates records and private files for two owners and anonymous users",async ()=>{
 const pg=new PGlite();
 try{
 const migration=readFileSync(new URL("./migration.sql",import.meta.url),"utf8");
 const a=crypto.randomUUID(),b=crypto.randomUUID(),hash="0".repeat(64);
 await pg.exec(`
 create schema auth; create role anon; create role authenticated;
 create function auth.uid() returns uuid as $$select current_setting('test.uid',true)::uuid$$ language sql stable;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'), ('${b}');
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage to anon,authenticated;
 grant all on storage.objects to anon,authenticated;
 `);
 await pg.exec(migration);
 await pg.exec(migration);
 expect((await pg.query("select public from storage.buckets")).rows).toEqual([{public:false}]);
 await pg.exec(`set role authenticated;set test.uid='${a}';
 insert into public.ledger_workspaces(owner, revision, body) values ('${a}',gen_random_uuid(),'{}');
 insert into storage.objects values ('ledger-private','${a}/${hash}');`);
 const rows=async table=>(await pg.query("select * from "+table)).rows.length;
 expect(await rows("public.ledger_workspaces")).toBe(1);
 expect(await rows("storage.objects")).toBe(1);
 await pg.exec("set test.uid='"+b+"'");
 for(const t of ["public.ledger_workspaces","storage.objects"]){
  expect(await rows(t)).toBe(0);
  expect((await pg.query("delete from "+t+" returning *")).rows).toHaveLength(0);
 }
 await expect(pg.exec(`insert into public.ledger_workspaces(owner,revision,body) values('${a}',gen_random_uuid(),'{}')`)).rejects.toThrow(/row-level security/);
 await expect(pg.exec(`insert into storage.objects values ('ledger-private','${a}/${hash}')`)).rejects.toThrow(/row-level security/);
 await expect(pg.exec(`insert into storage.objects values ('ledger-private','${b}/../${a}/${hash}')`)).rejects.toThrow(/row-level security/);
 await pg.exec("reset role;set role anon");
 expect(await rows("storage.objects")).toBe(0);
 await expect(rows("public.ledger_workspaces")).rejects.toThrow(/permission denied/);
 }finally{await pg.close()}
},60000)
