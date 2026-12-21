import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis, { Cluster } from 'ioredis';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';

export interface RedisGeoMember {
  captainUuid: string;
  lng: number;
  lat: number;
  distanceKm: number;
}

@Injectable()
export class RedisClusterService implements OnModuleDestroy {
  private readonly client: Redis | Cluster | null;
  private readonly memoryFallback = new Map<
    string,
    { value: string; expiresAt?: number }
  >();
  private readonly memoryGeo = new Map<
    string,
    Map<string, { lng: number; lat: number }>
  >();
  private readonly memoryBuckets = new Map<
    string,
    { tokens: number; ts: number }
  >();
  private readonly memoryWindows = new Map<string, number[]>();

  constructor() {
    const cfg = loadCaptainPlatformConfig();
    if (cfg.redisEnabled && cfg.redisClusterNodes) {
      const nodes = cfg.redisClusterNodes.split(',').map((entry) => {
        const [host, port] = entry.trim().split(':');
        return { host, port: Number(port || 6379) };
      });
      this.client = new Redis.Cluster(nodes, {
        scaleReads: 'slave',
        lazyConnect: true,
        redisOptions: {
          ...(process.env.REDIS_PASSWORD
            ? { password: process.env.REDIS_PASSWORD }
            : {}),
          ...(cfg.redisTls ? { tls: {} } : {}),
          maxRetriesPerRequest: 2,
        },
      });
    } else if (cfg.redisEnabled && cfg.redisUrl) {
      this.client = new Redis(cfg.redisUrl, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        ...(cfg.redisTls ? { tls: {} } : {}),
      });
    } else {
      this.client = null;
    }
  }

  async onModuleDestroy() {
    if (this.client) await this.client.quit().catch(() => {});
  }

  isClusterMode(): boolean {
    return this.client instanceof Redis.Cluster;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.client) {
      if (ttlSeconds) {
        await (this.client as Redis).set(key, value, 'EX', ttlSeconds);
      } else {
        await (this.client as Redis).set(key, value);
      }
      return;
    }
    this.memoryFallback.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined,
    });
  }

  async get(key: string): Promise<string | null> {
    if (this.client) return (this.client as Redis).get(key);
    const item = this.memoryFallback.get(key);
    if (!item) return null;
    if (item.expiresAt && item.expiresAt < Date.now()) {
      this.memoryFallback.delete(key);
      return null;
    }
    return item.value;
  }

  async geoUpsertCaptain(
    cityKey: string,
    captainUuid: string,
    lng: number,
    lat: number,
  ): Promise<void> {
    const geoKey = `geo:captains:${cityKey.toLowerCase()}`;
    if (this.client) {
      await (this.client as Redis).geoadd(geoKey, lng, lat, captainUuid);
      return;
    }
    let bucket = this.memoryGeo.get(geoKey);
    if (!bucket) {
      bucket = new Map();
      this.memoryGeo.set(geoKey, bucket);
    }
    bucket.set(captainUuid, { lng, lat });
  }

  async geoRemoveCaptain(cityKey: string, captainUuid: string): Promise<void> {
    const geoKey = `geo:captains:${cityKey.toLowerCase()}`;
    if (this.client) {
      await (this.client as Redis).zrem(geoKey, captainUuid);
      return;
    }
    this.memoryGeo.get(geoKey)?.delete(captainUuid);
  }

  async geoSearchNearby(
    cityKey: string,
    lng: number,
    lat: number,
    radiusKm: number,
    limit = 30,
  ): Promise<RedisGeoMember[]> {
    const geoKey = `geo:captains:${cityKey.toLowerCase()}`;
    if (this.client) {
      const raw = (await (this.client as Redis).call(
        'GEOSEARCH',
        geoKey,
        'FROMLONLAT',
        String(lng),
        String(lat),
        'BYRADIUS',
        String(radiusKm),
        'km',
        'ASC',
        'COUNT',
        String(limit),
        'WITHCOORD',
        'WITHDIST',
      )) as Array<[string, string, [string, string]]>;
      return raw.map(([member, dist, coords]) => ({
        captainUuid: member,
        distanceKm: Number(dist),
        lng: Number(coords[0]),
        lat: Number(coords[1]),
      }));
    }

    const bucket = this.memoryGeo.get(geoKey);
    if (!bucket) return [];
    const results: RedisGeoMember[] = [];
    for (const [captainUuid, c] of bucket.entries()) {
      const d = this.haversineKm(lat, lng, c.lat, c.lng);
      if (d <= radiusKm) {
        results.push({ captainUuid, lng: c.lng, lat: c.lat, distanceKm: d });
      }
    }
    return results.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, limit);
  }

  private haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  async acquireLock(lockKey: string, ttlSeconds = 15): Promise<boolean> {
    if (this.client) {
      const ok = await (this.client as Redis).set(lockKey, '1', 'EX', ttlSeconds, 'NX');
      return ok === 'OK';
    }
    // Atomic synchronous check-and-set in single-threaded JS event loop (no await gap!)
    const item = this.memoryFallback.get(lockKey);
    if (item && (!item.expiresAt || item.expiresAt >= Date.now())) {
      return false;
    }
    this.memoryFallback.set(lockKey, {
      value: '1',
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return true;
  }

  async releaseLock(lockKey: string): Promise<void> {
    if (this.client) {
      await (this.client as Redis).del(lockKey);
    } else {
      this.memoryFallback.delete(lockKey);
    }
  }

  async del(key: string): Promise<void> {
    if (this.client) {
      await (this.client as Redis).del(key);
    } else {
      this.memoryFallback.delete(key);
    }
  }

  async consumeTokenBucket(
    key: string,
    capacity: number,
    refillPerSec: number,
    ttlSeconds = 120,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }> {
    const nowMs = Date.now();
    const refillPerMs = refillPerSec / 1000;

    if (this.client) {
      const lua = `
        local key = KEYS[1]
        local capacity = tonumber(ARGV[1])
        local refillPerMs = tonumber(ARGV[2])
        local nowMs = tonumber(ARGV[3])
        local ttlSec = tonumber(ARGV[4])
        local data = redis.call('HMGET', key, 'tokens', 'ts')
        local tokens = tonumber(data[1])
        local ts = tonumber(data[2])
        if not tokens or not ts then
          tokens = capacity
          ts = nowMs
        else
          local elapsed = math.max(0, nowMs - ts)
          tokens = math.min(capacity, tokens + elapsed * refillPerMs)
          ts = nowMs
        end
        local allowed = 0
        local retryAfterMs = 0
        if tokens >= 1 then
          tokens = tokens - 1
          allowed = 1
        else
          retryAfterMs = math.ceil((1 - tokens) / refillPerMs)
        end
        redis.call('HSET', key, 'tokens', tostring(tokens), 'ts', tostring(ts))
        redis.call('EXPIRE', key, ttlSec)
        return { allowed, math.floor(tokens), retryAfterMs }
      `;
      const res = (await (this.client as Redis).eval(
        lua,
        1,
        key,
        String(capacity),
        String(refillPerMs),
        String(nowMs),
        String(ttlSeconds),
      )) as [number, number, number];
      return {
        allowed: Number(res[0]) === 1,
        remaining: Number(res[1]),
        retryAfterMs: Number(res[2]),
      };
    }

    const existing = this.memoryBuckets.get(key);
    let tokens = capacity;
    if (existing) {
      const elapsed = Math.max(0, nowMs - existing.ts);
      tokens = Math.min(capacity, existing.tokens + elapsed * refillPerMs);
    }
    let allowed = false;
    let retryAfterMs = 0;
    if (tokens >= 1) {
      tokens -= 1;
      allowed = true;
    } else {
      retryAfterMs = Math.ceil((1 - tokens) / refillPerMs);
    }
    this.memoryBuckets.set(key, { tokens, ts: nowMs });
    return { allowed, remaining: Math.floor(tokens), retryAfterMs };
  }

  async consumeSlidingWindow(
    key: string,
    windowMs: number,
    limit: number,
    memberId: string,
  ): Promise<{ allowed: boolean; remaining: number; resetMs: number }> {
    const nowMs = Date.now();
    if (this.client) {
      const lua = `
        local key = KEYS[1]
        local windowMs = tonumber(ARGV[1])
        local limit = tonumber(ARGV[2])
        local nowMs = tonumber(ARGV[3])
        local member = ARGV[4]
        local minScore = nowMs - windowMs
        redis.call('ZREMRANGEBYSCORE', key, '-inf', minScore)
        local count = redis.call('ZCARD', key)
        local allowed = 0
        if count < limit then
          redis.call('ZADD', key, nowMs, member)
          count = count + 1
          allowed = 1
        end
        redis.call('PEXPIRE', key, windowMs)
        local remaining = math.max(0, limit - count)
        return { allowed, remaining, windowMs }
      `;
      const res = (await (this.client as Redis).eval(
        lua,
        1,
        key,
        String(windowMs),
        String(limit),
        String(nowMs),
        memberId,
      )) as [number, number, number];
      return {
        allowed: Number(res[0]) === 1,
        remaining: Number(res[1]),
        resetMs: Number(res[2]),
      };
    }

    const minScore = nowMs - windowMs;
    const entries = (this.memoryWindows.get(key) ?? []).filter(
      (ts) => ts > minScore,
    );
    let allowed = false;
    if (entries.length < limit) {
      entries.push(nowMs);
      allowed = true;
    }
    this.memoryWindows.set(key, entries);
    return {
      allowed,
      remaining: Math.max(0, limit - entries.length),
      resetMs: windowMs,
    };
  }
}
