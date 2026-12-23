-- Run once in a new Supabase project. Application data is not exposed as tables.
create schema groupflow_private;
revoke all on schema groupflow_private from public, anon, authenticated;

create table groupflow_private.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60)
);
create table groupflow_private.projects (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null check (char_length(description) <= 1000),
  deadline date,
  invite text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
create table groupflow_private.members (
  project_id bigint not null references groupflow_private.projects(id) on delete cascade,
  user_id uuid not null references groupflow_private.profiles(id) on delete cascade,
  primary key (project_id, user_id)
);
create table groupflow_private.tasks (
  id bigint generated always as identity primary key,
  project_id bigint not null references groupflow_private.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  assignee_id uuid references groupflow_private.profiles(id),
  due date,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  contribution text not null default '' check (char_length(contribution) <= 2000),
  completed_by uuid references groupflow_private.profiles(id),
  completed_at timestamptz
);
alter table groupflow_private.profiles enable row level security;
alter table groupflow_private.projects enable row level security;
alter table groupflow_private.members enable row level security;
alter table groupflow_private.tasks enable row level security;
revoke all on all tables in schema groupflow_private from public, anon, authenticated;
revoke all on all sequences in schema groupflow_private from public, anon, authenticated;

create function groupflow_private.require_user() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  display_name text;
begin
  if uid is null then raise exception 'Please sign in first.'; end if;
  select left(btrim(coalesce(raw_user_meta_data->>'name', '')), 60)
    into display_name from auth.users where id = uid;
  if not found then raise exception 'Account not found.'; end if;
  if display_name = '' then display_name := 'Team member'; end if;
  insert into groupflow_private.profiles(id, name) values (uid, display_name)
    on conflict (id) do update set name = excluded.name;
  return uid;
end;
$$;

create function groupflow_private.require_member(pid bigint, uid uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from groupflow_private.members where project_id = pid and user_id = uid) then
    raise exception 'Project not found.';
  end if;
end;
$$;

create function groupflow_private.project_data(pid bigint, uid uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare result jsonb;
begin
  perform groupflow_private.require_member(pid, uid);
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description,
    'deadline', coalesce(p.deadline::text, ''), 'invite', p.invite, 'created_at', p.created_at,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name) order by u.name)
      from groupflow_private.members m join groupflow_private.profiles u on u.id = m.user_id
      where m.project_id = p.id
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'project_id', t.project_id, 'title', t.title, 'assignee_id', t.assignee_id,
        'due', coalesce(t.due::text, ''), 'status', t.status, 'contribution', t.contribution,
        'completed_by', t.completed_by, 'completed_at', t.completed_at,
        'assignee', a.name, 'completed_by_name', c.name
      ) order by t.id desc)
      from groupflow_private.tasks t
      left join groupflow_private.profiles a on a.id = t.assignee_id
      left join groupflow_private.profiles c on c.id = t.completed_by
      where t.project_id = p.id
    ), '[]'::jsonb)
  ) into result from groupflow_private.projects p where p.id = pid;
  return result;
end;
$$;

create function public.gf_projects() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := groupflow_private.require_user();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'description', p.description,
      'deadline', coalesce(p.deadline::text, ''),
      'total', (select count(*) from groupflow_private.tasks t where t.project_id = p.id),
      'done', (select count(*) from groupflow_private.tasks t where t.project_id = p.id and t.status = 'done')
    ) order by p.id desc)
    from groupflow_private.projects p join groupflow_private.members m on m.project_id = p.id
    where m.user_id = uid
  ), '[]'::jsonb);
end;
$$;

create function public.gf_project(pid bigint) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  return groupflow_private.project_data(pid, groupflow_private.require_user());
end;
$$;

create function public.gf_create_project(project_name text, project_description text, project_deadline date) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := groupflow_private.require_user(); pid bigint;
begin
  if project_name is null or char_length(btrim(project_name)) not between 1 and 100 or
     project_description is null or char_length(project_description) > 1000 then
    raise exception 'Please check the project details.';
  end if;
  if (select count(*) from groupflow_private.members where user_id = uid) >= 100 then
    raise exception 'Project limit reached.';
  end if;
  insert into groupflow_private.projects(name, description, deadline)
    values (btrim(project_name), btrim(project_description), project_deadline) returning id into pid;
  insert into groupflow_private.members(project_id, user_id) values (pid, uid);
  return groupflow_private.project_data(pid, uid);
end;
$$;

create function public.gf_join(code text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := groupflow_private.require_user(); pid bigint;
begin
  if code is null or code !~ '^[a-f0-9]{32}$' then raise exception 'Enter a valid invite code.'; end if;
  select id into pid from groupflow_private.projects where invite = code;
  if pid is null then raise exception 'Invite code not found.'; end if;
  if (select count(*) from groupflow_private.members where user_id = uid) >= 100 and
     not exists (select 1 from groupflow_private.members where project_id = pid and user_id = uid) then
    raise exception 'Project limit reached.';
  end if;
  insert into groupflow_private.members(project_id, user_id) values (pid, uid) on conflict do nothing;
  return groupflow_private.project_data(pid, uid);
end;
$$;

create function public.gf_add_task(pid bigint, task_title text, assignee uuid, task_due date) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := groupflow_private.require_user();
begin
  perform groupflow_private.require_member(pid, uid);
  if task_title is null or char_length(btrim(task_title)) not between 1 and 160 then raise exception 'Enter a task name.'; end if;
  if assignee is not null then perform groupflow_private.require_member(pid, assignee); end if;
  if (select count(*) from groupflow_private.tasks where project_id = pid) >= 1000 then raise exception 'Task limit reached.'; end if;
  insert into groupflow_private.tasks(project_id, title, assignee_id, due) values (pid, btrim(task_title), assignee, task_due);
  return groupflow_private.project_data(pid, uid);
end;
$$;

create function public.gf_update_task(pid bigint, tid bigint, task_title text, assignee uuid, task_due date, task_status text, note text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := groupflow_private.require_user();
begin
  perform groupflow_private.require_member(pid, uid);
  if task_title is null or char_length(btrim(task_title)) not between 1 and 160 or
     task_status is null or task_status not in ('todo', 'doing', 'done') or
     note is null or char_length(note) > 2000 then raise exception 'Please check the task details.'; end if;
  if assignee is not null then perform groupflow_private.require_member(pid, assignee); end if;
  update groupflow_private.tasks set
    title = btrim(task_title), assignee_id = assignee, due = task_due, status = task_status,
    contribution = btrim(note),
    completed_by = case when task_status = 'done' then case when status = 'done' then completed_by else uid end else null end,
    completed_at = case when task_status = 'done' then case when status = 'done' then completed_at else now() end else null end
    where id = tid and project_id = pid;
  if not found then raise exception 'Task not found.'; end if;
  return groupflow_private.project_data(pid, uid);
end;
$$;

revoke all on all functions in schema groupflow_private from public, anon, authenticated;
revoke all on function public.gf_projects() from public, anon;
revoke all on function public.gf_project(bigint) from public, anon;
revoke all on function public.gf_create_project(text, text, date) from public, anon;
revoke all on function public.gf_join(text) from public, anon;
revoke all on function public.gf_add_task(bigint, text, uuid, date) from public, anon;
revoke all on function public.gf_update_task(bigint, bigint, text, uuid, date, text, text) from public, anon;
grant execute on function public.gf_projects(), public.gf_project(bigint),
  public.gf_create_project(text, text, date), public.gf_join(text),
  public.gf_add_task(bigint, text, uuid, date), public.gf_update_task(bigint, bigint, text, uuid, date, text, text)
  to authenticated;
