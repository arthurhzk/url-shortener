import { registerAs } from '@nestjs/config';

export default registerAs('cassandra', () => ({
  contactPoints: (process.env.CASSANDRA_CONTACT_POINTS ?? 'localhost').split(
    ',',
  ),
  localDatacenter: process.env.CASSANDRA_LOCAL_DC ?? 'datacenter1',
  keyspace: process.env.CASSANDRA_KEYSPACE ?? 'url_shortener',
}));
