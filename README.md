# alain fauquex · personal site

A static site for GitHub Pages. It has no build step and no dependencies. Plain HTML, CSS and JS.

```
index.html                     homepage (about, research, projects, publications, experience) with a short playground column
playground/index.html          the playground page: Swiss Flight Simulator on top, then everything else and the Menagerie of pets
playground/swiss-preview.html  Swiss Flight Simulator (Switzerland from swisstopo data)
assets/style.css               homepage styles (light/dark)
assets/toy.css                 shared look of the playground pages
assets/site.js                 theme toggle, nav highlighting, email link
assets/julia-day.js            date-seeded Julia-set parameters (shared)
assets/previews.js             generated previews for the Julia and stereogram tiles
assets/ambient.js              calm generated music + mute button (cats, fish, chickens); cinema mode goes fullscreen
assets/thumbs/                 screenshots used as playground thumbnails (worm.jpg: headless capture of worm.html?thumb&theme=dark at 1600x900, scale 2, right 1000x562 px cropped)
assets/salemi-mouse.svg        Salemi group logo (stereogram default)
playground/flight.html         flight sim: Pilatus aircraft + helicopter, fuel, airports, high scores (Supabase)
playground/drive.html          driving sim: DB9-style GT, endless low-poly countryside (fixed seed 7), multiplayer via Supabase realtime broadcast
playground/worm.html           C. elegans connectome: worm brain simulator, with the activity map and a connectivity (weight) matrix
playground/aquarium.html       perch in a mangrove creek
playground/chickens.html       back-garden chickens
playground/cats.html           six cats at home
playground/julia.html          Julia set of the day, with an endless dive
playground/stereogram.html     stereogram generator
playground/toolbox.html        quantum device toolbox: CPW, resonator fit, transmon, JJ, photon number, superconductors, nanofabricated lumped elements, dew point, units (incl. RF power), inch threads
playground/maze3d.html         first-person maze screensaver (not linked from the homepage)
```

## Publish on GitHub Pages

1. Create a **public** repository named exactly `fauquexa.github.io`.
2. Push these files to its `main` branch:
   ```
   git init
   git add .
   git commit -m "Personal site"
   git branch -M main
   git remote add origin https://github.com/fauquexa/fauquexa.github.io.git
   git push -u origin main
   ```
3. On GitHub, open **Settings → Pages**. Set **Source** to *Deploy from a branch*, then pick `main` and `/ (root)`.
4. After a minute the site is live at `https://fauquexa.github.io`.

## Preview locally

```
python -m http.server 8000
```
Then open http://localhost:8000.

## Optional

- **CV PDF.** Add `assets/cv.pdf` and link it from the sidebar in `index.html`. Remove your phone number before publishing it.
- **Custom domain.** Add a `CNAME` file containing the domain, then set DNS as GitHub describes.

## High scores

The flight sim's leaderboard lives in a free Supabase project (`flight-scores`). The page only uses the public
(publishable) key. Row-level security allows visitors to read scores and add new ones, but not to edit or delete them.
To remove a score, use the Supabase dashboard → SQL editor: `delete from public.scores where id = …;`

When you change a file in `assets/`, bump the `?v=` tag on its links (all pages) so browsers fetch the new version.

## Recommendations box

The box at the end of "Games for lab breaks" writes into a `recommendations` table in the same Supabase
project. Visitors can only add rows; nobody can read them back through the site. Create the table once in
Supabase → SQL editor:

```sql
create table public.recommendations (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text check (char_length(name) <= 40),
  message text not null check (char_length(message) between 1 and 1000),
  page text check (char_length(page) <= 40)
);
alter table public.recommendations enable row level security;
create policy "visitors can send recommendations" on public.recommendations
  for insert to anon with check (true);
grant insert on public.recommendations to anon;   -- this project does not grant new tables to anon by default
```

**Email on each new recommendation** (set up 25 Nov 2026): a trigger calls Resend through `pg_net`. The Resend
account belongs to the Berkeley address (Resend's test sender only delivers to the account's own address). The
API key lives in the Supabase vault as `resend_api_key`; the function skips the email if the key is missing.
Function `public.email_new_recommendation()`, trigger `recommendation_email`. To see whether emails went out:
`select status_code, content, created from net._http_response order by created desc;`. To stop the emails:
`drop trigger recommendation_email on public.recommendations;`.

To read them: Supabase dashboard → Table editor → `recommendations` (or `select * from recommendations
order by created_at desc;` in the SQL editor). To delete one: `delete from public.recommendations where id = …;`

## Driving game best times

Solo and multiplayer races in `playground/drive.html` post finishing times to a `drive_times` table in the same
Supabase project and show the top 5 per race type (`s5`, `s15` street; `o5`, `o15` off-road). Visitors can add
and read times, never change or delete them. Create the table once in Supabase → SQL editor:

```sql
create table public.drive_times (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  race text not null check (race in ('s5', 's15', 'o5', 'o15')),
  name text not null check (char_length(name) between 1 and 20),
  ms integer not null check (ms between 40000 and 3600000)
);
alter table public.drive_times enable row level security;
create policy "anyone can read drive times" on public.drive_times for select to anon using (true);
create policy "anyone can add a drive time" on public.drive_times for insert to anon with check (true);
grant select, insert on public.drive_times to anon;
create index drive_times_board on public.drive_times (race, ms);
```

To remove a bogus time: `delete from public.drive_times where id = …;`. Add `?dev` to the game's URL to test
multiplayer on a private channel.

## Swiss flight: visits

`playground/swiss-preview.html` asks for a username before the menu. Players see each other and chat over the realtime
channels of the same Supabase project (nothing of that is stored); each username and the time of joining goes into the
table `swiss_visits`. Visitors can only add a name: they cannot read, change or delete the list, and the time is set by
the server. Create it once in Supabase → SQL editor:

```sql
create table public.swiss_visits (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 20)
);
alter table public.swiss_visits enable row level security;
revoke all on public.swiss_visits from anon, authenticated;
grant insert (name) on public.swiss_visits to anon;
create policy "anyone can add a visit" on public.swiss_visits for insert to anon with check (true);

-- time played: the page reports it every minute under the random id of its own visit
alter table public.swiss_visits
  add column played interval not null default interval '0',
  add column visit uuid unique;
grant insert (name, visit) on public.swiss_visits to anon;
create function public.swiss_played(v uuid, s integer) returns void
language sql security definer set search_path = '' as $$
  update public.swiss_visits
  set played = date_trunc('second', least(greatest(played, make_interval(secs => s)), now() - created_at))
  where visit = v and created_at > now() - interval '2 days';
$$;
revoke all on function public.swiss_played(uuid, integer) from public, anon, authenticated;
grant execute on function public.swiss_played(uuid, integer) to anon;
```

To read it: Table editor → `swiss_visits`, or per day:
`select date(created_at at time zone 'Europe/Zurich') as day, count(*) as visits, count(distinct name) as names, sum(played) as played from public.swiss_visits group by 1 order by 1 desc;`
Local pages and `?dev` use a separate test channel and write no visits.

## Manville Secret Santa

`manville/index.html` is a stand-alone page (nothing links to it, and it links nowhere). People sign up with their
name, room and email; the page keeps a private token so they can see their match later on the same device, or via
`manville/?k=<token>`. The page can only call the three `santa_*` functions below; nobody can read the list through
the site. To draw, run `select santa_draw();` in the SQL editor (one loop, nobody draws themselves, roommates kept
apart). To redo it: `delete from santa_pairs;`. Create everything once in Supabase → SQL editor:

```sql

create table public.santa_people (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 60),
  room text not null check (char_length(room) between 1 and 12),
  email text not null check (char_length(email) <= 120 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  likes text check (char_length(likes) <= 300),
  token uuid not null default gen_random_uuid() unique
);
create unique index santa_people_email on public.santa_people (lower(email));
alter table public.santa_people enable row level security;   -- no policies: no direct access from the site

create table public.santa_pairs (
  giver bigint primary key references public.santa_people (id) on delete cascade,
  receiver bigint not null unique references public.santa_people (id) on delete cascade,
  emailed_at timestamptz
);
alter table public.santa_pairs enable row level security;

create function public.santa_join(p_name text, p_room text, p_email text, p_likes text default null)
returns json language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if exists (select 1 from santa_pairs) then return json_build_object('error', 'closed'); end if;
  if exists (select 1 from santa_people where lower(email) = lower(trim(p_email))) then
    return json_build_object('error', 'duplicate');
  end if;
  if (select count(*) from santa_people) >= 150 then return json_build_object('error', 'full'); end if;
  insert into santa_people (name, room, email, likes)
  values (trim(p_name), upper(trim(p_room)), lower(trim(p_email)), nullif(trim(p_likes), ''))
  returning token into t;
  return json_build_object('token', t);
end $$;

create function public.santa_leave(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from santa_pairs) then return json_build_object('error', 'closed'); end if;
  delete from santa_people where token = p_token;
  return json_build_object('ok', found);
end $$;

create function public.santa_status(p_token uuid default null)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'count', (select count(*) from santa_people),
    'drawn', exists (select 1 from santa_pairs),
    'me', (select json_build_object('name', name) from santa_people where token = p_token),
    'match', (select json_build_object('name', r.name, 'room', r.room, 'likes', r.likes)
              from santa_people g join santa_pairs p on p.giver = g.id join santa_people r on r.id = p.receiver
              where g.token = p_token)
  );
$$;

create function public.santa_draw()
returns text language plpgsql security definer set search_path = public as $$
declare ids bigint[]; rooms text[]; n int; ok boolean; tries int := 0;
begin
  if exists (select 1 from santa_pairs) then
    raise exception 'Already drawn. To draw again: delete from santa_pairs;';
  end if;
  loop
    select array_agg(id order by r), array_agg(room order by r) into ids, rooms
    from (select id, room, random() as r from santa_people) s;
    n := coalesce(array_length(ids, 1), 0);
    if n < 3 then raise exception 'Need at least 3 people, have %', n; end if;
    ok := true;
    for i in 1..n loop
      if rooms[i] = rooms[i % n + 1] then ok := false; exit; end if;
    end loop;
    tries := tries + 1;
    exit when ok or tries >= 500;
  end loop;
  insert into santa_pairs (giver, receiver) select ids[i], ids[i % n + 1] from generate_series(1, n) as i;
  return format('Paired %s people.%s', n, case when ok then '' else ' Some roommates could not be kept apart.' end);
end $$;

revoke all on function public.santa_draw() from public, anon, authenticated;
revoke all on function public.santa_join(text, text, text, text) from public;
revoke all on function public.santa_leave(uuid) from public;
revoke all on function public.santa_status(uuid) from public;
grant execute on function public.santa_join(text, text, text, text) to anon;
grant execute on function public.santa_leave(uuid) to anon;
grant execute on function public.santa_status(uuid) to anon;
```
