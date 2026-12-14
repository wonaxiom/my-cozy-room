-- =============================================================
-- supabase/schema.sql — 데이터베이스 구조 백업 (Supabase, public 스키마)
-- 2026-12-13에 서버에서 그대로 뽑아 정리한 것입니다.
-- 데이터베이스를 바꾸면 이 파일도 함께 고칩니다. (GUIDE.md › 저장과 동기화 규칙)
--
-- 순서: 표 → 색인 → 함수 → 트리거 → 행 규칙(RLS) → 권한 → 실시간 알림
-- 새 프로젝트에 되살릴 때는 이 파일을 위에서부터 한 번에 실행합니다.
-- =============================================================


-- -------------------------------------------------------------
-- 표
-- -------------------------------------------------------------

-- 업데이트 공지 (매일 예약 작업이 올림, publish_at 이후에 보임)
create table if not exists public.announcements (
  id bigserial not null,
  day date not null,
  title text default '업데이트 소식'::text not null,
  sections jsonb not null,
  publish_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null,
  constraint announcements_day_key UNIQUE (day),
  constraint announcements_pkey PRIMARY KEY (id)
);
alter table public.announcements enable row level security;

-- 출석: 받은 보상 (5·10·15·20개, 개근)
create table if not exists public.attendance_claims (
  user_id uuid not null,
  month date not null,
  kind text not null,
  amount integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  constraint attendance_claims_pkey PRIMARY KEY (user_id, month, kind),
  constraint attendance_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint attendance_claims_kind_check CHECK ((kind = ANY (ARRAY['d5'::text, 'd10'::text, 'd15'::text, 'd20'::text, 'perfect'::text])))
);
alter table public.attendance_claims enable row level security;

-- 출석 상점에서 산 것
create table if not exists public.attendance_purchases (
  user_id uuid not null,
  item text not null,
  cost integer not null,
  created_at timestamp with time zone default now() not null,
  constraint attendance_purchases_pkey PRIMARY KEY (user_id, item),
  constraint attendance_purchases_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
alter table public.attendance_purchases enable row level security;

-- 출석 도장 (bought: 결석 도장을 코인으로 산 것)
create table if not exists public.attendance_stamps (
  user_id uuid not null,
  day date not null,
  bought boolean default false not null,
  cost integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  constraint attendance_stamps_pkey PRIMARY KEY (user_id, day),
  constraint attendance_stamps_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
alter table public.attendance_stamps enable row level security;

-- 카페 일일 1위 보상 (하루·난이도마다 한 번)
create table if not exists public.cafe_rank_rewards (
  day date not null,
  mode text not null,
  user_id uuid not null,
  amount integer not null,
  created_at timestamp with time zone default now() not null,
  constraint cafe_rank_rewards_pkey PRIMARY KEY (day, mode),
  constraint cafe_rank_rewards_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint cafe_rank_rewards_mode_check CHECK ((mode = ANY (ARRAY['normal'::text, 'hard'::text])))
);
alter table public.cafe_rank_rewards enable row level security;

-- 카페 일일 랭킹 (한 사람이 하루·난이도마다 한 줄)
create table if not exists public.cafe_scores (
  user_id uuid not null,
  day date default ((now() AT TIME ZONE 'Asia/Seoul'::text))::date not null,
  mode text not null,
  name text not null,
  score integer not null,
  updated_at timestamp with time zone default now() not null,
  constraint cafe_scores_pkey PRIMARY KEY (user_id, day, mode),
  constraint cafe_scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint cafe_scores_mode_check CHECK ((mode = ANY (ARRAY['normal'::text, 'hard'::text]))),
  constraint cafe_scores_name_check CHECK ((name ~ '^[A-Z]{3}$'::text)),
  constraint cafe_scores_score_check CHECK (((score >= 1) AND (score <= 1000)))
);
alter table public.cafe_scores enable row level security;

-- 개발 요청 (익명, 주인만 읽음)
create table if not exists public.dev_requests (
  id bigint generated always as identity not null,
  body text not null,
  created_at timestamp with time zone default now() not null,
  seen boolean default false not null,
  done boolean default false not null,
  constraint dev_requests_pkey PRIMARY KEY (id),
  constraint dev_requests_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 1000)))
);
alter table public.dev_requests enable row level security;

-- 친구 (pending: 요청, accepted: 친구)
create table if not exists public.friendships (
  id bigint generated always as identity not null,
  from_id uuid not null,
  to_id uuid not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  constraint friendships_pkey PRIMARY KEY (id),
  constraint friendships_from_id_fkey FOREIGN KEY (from_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint friendships_to_id_fkey FOREIGN KEY (to_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint friendships_check CHECK ((from_id <> to_id)),
  constraint friendships_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text])))
);
alter table public.friendships enable row level security;

-- 게임 저장 (계정마다 한 줄, 내용은 save.js의 저장 데이터 그대로)
create table if not exists public.game_saves (
  user_id uuid not null,
  data jsonb not null,
  updated_at timestamp with time zone default now() not null,
  constraint game_saves_pkey PRIMARY KEY (user_id),
  constraint game_saves_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
alter table public.game_saves enable row level security;

-- 선물 (우편함에서 받기를 누르면 claimed)
create table if not exists public.gifts (
  id bigint generated always as identity not null,
  from_id uuid not null,
  to_id uuid not null,
  kind text not null,
  item_id text,
  amount integer default 0 not null,
  claimed boolean default false not null,
  created_at timestamp with time zone default now() not null,
  constraint gifts_pkey PRIMARY KEY (id),
  constraint gifts_from_id_fkey FOREIGN KEY (from_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint gifts_to_id_fkey FOREIGN KEY (to_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint gifts_amount_check CHECK (((amount >= 0) AND (amount <= 1000))),
  constraint gifts_check CHECK ((((kind = 'coins'::text) AND (amount > 0) AND (item_id IS NULL)) OR ((kind = 'item'::text) AND (item_id IS NOT NULL)))),
  constraint gifts_item_id_check CHECK (((item_id IS NULL) OR (char_length(item_id) <= 40))),
  constraint gifts_kind_check CHECK ((kind = ANY (ARRAY['coins'::text, 'item'::text])))
);
alter table public.gifts enable row level security;

-- 방명록 (쓴 사람과 방 주인만 봄)
create table if not exists public.guestbook (
  id bigint generated always as identity not null,
  owner_id uuid not null,
  author_id uuid not null,
  body text not null,
  seen boolean default false not null,
  created_at timestamp with time zone default now() not null,
  constraint guestbook_pkey PRIMARY KEY (id),
  constraint guestbook_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint guestbook_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint guestbook_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 200)))
);
alter table public.guestbook enable row level security;

-- 하트 (친구 방에 하루 한 번)
create table if not exists public.hearts (
  giver_id uuid not null,
  owner_id uuid not null,
  day date default ((now() AT TIME ZONE 'Asia/Seoul'::text))::date not null,
  claimed boolean default false not null,
  created_at timestamp with time zone default now() not null,
  constraint hearts_pkey PRIMARY KEY (giver_id, owner_id, day),
  constraint hearts_giver_id_fkey FOREIGN KEY (giver_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint hearts_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
alter table public.hearts enable row level security;

-- 대화
create table if not exists public.messages (
  id bigint generated always as identity not null,
  sender_id uuid not null,
  receiver_id uuid not null,
  body text not null,
  read_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  constraint messages_pkey PRIMARY KEY (id),
  constraint messages_receiver_id_fkey FOREIGN KEY (receiver_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint messages_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 500)))
);
alter table public.messages enable row level security;

-- 프로필 (이름, 고유번호)
create table if not exists public.profiles (
  user_id uuid not null,
  friend_code text not null,
  display_name text default ''::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  constraint profiles_friend_code_key UNIQUE (friend_code),
  constraint profiles_pkey PRIMARY KEY (user_id),
  constraint profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint friend_code_format CHECK ((friend_code ~ '^[A-HJ-NP-Z2-9]{8}$'::text))
);
alter table public.profiles enable row level security;

-- 지금 쓰는 기기 (한 계정은 한 기기에서만, 마지막으로 접속한 기기가 이어받음)
create table if not exists public.play_sessions (
  user_id uuid not null,
  session_id text not null,
  device text default ''::text not null,
  started_at timestamp with time zone default now() not null,
  constraint play_sessions_pkey PRIMARY KEY (user_id),
  constraint play_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint play_sessions_session_id_check CHECK (((char_length(session_id) >= 8) AND (char_length(session_id) <= 64))),
  constraint play_sessions_device_check CHECK ((char_length(device) <= 40))
);
alter table public.play_sessions enable row level security;
alter table public.play_sessions replica identity full;

-- 친구에게 보여 주는 방 모습
create table if not exists public.room_snapshots (
  user_id uuid not null,
  data jsonb default '{}'::jsonb not null,
  updated_at timestamp with time zone default now() not null,
  constraint room_snapshots_pkey PRIMARY KEY (user_id),
  constraint room_snapshots_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
alter table public.room_snapshots enable row level security;


-- -------------------------------------------------------------
-- 색인
-- -------------------------------------------------------------

CREATE INDEX IF NOT EXISTS cafe_scores_board ON public.cafe_scores USING btree (day, mode, score DESC, updated_at);
CREATE INDEX IF NOT EXISTS friendships_from ON public.friendships USING btree (from_id);
CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair ON public.friendships USING btree (LEAST(from_id, to_id), GREATEST(from_id, to_id));
CREATE INDEX IF NOT EXISTS friendships_to ON public.friendships USING btree (to_id);
CREATE INDEX IF NOT EXISTS gifts_to ON public.gifts USING btree (to_id, claimed);
CREATE INDEX IF NOT EXISTS guestbook_author ON public.guestbook USING btree (author_id);
CREATE INDEX IF NOT EXISTS guestbook_owner ON public.guestbook USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS hearts_owner ON public.hearts USING btree (owner_id, claimed);
CREATE INDEX IF NOT EXISTS messages_pair ON public.messages USING btree (sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS messages_receiver ON public.messages USING btree (receiver_id, read_at);


-- -------------------------------------------------------------
-- 함수
-- -------------------------------------------------------------

-- 친구인지 확인 (행 규칙에서 씀)
CREATE OR REPLACE FUNCTION public.is_friend(other uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.from_id = (select auth.uid()) and f.to_id = other)
        or (f.to_id = (select auth.uid()) and f.from_id = other))
  );
$function$;

-- 프로필 만들기 (고유번호 8자리), 이름 바꾸기
CREATE OR REPLACE FUNCTION public.ensure_profile(p_name text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  code text;
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  select p.friend_code into code from public.profiles p where p.user_id = uid;

  if code is null then
    loop
      code := '';
      for i in 1..8 loop
        code := code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
      end loop;
      begin
        insert into public.profiles (user_id, friend_code, display_name)
        values (uid, code, coalesce(left(p_name, 20), ''));
        exit;
      exception when unique_violation then
        -- 같은 번호가 이미 있거나, 동시에 프로필이 만들어진 경우
        select p.friend_code into code from public.profiles p where p.user_id = uid;
        if code is not null then
          exit;
        end if;
      end;
    end loop;
  elsif p_name is not null then
    update public.profiles
      set display_name = left(p_name, 20), updated_at = now()
      where user_id = uid;
  end if;

  return code;
end;
$function$;

-- 고유번호로 친구 찾기
CREATE OR REPLACE FUNCTION public.find_profile(p_code text)
 RETURNS TABLE(user_id uuid, display_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.user_id, p.display_name
  from public.profiles p
  where p.friend_code = upper(replace(trim(p_code), '-', ''));
$function$;

-- 출석: 이번 달 상태
CREATE OR REPLACE FUNCTION public.attendance_state_of(uid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with t as (select (now() at time zone 'Asia/Seoul')::date as today),
  m as (select today, date_trunc('month', today)::date as month from t)
  select jsonb_build_object(
    'today', m.today,
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', extract(day from s.day)::int, 'b', s.bought) order by s.day)
                      from public.attendance_stamps s
                      where s.user_id = uid and s.day >= m.month and s.day < (m.month + interval '1 month')::date), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(c.kind) from public.attendance_claims c where c.user_id = uid and c.month = m.month), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_char(c.month, 'YYYY-MM') || ':' || c.kind) from public.attendance_claims c
                       where c.user_id = uid and c.kind in ('d20', 'perfect')), '[]'::jsonb),
    'points', (select count(*)::int from public.attendance_stamps s where s.user_id = uid and not s.bought)
              - (select coalesce(sum(p.cost), 0)::int from public.attendance_purchases p where p.user_id = uid),
    'owned', coalesce((select jsonb_agg(p.item order by p.created_at) from public.attendance_purchases p where p.user_id = uid), '[]'::jsonb)
  )
  from m;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return public.attendance_state_of(auth.uid());
end;
$function$;

-- 출석: 도장 개수에 따른 보상 넣기
CREATE OR REPLACE FUNCTION public.attendance_claim_of(uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  mon date := date_trunc('month', today)::date;
  total int;
  real int;
  got jsonb;
begin
  select count(*)::int, count(*) filter (where not s.bought)::int into total, real
  from public.attendance_stamps s
  where s.user_id = uid and s.day >= mon and s.day < (mon + interval '1 month')::date;

  with ins as (
    insert into public.attendance_claims as c (user_id, month, kind, amount)
    select uid, mon, v.kind, v.amount
    from (values ('d5', 5, 30, false), ('d10', 10, 50, false), ('d15', 15, 80, false),
                 ('d20', 20, 0, false), ('perfect', 23, 0, true)) as v(kind, need, amount, real_only)
    where (case when v.real_only then real else total end) >= v.need
    on conflict do nothing
    returning c.kind, c.amount
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', ins.kind, 'amount', ins.amount)), '[]'::jsonb) into got from ins;
  return got;
end;
$function$;

-- 출석: 오늘 도장 찍기
CREATE OR REPLACE FUNCTION public.attendance_stamp()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  isnew boolean := false;
  got jsonb := '[]'::jsonb;
begin
  if uid is null then raise exception 'login required'; end if;
  perform pg_advisory_xact_lock(hashtext('attendance:' || uid::text));
  insert into public.attendance_stamps (user_id, day) values (uid, today)
  on conflict do nothing
  returning true into isnew;
  isnew := coalesce(isnew, false);
  got := public.attendance_claim_of(uid);
  return public.attendance_state_of(uid)
    || jsonb_build_object('stamped', isnew, 'daily', case when isnew then 10 else 0 end, 'rewards', got);
end;
$function$;

-- 출석: 결석 도장 사기 (한 달 5개까지, 500코인부터 100씩 오름)
CREATE OR REPLACE FUNCTION public.attendance_buy(p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  mon date := date_trunc('month', today)::date;
  n int;
  price int;
  ok boolean := false;
  got jsonb;
begin
  if uid is null then raise exception 'login required'; end if;
  if p_day is null or p_day < mon or p_day >= today then raise exception 'bad day'; end if;
  perform pg_advisory_xact_lock(hashtext('attendance:' || uid::text));
  select count(*)::int into n from public.attendance_stamps s
  where s.user_id = uid and s.bought and s.day >= mon and s.day < (mon + interval '1 month')::date;
  if n >= 5 then raise exception 'limit'; end if;
  price := 500 + 100 * n;
  insert into public.attendance_stamps (user_id, day, bought, cost) values (uid, p_day, true, price)
  on conflict do nothing
  returning true into ok;
  if not coalesce(ok, false) then raise exception 'already'; end if;
  got := public.attendance_claim_of(uid);
  return public.attendance_state_of(uid) || jsonb_build_object('cost', price, 'rewards', got);
end;
$function$;

-- 출석 상점 (도장 포인트로 사기)
CREATE OR REPLACE FUNCTION public.attendance_shop_buy(p_item text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  price int;
  left_points int;
begin
  if uid is null then raise exception 'login required'; end if;
  select v.price into price from (values ('cabin', 80)) as v(item, price) where v.item = p_item;
  if price is null then raise exception 'bad item'; end if;
  perform pg_advisory_xact_lock(hashtext('attendance:' || uid::text));
  if exists (select 1 from public.attendance_purchases p where p.user_id = uid and p.item = p_item) then
    raise exception 'already';
  end if;
  left_points := (public.attendance_state_of(uid) ->> 'points')::int;
  if left_points < price then raise exception 'points'; end if;
  insert into public.attendance_purchases (user_id, item, cost) values (uid, p_item, price);
  return public.attendance_state_of(uid) || jsonb_build_object('cost', price, 'item', p_item);
end;
$function$;

-- 카페 랭킹 보기
CREATE OR REPLACE FUNCTION public.cafe_ranking(p_mode text, p_day date DEFAULT NULL::date, p_limit integer DEFAULT 10)
 RETURNS TABLE(rank integer, name text, score integer, mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with ranked as (
    select (row_number() over (order by s.score desc, s.updated_at asc))::int as rank,
      s.name, s.score, s.user_id = auth.uid() as mine
    from public.cafe_scores s
    where s.day = coalesce(p_day, (now() at time zone 'Asia/Seoul')::date) and s.mode = p_mode
  )
  select r.rank, r.name, r.score, r.mine from ranked r
  where auth.uid() is not null and (r.rank <= least(greatest(p_limit, 1), 50) or r.mine)
  order by r.rank;
$function$;

-- 카페 점수 올리기
CREATE OR REPLACE FUNCTION public.submit_cafe_score(p_mode text, p_name text, p_score integer)
 RETURNS TABLE(updated boolean, best integer, rank integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  n text := upper(trim(p_name));
  changed boolean := false;
  cur public.cafe_scores;
begin
  if uid is null then raise exception 'login required'; end if;
  if p_mode not in ('normal', 'hard') then raise exception 'bad mode'; end if;
  if n !~ '^[A-Z]{3}$' then raise exception 'bad name'; end if;
  if p_score is null or p_score < 1 or p_score > 1000 then raise exception 'bad score'; end if;

  insert into public.cafe_scores as s (user_id, day, mode, name, score)
  values (uid, today, p_mode, n, p_score)
  on conflict (user_id, day, mode) do update
    set name = excluded.name, score = excluded.score, updated_at = now()
    where s.score < excluded.score
  returning true into changed;

  select * into cur from public.cafe_scores s where s.user_id = uid and s.day = today and s.mode = p_mode;
  return query
    select coalesce(changed, false), cur.score,
      (select count(*)::int + 1 from public.cafe_scores o
        where o.day = today and o.mode = p_mode
          and (o.score > cur.score or (o.score = cur.score and o.updated_at < cur.updated_at)));
end;
$function$;

-- 카페 1위 보상 받기 (지난 14일)
CREATE OR REPLACE FUNCTION public.claim_cafe_rewards()
 RETURNS TABLE(day date, mode text, amount integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if uid is null then return; end if;
  return query
  insert into public.cafe_rank_rewards as r (day, mode, user_id, amount)
  select t.day, t.mode, uid, case t.mode when 'hard' then 50 else 25 end
  from (
    select distinct on (s.day, s.mode) s.day, s.mode, s.user_id
    from public.cafe_scores s
    where s.day < today and s.day >= today - 14
    order by s.day, s.mode, s.score desc, s.updated_at asc
  ) t
  where t.user_id = uid
  on conflict do nothing
  returning r.day, r.mode, r.amount;
end;
$function$;

-- 이 기기를 지금 쓰는 기기로 정함 (cloud.js의 claimSession, 2026-12-14 추가)
CREATE OR REPLACE FUNCTION public.claim_play_session(p_session text, p_device text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if p_session is null or char_length(p_session) not between 8 and 64 then raise exception 'bad session'; end if;
  insert into public.play_sessions (user_id, session_id, device, started_at)
  values (uid, p_session, left(coalesce(p_device, ''), 40), now())
  on conflict (user_id) do update
    set session_id = excluded.session_id, device = excluded.device, started_at = excluded.started_at;
end;
$function$;
revoke execute on function public.claim_play_session(text, text) from public, anon;
grant execute on function public.claim_play_session(text, text) to authenticated;

-- 트리거용: 수정 시각
CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

-- 트리거용: 선물 한도 (2026-12-13 추가)
-- 주인 계정이 아니면 하루(한국 날짜)에 코인 합계 2,000, 선물 30개까지. 주인 전용 물건은 주인만 보냄.
-- 오류 글자(gift_daily_coins 등)는 friends.js의 giftErrorText에서 안내 문구로 바꿉니다.
CREATE OR REPLACE FUNCTION public.check_gift_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  owner_id constant uuid := 'f235ee74-5e77-4233-a222-de9ee3b65e6f';
  day_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  sent_count int;
  sent_coins int;
begin
  if new.from_id = owner_id then
    return new;
  end if;
  if new.kind = 'item' and new.item_id in ('birthdayCake') then
    raise exception 'gift_item_not_allowed' using errcode = 'P0001';
  end if;
  select count(*), coalesce(sum(amount), 0) into sent_count, sent_coins
    from gifts where from_id = new.from_id and created_at >= day_start;
  if sent_count >= 30 then
    raise exception 'gift_daily_count' using errcode = 'P0001';
  end if;
  if new.kind = 'coins' and sent_coins + new.amount > 2000 then
    raise exception 'gift_daily_coins' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

-- 트리거용: 선물 시각과 받음 표시는 서버가 정함
CREATE OR REPLACE FUNCTION public.gifts_server_time()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  new.created_at := now();
  new.claimed := false;
  return new;
end;
$function$;

-- 트리거용: 하트 날짜와 받음 표시는 서버가 정함
CREATE OR REPLACE FUNCTION public.hearts_server_day()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  new.day := (now() at time zone 'Asia/Seoul')::date;
  new.created_at := now();
  new.claimed := false;
  return new;
end;
$function$;

-- 트리거용: 받은 선물·하트를 '안 받음'으로 되돌리지 못하게 (다시 받기 방지)
CREATE OR REPLACE FUNCTION public.claim_once()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if old.claimed and not new.claimed then
    raise exception 'already_claimed' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

revoke execute on function public.check_gift_limits() from public, anon, authenticated;
revoke execute on function public.gifts_server_time() from public, anon, authenticated;
revoke execute on function public.hearts_server_day() from public, anon, authenticated;
revoke execute on function public.claim_once() from public, anon, authenticated;


-- -------------------------------------------------------------
-- 트리거
-- -------------------------------------------------------------

drop trigger if exists gifts_claim_once on public.gifts;
CREATE TRIGGER gifts_claim_once BEFORE UPDATE ON public.gifts FOR EACH ROW EXECUTE FUNCTION claim_once();
drop trigger if exists gifts_limits on public.gifts;
CREATE TRIGGER gifts_limits BEFORE INSERT ON public.gifts FOR EACH ROW EXECUTE FUNCTION check_gift_limits();
drop trigger if exists gifts_server_time on public.gifts;
CREATE TRIGGER gifts_server_time BEFORE INSERT ON public.gifts FOR EACH ROW EXECUTE FUNCTION gifts_server_time();
drop trigger if exists hearts_claim_once on public.hearts;
CREATE TRIGGER hearts_claim_once BEFORE UPDATE ON public.hearts FOR EACH ROW EXECUTE FUNCTION claim_once();
drop trigger if exists hearts_server_day on public.hearts;
CREATE TRIGGER hearts_server_day BEFORE INSERT ON public.hearts FOR EACH ROW EXECUTE FUNCTION hearts_server_day();
drop trigger if exists room_snapshots_touch on public.room_snapshots;
CREATE TRIGGER room_snapshots_touch BEFORE INSERT OR UPDATE ON public.room_snapshots FOR EACH ROW EXECUTE FUNCTION touch_updated_at();


-- -------------------------------------------------------------
-- 행 규칙 (RLS)
-- 규칙이 없는 동작(예: 공지 쓰기, 개발 요청 지우기)은 모두 막힙니다.
-- attendance_*, cafe_* 표는 규칙이 없어서 위의 함수로만 읽고 씁니다.
-- -------------------------------------------------------------

create policy "announcements readable after publish" on public.announcements as PERMISSIVE for SELECT to anon, authenticated
  using ((publish_at <= now()));

create policy "anyone logged in can send" on public.dev_requests as PERMISSIVE for INSERT to authenticated
  with check (((seen = false) AND (done = false)));
create policy "owner marks" on public.dev_requests as PERMISSIVE for UPDATE to authenticated
  using ((auth.uid() = 'f235ee74-5e77-4233-a222-de9ee3b65e6f'::uuid))
  with check ((auth.uid() = 'f235ee74-5e77-4233-a222-de9ee3b65e6f'::uuid));
create policy "owner reads" on public.dev_requests as PERMISSIVE for SELECT to authenticated
  using ((auth.uid() = 'f235ee74-5e77-4233-a222-de9ee3b65e6f'::uuid));

create policy "accept request" on public.friendships as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = to_id))
  with check (((( SELECT auth.uid() AS uid) = to_id) AND (status = 'accepted'::text)));
create policy "remove friendship" on public.friendships as PERMISSIVE for DELETE to authenticated
  using (((( SELECT auth.uid() AS uid) = from_id) OR (( SELECT auth.uid() AS uid) = to_id)));
create policy "see my friendships" on public.friendships as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = from_id) OR (( SELECT auth.uid() AS uid) = to_id)));
create policy "send request" on public.friendships as PERMISSIVE for INSERT to authenticated
  with check (((( SELECT auth.uid() AS uid) = from_id) AND (status = 'pending'::text)));

create policy "insert own save" on public.game_saves as PERMISSIVE for INSERT to authenticated
  with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "read own save" on public.game_saves as PERMISSIVE for SELECT to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id));
create policy "update own save" on public.game_saves as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id))
  with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "claim my gifts" on public.gifts as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = to_id))
  with check ((( SELECT auth.uid() AS uid) = to_id));
create policy "see my gifts" on public.gifts as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = from_id) OR (( SELECT auth.uid() AS uid) = to_id)));
create policy "send gift to friend" on public.gifts as PERMISSIVE for INSERT to authenticated
  with check (((( SELECT auth.uid() AS uid) = from_id) AND is_friend(to_id)));

create policy "author or owner can delete" on public.guestbook as PERMISSIVE for DELETE to authenticated
  using (((( SELECT auth.uid() AS uid) = owner_id) OR (( SELECT auth.uid() AS uid) = author_id)));
create policy "author or owner can read" on public.guestbook as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = owner_id) OR (( SELECT auth.uid() AS uid) = author_id)));
create policy "friends can write" on public.guestbook as PERMISSIVE for INSERT to authenticated
  with check (((( SELECT auth.uid() AS uid) = author_id) AND is_friend(owner_id)));
create policy "owner marks seen" on public.guestbook as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = owner_id))
  with check ((( SELECT auth.uid() AS uid) = owner_id));

create policy "claim my hearts" on public.hearts as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = owner_id))
  with check ((( SELECT auth.uid() AS uid) = owner_id));
create policy "give heart to friend" on public.hearts as PERMISSIVE for INSERT to authenticated
  with check (((( SELECT auth.uid() AS uid) = giver_id) AND is_friend(owner_id)));
create policy "see my hearts" on public.hearts as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = giver_id) OR (( SELECT auth.uid() AS uid) = owner_id)));

create policy "receiver marks read" on public.messages as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = receiver_id))
  with check ((( SELECT auth.uid() AS uid) = receiver_id));
create policy "send to friend" on public.messages as PERMISSIVE for INSERT to authenticated
  with check (((( SELECT auth.uid() AS uid) = sender_id) AND is_friend(receiver_id)));
create policy "sender or receiver can read" on public.messages as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = receiver_id)));

create policy "insert own profile" on public.profiles as PERMISSIVE for INSERT to authenticated
  with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "read related profiles" on public.profiles as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = user_id) OR (EXISTS ( SELECT 1
   FROM friendships f
  WHERE (((f.from_id = ( SELECT auth.uid() AS uid)) AND (f.to_id = profiles.user_id)) OR ((f.to_id = ( SELECT auth.uid() AS uid)) AND (f.from_id = profiles.user_id)))))));
create policy "update own profile" on public.profiles as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id))
  with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "read own session" on public.play_sessions as PERMISSIVE for SELECT to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id));

create policy "read own or friend snapshot" on public.room_snapshots as PERMISSIVE for SELECT to authenticated
  using (((( SELECT auth.uid() AS uid) = user_id) OR is_friend(user_id)));
create policy "update own snapshot" on public.room_snapshots as PERMISSIVE for UPDATE to authenticated
  using ((( SELECT auth.uid() AS uid) = user_id))
  with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "write own snapshot" on public.room_snapshots as PERMISSIVE for INSERT to authenticated
  with check ((( SELECT auth.uid() AS uid) = user_id));


-- -------------------------------------------------------------
-- 권한 (로그인한 사람이 고칠 수 있는 칸만 열어 둠)
-- 아래에 없는 칸(선물 금액, 받은 시각, 하트 날짜 등)은 브라우저에서 바꿀 수 없습니다.
-- -------------------------------------------------------------

grant select on public.announcements to anon, authenticated;

grant select, insert on public.dev_requests to authenticated;
grant update (seen, done) on public.dev_requests to authenticated;

grant select, delete on public.friendships to authenticated;
grant insert (from_id, to_id) on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

grant select, insert, update on public.game_saves to authenticated;

grant select on public.gifts to authenticated;
grant insert (from_id, to_id, kind, item_id, amount) on public.gifts to authenticated;
grant update (claimed) on public.gifts to authenticated;

grant select, delete on public.guestbook to authenticated;
grant insert (owner_id, author_id, body) on public.guestbook to authenticated;
grant update (seen) on public.guestbook to authenticated;

grant select on public.hearts to authenticated;
grant insert (giver_id, owner_id) on public.hearts to authenticated;
grant update (claimed) on public.hearts to authenticated;

grant select on public.messages to authenticated;
grant insert (sender_id, receiver_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

grant select on public.profiles to authenticated;
grant insert (user_id, friend_code, display_name) on public.profiles to authenticated;
grant update (display_name, updated_at) on public.profiles to authenticated;

grant select on public.play_sessions to authenticated; -- 쓰기는 claim_play_session 함수로만

grant select on public.room_snapshots to authenticated;
grant insert (user_id, data) on public.room_snapshots to authenticated;
grant update (user_id, data) on public.room_snapshots to authenticated;


-- -------------------------------------------------------------
-- 실시간 알림 (바뀌면 브라우저에 바로 알려 주는 표)
-- -------------------------------------------------------------

alter publication supabase_realtime add table public.friendships, public.hearts, public.gifts,
  public.guestbook, public.messages, public.play_sessions;
