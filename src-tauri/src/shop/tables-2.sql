-- Version 2. A removed sale is hidden, not deleted, so its number is never used again.
alter table shop.sale add column removed_at timestamptz;
