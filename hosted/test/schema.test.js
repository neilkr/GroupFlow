import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("hosted project data is limited to members and shared updates persist", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      insert into auth.users values
        ('00000000-0000-0000-0000-000000000001', '{"name":"Alice"}'),
        ('00000000-0000-0000-0000-000000000002', '{"name":"Bob"}'),
        ('00000000-0000-0000-0000-000000000003', '{"name":"Eve"}');
    `);
    await db.exec(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
    const as = async id => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      await db.exec("set role authenticated");
    };
    const call = async (sql, params = []) => (await db.query(sql, params)).rows[0].value;
    await as("00000000-0000-0000-0000-000000000001");
    const project = await call("select public.gf_create_project($1, $2, $3) as value", ["Project", "Teamwork", null]);
    assert.equal(project.members[0].name, "Alice");
    await assert.rejects(db.query("select * from groupflow_private.projects"), /permission denied/i);
    await as("00000000-0000-0000-0000-000000000002");
    await assert.rejects(db.query("select public.gf_project($1)", [project.id]), /Project not found/);
    await assert.rejects(db.query("select public.gf_join($1)", ["bad"]), /valid invite code/);
    const joined = await call("select public.gf_join($1) as value", [project.invite]);
    assert.equal(joined.members.length, 2);
    await as("00000000-0000-0000-0000-000000000001");
    await assert.rejects(db.query("select public.gf_add_task($1, $2, $3, $4)", [
      project.id, "Research", "00000000-0000-0000-0000-000000000003", null
    ]), /Project not found/);
    const created = await call("select public.gf_add_task($1, $2, $3, $4) as value", [
      project.id, "Research", "00000000-0000-0000-0000-000000000002", null
    ]);
    await as("00000000-0000-0000-0000-000000000002");
    await call("select public.gf_update_task($1, $2, $3, $4, $5, $6, $7) as value", [
      project.id, created.tasks[0].id, "Research", "00000000-0000-0000-0000-000000000002", null, "done", "Notes"
    ]);
    await as("00000000-0000-0000-0000-000000000001");
    const synced = await call("select public.gf_project($1) as value", [project.id]);
    assert.equal(synced.tasks[0].completed_by_name, "Bob");
    assert.equal(synced.tasks[0].contribution, "Notes");
    assert.equal((await call("select public.gf_projects() as value"))[0].done, 1);
    await as("00000000-0000-0000-0000-000000000003");
    await assert.rejects(db.query("select public.gf_update_task($1, $2, $3, $4, $5, $6, $7)", [
      project.id, created.tasks[0].id, "Tampered", null, null, "done", ""
    ]), /Project not found/);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select public.gf_projects()"), /permission denied/i);
  } finally {
    await db.close();
  }
});
