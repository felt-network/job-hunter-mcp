import { chmodSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sameHours } from './rules.ts'

export const homeDir = (): string => process.env.JOB_HUNTER_HOME || join(homedir(), '.job-hunter')
export function homeAt(given: string): string {
  const at = given.replace(/^\$\{HOME\}/, () => homedir())
  if (at.includes('${')) throw new Error(`The app that started job-hunter-mcp didn't fill in where your hunt is kept: ${given}. Choose a folder in its settings.`)
  return at
}

export const MIGRATIONS: (string | ((db: DatabaseSync) => void))[] = [`
create table jobs (
  id integer primary key, company text not null, company_key text not null, role text not null, url text, posting_key text,
  source text, place text, remote integer, pay_min integer, pay_max integer, pay_currency text, pay_per text,
  stage text not null, fit integer, fit_why text, description text, added_at text not null, applied_at text, proof text, last_at text not null
) strict;
create index jobs_company on jobs(company_key);
create unique index jobs_posting on jobs(posting_key) where posting_key is not null;
create index jobs_stage on jobs(stage);
create table events (
  id integer primary key, job_id integer references jobs(id) on delete cascade, at text not null, logged_at text not null,
  kind text not null, text text not null, who text not null, person text, needs_reply integer not null default 0, answered_at text, source_ref text
) strict;
create index events_job on events(job_id, at);
create index events_at on events(logged_at);
create table asks (
  id integer primary key, question text not null, why text not null, choices text, asked_at text not null, answer text, answered_at text, dropped_at text
) strict;
create table ask_jobs (ask_id integer not null references asks(id) on delete cascade, job_id integer not null references jobs(id) on delete cascade, primary key (ask_id, job_id)) strict;
create table answers (
  id integer primary key, question text not null, answer text not null, said_by text not null, said_at text not null, private integer not null default 0
) strict;
create table meetings (
  id integer primary key, uid text not null unique, job_id integer references jobs(id) on delete set null, title text not null, kind text not null,
  starts text not null, ends text not null, link text, with_whom text, prep text, alerts text not null, state text not null, made_at text not null,
  cal_state text not null, cal_ref text, cal_error text, outcome text
) strict;
create index meetings_starts on meetings(starts);
create table holds (
  id integer primary key, job_id integer references jobs(id) on delete cascade, person text not null, starts text not null, ends text not null, made_at text not null, state text not null
) strict;
create table busy (cal text not null, uid text not null, starts text not null, ends text not null, title text not null, all_day integer not null default 0, primary key (cal, uid, starts)) strict;
create table boards (ats text not null, board text not null, company text, added_at text not null, read_at text, jobs_seen integer, error text, primary key (ats, board)) strict;
create table seen (posting_key text primary key, first_seen text not null) strict;
create table settings (key text primary key, value text not null) strict;
`, `
alter table asks add column kind text not null default 'question';
alter table asks add column to_whom text;
alter table asks add column draft text;
update asks set kind = 'apply' where choices = '["Apply","Skip"]';
update asks set kind = 'sent_unasked' where choices = '["That''s fine","Always ask me first"]';
`, (db) => {
  const row = db.prepare('select value from settings where key = ?').get('rules') as { value: string } | undefined
  if (!row) return
  const { meet_from, meet_until, meet_days, ...rules } = JSON.parse(row.value)
  db.prepare('update settings set value = ? where key = ?').run(JSON.stringify({ ...rules, hours: sameHours(meet_days, meet_from, meet_until) }), 'rules')
}, `
alter table jobs rename column fit to score;
alter table jobs add column fit text;
update jobs set fit = case when score >= 85 then 'strong' when score >= 70 then 'good' else 'stretch' end where score is not null;
alter table jobs drop column score;
`, `
create table pages (id integer primary key, company text not null, url text not null unique, added_at text not null, looked_at text) strict;
`, `
alter table jobs rename column pay_min to low;
alter table jobs rename column pay_max to high;
alter table jobs add column pay_min real;
alter table jobs add column pay_max real;
update jobs set pay_min = low, pay_max = high;
alter table jobs drop column low;
alter table jobs drop column high;
`, `
alter table jobs add column posted text;
alter table seen add column posted text;
`, `
create table tasks (
  id integer primary key, job_id integer not null references jobs(id) on delete cascade, what text not null, due text, minutes integer, link text,
  made_at text not null, done_at text, dropped_at text
) strict;
`, `
update jobs set last_at = coalesce((select max(at) from events e where e.job_id = jobs.id and e.kind not in ('saved', 'note')), (select max(at) from events e where e.job_id = jobs.id), added_at);
`, `
alter table meetings add column asked text;
`, `
alter table jobs add column needs text;
`, `
alter table jobs add column hear_by text;
`, `
alter table tasks add column notes text;
`, `
alter table tasks add column own text;
alter table meetings add column own text;
`, `
alter table meetings add column by_hand text;
`, `
alter table jobs add column told text;
`, `
alter table seen add column open integer not null default 0;
`, `
alter table answers add column about text;
`, `
alter table jobs add column notes text;
alter table jobs add column own text;
`, `
create table site_posts (url text primary key, host text not null, listing text not null) strict;
`, `
alter table answers add column note text;
`, `
alter table meetings add column not_confirmed text;
`, `
alter table holds add column loose integer not null default 0;
`, `
alter table seen add column why text;
alter table seen add column passed_at text;
`, `
alter table jobs add column hand_over text;
`, `
alter table seen add column url text;
`, `
alter table asks add column stops integer not null default 0;
`, `
alter table meetings add column travel integer;
`, `
alter table jobs add column offer text;
`, `
alter table jobs add column by_text text;
`, `
alter table asks add column first text;
alter table asks add column first_by text;
`, `
alter table seen add column same text;
alter table seen add column spots text;
`, `
alter table jobs add column wait_until text;
alter table jobs add column wait_why text;
`, `
alter table jobs add column wait_since text;
alter table jobs add column wait_count integer not null default 0;
`, `
alter table asks add column on_form text;
`]

export type Db = DatabaseSync

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec('pragma busy_timeout = 5000; pragma foreign_keys = on;')
  if (path !== ':memory:') { db.exec('pragma journal_mode = wal'); chmodSync(path, 0o600) }
  db.exec('begin immediate')
  try {
    const at = (db.prepare('pragma user_version').get() as { user_version: number }).user_version
    if (at > MIGRATIONS.length) throw new Error(`This data was written by a newer job-hunter-mcp (data version ${at}, this one knows ${MIGRATIONS.length}). Update job-hunter-mcp.`)
    for (const m of MIGRATIONS.slice(at)) { if (typeof m === 'string') db.exec(m); else m(db) }
    db.exec(`pragma user_version = ${MIGRATIONS.length}`)
    db.exec('commit')
  }
  catch (e) { db.exec('rollback'); throw e }
  return db
}

export function inTx<T>(db: Db, run: () => T): T {
  db.exec('begin immediate')
  try { const out = run(); db.exec('commit'); return out }
  catch (e) { db.exec('rollback'); throw e }
}
