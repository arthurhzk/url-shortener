-- =============================================================================
-- Development (Docker Compose): single node + SimpleStrategy, RF=1.
-- Production: use NetworkTopologyStrategy, RF >= 3 per datacenter. Example:
--
-- CREATE KEYSPACE IF NOT EXISTS url_shortener
-- WITH replication = {
--   'class': 'NetworkTopologyStrategy',
--   'dc1': 3,
--   'dc2': 3
-- };
--
-- See docs/cassandra-data-model.md for consistency levels and sizing.
-- =============================================================================

CREATE KEYSPACE IF NOT EXISTS url_shortener
WITH replication = {
  'class': 'SimpleStrategy',
  'replication_factor': 1
};

USE url_shortener;

-- Partition key = short_code (one partition, one row). Optimized for redirect lookup.
CREATE TABLE IF NOT EXISTS urls (
  short_code text PRIMARY KEY,
  original_url text,
  created_at timestamp,
  expires_at timestamp
);

-- Counter table: separate partition per short_code (Counters cannot share a non-counter row).
CREATE TABLE IF NOT EXISTS url_clicks (
  short_code text PRIMARY KEY,
  click_count counter
);

-- Optional: time-bounded analytics ("URLs created on date X"). Application must dual-write.
CREATE TABLE IF NOT EXISTS urls_by_created_day (
  bucket_date date,
  short_code text,
  original_url text,
  created_at timestamp,
  PRIMARY KEY (bucket_date, short_code)
) WITH CLUSTERING ORDER BY (short_code ASC);
