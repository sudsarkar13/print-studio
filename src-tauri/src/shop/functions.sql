-- The shop's rules. Every platform calls these, so they behave the same everywhere.
-- Each takes and returns one JSON value. Replaced on every start, so they may be edited freely.
-- Errors raised with P0001 are written for the person using the app and are shown as they are.

create or replace function shop.product_json(p shop.product) returns jsonb language sql stable as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'code', coalesce(p.code, ''), 'category', p.category,
    'price', p.price, 'stock', trim_scale(p.stock)::text)
$$;

create or replace function shop.product_row(p shop.product) returns jsonb language sql stable as $$
  select shop.product_json(p) || jsonb_build_object('addedAt', p.created_at, 'changedAt', p.updated_at)
$$;

create or replace function shop.products(j jsonb) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(shop.product_json(p) order by lower(p.name)), '[]') from shop.product p where removed_at is null
$$;

create or replace function shop.save_product(j jsonb) returns jsonb language plpgsql as $$
declare
  p shop.product;
  counted numeric := nullif(trim(j->>'stock'), '')::numeric;
  before numeric;
  new_name text := regexp_replace(trim(j->>'name'), '\s+', ' ', 'g');
  new_code text := nullif(trim(j->>'code'), '');
begin
  if coalesce(new_name, '') = '' then raise exception 'Give the product a name.' using errcode = 'P0001'; end if;
  if length(new_name) > 120 then raise exception 'The name is too long. Use up to 120 letters.' using errcode = 'P0001'; end if;
  if exists (select from shop.product where lower(name) = lower(new_name) and removed_at is null and id is distinct from (j->>'id')::bigint) then
    raise exception 'You already have a product called %.', new_name using errcode = 'P0001';
  end if;
  -- A removed product gives its code back.
  update shop.product set code = null where code = new_code and removed_at is not null;
  if exists (select from shop.product where code = new_code and id is distinct from (j->>'id')::bigint) then
    raise exception 'The code % belongs to another product.', new_code using errcode = 'P0001';
  end if;

  if j->>'id' is null then
    insert into shop.product (name, code, category, price, stock)
      values (new_name, new_code, trim(coalesce(j->>'category', '')), (j->>'price')::bigint, counted) returning * into p;
  else
    select stock into before from shop.product where id = (j->>'id')::bigint and removed_at is null for update;
    if not found then raise exception 'That product was removed.' using errcode = 'P0001'; end if;
    -- "stockWas" is what the form showed. A sale made since then must not be undone by saving.
    if (j ? 'stockWas') and nullif(j->>'stockWas', '')::numeric is not distinct from counted then counted := before; end if;
    update shop.product set name = new_name, code = new_code, category = trim(coalesce(j->>'category', '')),
      price = (j->>'price')::bigint, stock = counted, updated_at = now() where id = (j->>'id')::bigint returning * into p;
  end if;
  if counted is distinct from before and counted is not null then
    insert into shop.stock_change (product_id, change, reason) values (p.id, counted - coalesce(before, 0), 'counted');
  end if;
  return shop.product_json(p);
end $$;

-- Changes only what is given, for typing straight into the Records table.
create or replace function shop.change_product(j jsonb) returns jsonb language sql as $$
  select shop.save_product(shop.product_json(p) || j) from shop.product p where id = (j->>'id')::bigint;
  select shop.product_row(p) from shop.product p where id = (j->>'id')::bigint;
$$;

create or replace function shop.ids(j jsonb) returns bigint[] language sql immutable as $$
  select array(select jsonb_array_elements_text(j->'ids')::bigint)
$$;

create or replace function shop.remove_products(j jsonb) returns jsonb language sql as $$
  -- Kept in the table because old sales point at it.
  update shop.product set removed_at = now() where id = any (shop.ids(j)) and removed_at is null;
  select 'null'::jsonb;
$$;

create or replace function shop.put_back_products(j jsonb) returns jsonb language plpgsql as $$
begin
  update shop.product set removed_at = null where id = any (shop.ids(j));
  return 'null';
exception when unique_violation then
  raise exception 'You already have a product with the same name. Rename that one first.' using errcode = 'P0001';
end $$;

create or replace function shop.sale_json(s shop.sale) returns jsonb language sql stable as $$
  select jsonb_build_object('id', s.id, 'number', s.number, 'soldAt', s.sold_at, 'customer', s.customer, 'payment', s.payment,
    'currency', s.currency, 'subtotal', s.subtotal, 'discount', s.discount, 'taxName', s.tax_name, 'taxRate', s.tax_rate,
    'taxIncluded', s.tax_included, 'tax', s.tax, 'total', s.total, 'cancelledAt', s.cancelled_at,
    'lines', (select jsonb_agg(jsonb_build_object('name', l.name, 'quantity', trim_scale(l.quantity)::text, 'price', l.price, 'amount', l.amount) order by l.position)
              from shop.sale_line l where l.sale_id = s.id))
$$;

create or replace function shop.sell(j jsonb) returns jsonb language plpgsql as $$
declare
  s shop.sale;
  items constant jsonb := coalesce(j->'items', '[]');
  rate constant integer := coalesce((j->>'taxRate')::integer, 0);
  included constant boolean := coalesce((j->>'taxIncluded')::boolean, false);
  discount constant bigint := coalesce((j->>'discount')::bigint, 0);
  sub bigint;
  tax bigint;
  due bigint;
begin
  select * into s from shop.sale where request = (j->>'request')::uuid;
  if found then return shop.sale_json(s); end if;

  if jsonb_array_length(items) = 0 then raise exception 'Add something to the sale first.' using errcode = 'P0001'; end if;
  if exists (select from jsonb_array_elements(items) i where (i->>'quantity')::numeric <= 0) then
    raise exception 'Every quantity must be more than zero.' using errcode = 'P0001';
  end if;
  select sum(round((i->>'price')::bigint * (i->>'quantity')::numeric)) into sub from jsonb_array_elements(items) i;
  if discount > sub then raise exception 'The discount is larger than the subtotal.' using errcode = 'P0001'; end if;
  tax := round(((sub - discount) * rate)::numeric / case when included then 10000 + rate else 10000 end);
  due := sub - discount + case when included then 0 else tax end;
  -- What the customer saw on screen must be what is recorded.
  if (j->>'total')::bigint is distinct from due then
    raise exception 'The total changed. Check the sale and try again.' using errcode = 'P0001';
  end if;

  -- One sale at a time, so numbers have no gaps and no repeats.
  lock table shop.sale in share row exclusive mode;
  insert into shop.sale (request, number, customer, payment, currency, subtotal, discount, tax_name, tax_rate, tax_included, tax, total)
    values ((j->>'request')::uuid, (select coalesce(max(number), 0) + 1 from shop.sale), trim(coalesce(j->>'customer', '')), trim(coalesce(j->>'payment', '')),
      j->>'currency', sub, discount, trim(coalesce(j->>'taxName', '')), rate, included, tax, due)
    returning * into s;
  insert into shop.sale_line (sale_id, position, product_id, name, quantity, price, amount)
    select s.id, n, (i->>'productId')::bigint, trim(i->>'name'), (i->>'quantity')::numeric, (i->>'price')::bigint,
      round((i->>'price')::bigint * (i->>'quantity')::numeric)
    from jsonb_array_elements(items) with ordinality as t (i, n);
  perform shop.move_stock(s.id, -1, 'sale');
  return shop.sale_json(s);
end $$;

create or replace function shop.move_stock(sale bigint, direction integer, why text) returns void language sql as $$
  with sold as (
    select product_id, sum(quantity) * direction as change from shop.sale_line where sale_id = sale and product_id is not null group by product_id
  ), moved as (
    update shop.product p set stock = p.stock + sold.change from sold where p.id = sold.product_id and p.stock is not null returning p.id, sold.change
  )
  insert into shop.stock_change (product_id, sale_id, change, reason) select id, sale, change, why from moved
$$;

create or replace function shop.cancel_sale(j jsonb) returns jsonb language plpgsql as $$
declare s shop.sale;
begin
  update shop.sale set cancelled_at = now() where id = (j->>'id')::bigint and cancelled_at is null returning * into s;
  if not found then raise exception 'That sale was already cancelled.' using errcode = 'P0001'; end if;
  perform shop.move_stock(s.id, 1, 'cancelled');
  return shop.sale_json(s);
end $$;

-- Amounts cannot be changed: they must match the receipt the customer has.
create or replace function shop.change_sale(j jsonb) returns jsonb language plpgsql as $$
declare s shop.sale;
begin
  update shop.sale set customer = coalesce(trim(j->>'customer'), customer), payment = coalesce(trim(j->>'payment'), payment)
    where id = (j->>'id')::bigint and removed_at is null returning * into s;
  if not found then raise exception 'That sale was removed.' using errcode = 'P0001'; end if;
  return shop.sale_json(s);
end $$;

create or replace function shop.remove_sales(j jsonb) returns jsonb language plpgsql as $$
begin
  perform shop.cancel_sale(jsonb_build_object('id', id)) from shop.sale where id = any (shop.ids(j)) and cancelled_at is null;
  update shop.sale set removed_at = now() where id = any (shop.ids(j)) and removed_at is null;
  return 'null';
end $$;

create or replace function shop.put_back_sales(j jsonb) returns jsonb language sql as $$
  update shop.sale set removed_at = null where id = any (shop.ids(j));
  select 'null'::jsonb;
$$;

create or replace function shop.within(t timestamptz, j jsonb) returns boolean language sql stable as $$
  select (j->>'from' is null or t >= (j->>'from')::date::timestamp at time zone (j->>'timeZone'))
    and (j->>'to' is null or t < ((j->>'to')::date + 1)::timestamp at time zone (j->>'timeZone'))
$$;

-- Sales between two days in the shop's own time zone, with what they add up to.
create or replace function shop.sales(j jsonb) returns jsonb language sql stable as $$
  with chosen as (
    select * from shop.sale s where s.removed_at is null and shop.within(s.sold_at, j)
  ), kept as (select * from chosen where cancelled_at is null)
  select jsonb_build_object(
    'count', (select count(*) from kept),
    -- Different currencies cannot be added together.
    'totals', (select coalesce(jsonb_agg(t), '[]') from (select currency, sum(total) as total, sum(tax) as tax, sum(discount) as discount from kept group by currency order by currency) t),
    'payments', (select coalesce(jsonb_agg(t), '[]') from (select currency, payment as name, count(*) as count, sum(total) as total from kept group by currency, payment order by sum(total) desc) t),
    'products', (select coalesce(jsonb_agg(t), '[]') from (
        select k.currency, l.name, trim_scale(sum(l.quantity))::text as quantity, sum(l.amount) as total
        from kept k join shop.sale_line l on l.sale_id = k.id group by k.currency, l.name order by sum(l.amount) desc, l.name limit 10) t),
    'sales', (select coalesce(jsonb_agg(shop.sale_json(c.*::shop.sale) order by c.number desc), '[]') from (select * from chosen order by number desc limit 500) c))
$$;

-- The rows of one Records table that match its search and filters.
create or replace function shop.record_rows(j jsonb) returns setof jsonb language plpgsql stable as $$
declare
  find constant text := lower(trim(coalesce(j->>'find', '')));
  removed constant boolean := coalesce(j->>'status', '') = 'removed';
begin
  case j->>'table'
  when 'products' then
    return query select shop.product_row(p) from shop.product p
      where (p.removed_at is not null) = removed
        and (j->>'category' is null or p.category = j->>'category')
        and case j->>'stock' when 'in' then p.stock > 0 when 'out' then p.stock <= 0 when 'uncounted' then p.stock is null else true end
        and (find = '' or strpos(lower(concat_ws(' ', p.name, p.code, p.category)), find) > 0);
  when 'sales' then
    return query select jsonb_build_object('id', s.id, 'number', s.number, 'soldAt', s.sold_at, 'customer', s.customer, 'payment', s.payment,
        'subtotal', s.subtotal, 'discount', s.discount, 'tax', s.tax, 'total', s.total, 'currency', s.currency, 'cancelledAt', s.cancelled_at)
      from shop.sale s
      where (s.removed_at is not null) = removed and shop.within(s.sold_at, j)
        and (j->>'payment' is null or s.payment = j->>'payment')
        and case j->>'status' when 'done' then s.cancelled_at is null when 'cancelled' then s.cancelled_at is not null else true end
        and (find = '' or strpos(lower(concat_ws(' ', shop.sale_number(s.number), s.customer, s.payment,
          (select string_agg(l.name, ' ') from shop.sale_line l where l.sale_id = s.id))), find) > 0);
  when 'items' then
    return query select jsonb_build_object('id', s.id, 'position', l.position, 'number', s.number, 'soldAt', s.sold_at, 'name', l.name,
        'quantity', trim_scale(l.quantity)::text, 'price', l.price, 'total', l.amount, 'currency', s.currency, 'customer', s.customer,
        'payment', s.payment, 'cancelledAt', s.cancelled_at)
      from shop.sale_line l join shop.sale s on s.id = l.sale_id
      where s.removed_at is null and shop.within(s.sold_at, j)
        and (j->>'payment' is null or s.payment = j->>'payment')
        and case j->>'status' when 'done' then s.cancelled_at is null when 'cancelled' then s.cancelled_at is not null else true end
        and (find = '' or strpos(lower(concat_ws(' ', shop.sale_number(s.number), l.name, s.customer)), find) > 0);
  when 'stock' then
    return query select jsonb_build_object('id', c.id, 'at', c.at, 'name', p.name, 'change', trim_scale(c.change)::text, 'reason', c.reason, 'number', s.number)
      from shop.stock_change c join shop.product p on p.id = c.product_id left join shop.sale s on s.id = c.sale_id
      where shop.within(c.at, j) and (j->>'reason' is null or c.reason = j->>'reason')
        and (find = '' or strpos(lower(concat_ws(' ', p.name, p.code, shop.sale_number(s.number))), find) > 0);
  end case;
end $$;

-- As receipts show it: 7 is 0007.
create or replace function shop.sale_number(n bigint) returns text language sql immutable as $$
  select lpad(n::text, greatest(4, length(n::text)), '0')
$$;

-- One page of a Records table. Without a limit, all of it.
create or replace function shop.records(j jsonb) returns jsonb language sql stable as $$
  with found as materialized (
    select r, case
      when j->>'sort' in ('stock', 'quantity', 'change') then to_jsonb((r->>(j->>'sort'))::numeric)
      when jsonb_typeof(r->(j->>'sort')) = 'string' then to_jsonb(lower(r->>(j->>'sort')))
      when jsonb_typeof(r->(j->>'sort')) = 'null' then null
      else r->(j->>'sort') end as key
    from shop.record_rows(j) r
  ), page as (
    select r, row_number() over (order by case when (j->>'down')::boolean then null else key end, case when (j->>'down')::boolean then key end desc nulls last,
      (r->>'id')::bigint desc, r->'position') as n
    from found order by n limit (j->>'limit')::bigint offset (j->>'offset')::bigint
  )
  select jsonb_build_object(
    -- Only now the items of each sale, because reading them for every sale found is slow.
    'rows', (select coalesce(jsonb_agg(case when j->>'table' = 'sales' then (select shop.sale_json(s) from shop.sale s where s.id = (r->>'id')::bigint) else r end order by n), '[]') from page),
    'count', (select count(*) from found),
    'totals', (select coalesce(jsonb_agg(t), '[]') from (
        select r->>'currency' as currency, sum((r->>'total')::bigint) as total from found
        where r ? 'total' and r->>'cancelledAt' is null group by r->>'currency' order by r->>'currency') t))
$$;

-- Everything, as plain data that any version on any platform can read back.
create or replace function shop.export(j jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('app', 'Print Studio', 'format', 1, 'savedAt', now(),
    'product', (select coalesce(jsonb_agg(t order by id), '[]') from shop.product t),
    'sale', (select coalesce(jsonb_agg(t order by id), '[]') from shop.sale t),
    'sale_line', (select coalesce(jsonb_agg(t order by sale_id, position), '[]') from shop.sale_line t),
    'stock_change', (select coalesce(jsonb_agg(t order by id), '[]') from shop.stock_change t))
$$;

create or replace function shop.import(j jsonb) returns jsonb language plpgsql as $$
declare t text;
begin
  if j->>'app' is distinct from 'Print Studio' or (j->>'format')::integer is distinct from 1 then
    raise exception 'This file is not a Print Studio backup.' using errcode = 'P0001';
  end if;
  truncate shop.product, shop.sale, shop.sale_line, shop.stock_change;
  foreach t in array array['product', 'sale', 'sale_line', 'stock_change'] loop
    execute format('insert into shop.%1$I overriding system value select * from jsonb_populate_recordset(null::shop.%1$I, $1)', t) using j->t;
    if t <> 'sale_line' then
      execute format('select setval(pg_get_serial_sequence(%L, ''id''), (select coalesce(max(id), 0) + 1 from shop.%I), false)', 'shop.' || t, t);
    end if;
  end loop;
  return jsonb_build_object('products', jsonb_array_length(j->'product'), 'sales', jsonb_array_length(j->'sale'));
end $$;
