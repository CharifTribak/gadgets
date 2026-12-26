create table public.usage (jour date not null default current_date, genre text not null, n integer not null default 0, primary key (jour, genre));
alter table public.usage enable row level security;
revoke all on public.usage from anon, authenticated;
create function public.consomme(p_genre text, p_max integer) returns boolean language plpgsql security invoker set search_path = '' as $$
declare v integer;
begin
  insert into public.usage as u (jour, genre, n) values (current_date, p_genre, 1)
  on conflict (jour, genre) do update set n = u.n + 1 where u.n < p_max returning n into v;
  return v is not null;
end $$;
revoke all on function public.consomme(text, integer) from public, anon, authenticated;
grant execute on function public.consomme(text, integer) to service_role;
grant select, insert, update on public.usage to service_role;
