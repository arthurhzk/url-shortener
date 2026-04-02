# Cassandra data model and operations

This document matches the high-scale URL shortener design: single-key redirect reads, append-heavy writes, and strong `short_code` uniqueness via lightweight transactions (LWT).

## Table layout

| Table | Partition key | Clustering | Purpose |
|--------|---------------|------------|---------|
| `urls` | `short_code` | — | Redirect: `WHERE short_code = ?` (one row per code). |
| `url_clicks` | `short_code` | — | `counter` increments per code. |
| `urls_by_created_day` | `bucket_date` | `short_code` | Optional analytics by calendar day (dual-write from app if needed). |

## Consistency levels

| Operation | Level | Notes |
|-----------|--------|--------|
| **Redirect read** (`SELECT` by `short_code`) | `LOCAL_ONE` | Lowest latency on the hot path; acceptable staleness window is normally tiny. |
| **Redirect (stricter)** | `LOCAL_QUORUM` | Stronger visibility across replicas; higher latency. |
| **Create URL (`INSERT` / LWT)** | `LOCAL_QUORUM` + `LOCAL_SERIAL` | LWT requires a serial consistency for the Paxos phase (`LOCAL_SERIAL` in single-DC / local-DC quorum setups). |
| **Default client queries** | `LOCAL_QUORUM` | Used for statements that do not override consistency. |

**Read-your-writes:** After create, use `LOCAL_QUORUM` on read for that session if the client must see the row immediately on all paths, or accept a small propagation delay with `LOCAL_ONE`.

## Replication factor and topology

- **Production:** `replication_factor` ≥ **3** per datacenter so quorum (`ceil(RF/2)+1`) survives one replica loss.
- **Single datacenter:** `SimpleStrategy` is acceptable; migrate to **`NetworkTopologyStrategy`** before adding datacenters.
- **Multi-datacenter example:** `'class': 'NetworkTopologyStrategy', 'dc1': 3, 'dc2': 3` with the driver `localDataCenter` set and **`LOCAL_*`** consistency levels so quorums stay within the local DC.

## Storage planning (order of magnitude)

At **~100M new URLs per day**, rough **~30–60 GB/day per replica** (depends on average `original_url` length and compression). With **RF = 3**, total cluster data is about **three full copies** of logical rows.

- **Yearly (per-replica share of unique data):** on the order of **11–22 TB** before compaction overhead.
- **Cluster raw footprint:** scale by **RF**; keep **~2× headroom** for compaction, repairs, and OS.

Measure with production-like URL lengths and enable compression appropriate to your Cassandra version and table settings.

## Uniqueness

Cassandra has no `UNIQUE` constraint. This service uses:

```sql
INSERT INTO urls (...)
VALUES (...)
IF NOT EXISTS [ USING TTL ... ];
```

Failed `IF NOT EXISTS` means the `short_code` already exists (custom code conflict or rare random collision). Random short codes use retries; custom codes return HTTP 409.

## Trade-offs vs PostgreSQL (summary)

- **Cassandra:** horizontal scale, partition key aligned with redirect access, tunable consistency, LWT for uniqueness; weaker ad hoc SQL.
- **PostgreSQL:** simple `UNIQUE` on `short_code`, full ACID and joins; sharding and write throughput become the bottleneck at very high sustained insert rates.
