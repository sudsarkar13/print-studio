-- Version 1. Never edit a released version: add the next one to MIGRATIONS in mod.rs.
-- Money is in whole paise or cents. Quantities have up to three decimals, so 0.250 kg works.

create table shop.product (
  id          bigint generated always as identity primary key,
  name        text not null check (length(name) between 1 and 120),
  code        text unique check (length(code) between 1 and 60),
  category    text not null default '' check (length(category) <= 60),
  price       bigint not null check (price between 0 and 99999999999),
  -- Empty when this product's stock is not counted. May go below zero: a sale at the counter is a
  -- fact, even when the count was wrong.
  stock       numeric(12, 3),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  removed_at  timestamptz
);
create unique index product_name on shop.product (lower(name)) where removed_at is null;

create table shop.sale (
  id            bigint generated always as identity primary key,
  -- Made by the app for each sale, so pressing the button twice cannot record it twice.
  request       uuid not null unique,
  number        bigint not null unique check (number > 0),
  sold_at       timestamptz not null default now(),
  customer      text not null default '' check (length(customer) <= 120),
  payment       text not null default '' check (length(payment) <= 60),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  subtotal      bigint not null check (subtotal >= 0),
  discount      bigint not null check (discount between 0 and subtotal),
  tax_name      text not null default '',
  -- Hundredths of a percent.
  tax_rate      integer not null check (tax_rate between 0 and 10000),
  tax_included  boolean not null,
  tax           bigint not null check (tax >= 0),
  total         bigint not null check (total = subtotal - discount + case when tax_included then 0 else tax end),
  cancelled_at  timestamptz
);
create index sale_sold_at on shop.sale (sold_at);

create table shop.sale_line (
  sale_id     bigint not null references shop.sale on delete cascade,
  position    integer not null,
  product_id  bigint references shop.product,
  -- As sold, so later changes to a product do not rewrite old receipts.
  name        text not null check (length(name) between 1 and 120),
  quantity    numeric(12, 3) not null check (quantity > 0),
  price       bigint not null check (price >= 0),
  amount      bigint not null check (amount = round(price * quantity)),
  primary key (sale_id, position)
);
create index sale_line_product on shop.sale_line (product_id);

create table shop.stock_change (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references shop.product,
  sale_id     bigint references shop.sale,
  at          timestamptz not null default now(),
  change      numeric(12, 3) not null,
  reason      text not null check (reason in ('sale', 'cancelled', 'counted'))
);
create index stock_change_product on shop.stock_change (product_id, at);
