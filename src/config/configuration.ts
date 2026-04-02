export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  trustProxy: (() => {
    const raw = process.env.TRUST_PROXY;
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0' || raw === '' || raw === undefined)
      return false;
    const n = parseInt(raw, 10);
    return Number.isNaN(n) ? false : n;
  })(),
  shortUrlBase: process.env.SHORT_URL_BASE ?? 'http://localhost:3000',
  redirectStatusCode: parseInt(
    process.env.REDIRECT_STATUS_CODE ?? '301',
    10,
  ) as 301 | 302,
  cassandra: {
    contactPoints: (process.env.CASSANDRA_CONTACT_POINTS ?? 'localhost').split(
      ',',
    ),
    localDatacenter: process.env.CASSANDRA_LOCAL_DC ?? 'datacenter1',
    keyspace: process.env.CASSANDRA_KEYSPACE ?? 'url_shortener',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    ttlSeconds: parseInt(process.env.REDIS_CACHE_TTL_SECONDS ?? '3600', 10),
    negativeTtlSeconds: parseInt(
      process.env.REDIS_NEGATIVE_CACHE_TTL_SECONDS ?? '300',
      10,
    ),
  },
  rateLimit: {
    failOpen: process.env.RATE_LIMIT_FAIL_OPEN !== 'false',
    createUrl: {
      perIp: {
        max: parseInt(
          process.env.RATE_LIMIT_CREATE_URL_MAX ?? '100',
          10,
        ),
        windowMs: parseInt(
          process.env.RATE_LIMIT_CREATE_URL_WINDOW_MS ?? '60000',
          10,
        ),
      },
    },
  },
});
