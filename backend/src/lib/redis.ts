/**
 * @file redis.ts
 * @description Fábrica y cliente centralizado para Redis.
 * Proporciona una abstracción (RedisLike) que permite alternar entre un cliente
 * real (ioredis) para producción y una implementación en memoria (Mock)
 * para entornos de test, asegurando el aislamiento de las pruebas.
 */

import { Redis } from "ioredis"

/**
 * Interfaz que unifica los métodos de Redis utilizados en la aplicación.
 * Facilita el intercambio entre implementaciones reales y simuladas.
 */
interface RedisLike {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ...args: unknown[]): Promise<"OK" | null>
  setex(key: string, seconds: number, value: string): Promise<"OK" | null>
  del(...keys: string[]): Promise<number>
  keys(pattern: string): Promise<string[]>
  scan?(cursor: string | number, ...args: unknown[]): Promise<[string, string[]]>
  incr(key: string): Promise<number>
  expire(key: string, seconds: number): Promise<number>
  lpush(key: string, ...values: string[]): Promise<number>
  ltrim(key: string, start: number, stop: number): Promise<void | "OK">
  lrange(key: string, start: number, stop: number): Promise<string[]>
  on(event: string, listener: (...args: unknown[]) => void): this
}

const REDIS_COOLDOWN_MS = 5 * 60 * 1000
const ERROR_LOG_THROTTLE_MS = 30 * 1000
let redisCooldownUntil = 0
let lastRedisErrorLogAt = 0

export const isRedisReady = (): boolean => Date.now() >= redisCooldownUntil

export const handleRedisError = (context: string, err: unknown): void => {
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err)

  if (
    message.includes("max requests limit exceeded") ||
    message.includes("WRONGPASS") ||
    message.includes("NOPERM")
  ) {
    redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS
  }

  const now = Date.now()
  if (now - lastRedisErrorLogAt >= ERROR_LOG_THROTTLE_MS) {
    lastRedisErrorLogAt = now
    console.error(`[Redis:${context}]`, message)
  }
}

/**
 * Implementación de Redis en memoria.
 * Útil para tests unitarios y de integración donde no se dispone de un servidor Redis real.
 */
const createInMemoryRedis = (): RedisLike => {
  const kv = new Map<string, string>()
  const lists = new Map<string, string[]>()
  const expiry = new Map<string, number>()

  /** Verifica si una clave ha expirado y la elimina si es necesario */
  const isExpired = (key: string) => {
    const exp = expiry.get(key)
    if (exp && Date.now() > exp) {
      kv.delete(key)
      lists.delete(key)
      expiry.delete(key)
      return true
    }
    return false
  }

  return {
    async get(key: string) {
      if (isExpired(key)) return null
      return kv.has(key) ? kv.get(key)! : null
    },
    async set(key: string, value: string, ...args: unknown[]) {
      const parts = args.flat().map(String)
      const hasNx = parts.includes("NX")
      const exIndex = parts.indexOf("EX")
      const ttlSeconds = exIndex !== -1 ? Number(parts[exIndex + 1]) : undefined

      if (hasNx && kv.has(key) && !isExpired(key)) {
        return null
      }

      kv.set(key, value)
      if (ttlSeconds && Number.isFinite(ttlSeconds)) {
        expiry.set(key, Date.now() + ttlSeconds * 1000)
      }
      return "OK" as const
    },
    async setex(key: string, seconds: number, value: string) {
      kv.set(key, value)
      if (Number.isFinite(seconds)) {
        expiry.set(key, Date.now() + seconds * 1000)
      }
      return "OK" as const
    },
    async del(...keys: string[]) {
      let removed = 0
      for (const key of keys) {
        removed += kv.delete(key) ? 1 : 0
        removed += lists.delete(key) ? 1 : 0
        expiry.delete(key)
      }
      return removed
    },
    async keys(pattern: string) {
      const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$")
      const allKeys = new Set([...kv.keys(), ...lists.keys()])
      return Array.from(allKeys).filter((key) => regex.test(key))
    },
    async scan(_cursor: string | number, ...args: unknown[]) {
      const parts = args.map(String)
      const matchIdx = parts.indexOf("MATCH")
      const pattern = matchIdx !== -1 ? parts[matchIdx + 1] : "*"
      const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$")
      const allKeys = new Set([...kv.keys(), ...lists.keys()])
      return ["0", Array.from(allKeys).filter((key) => regex.test(key))]
    },
    async incr(key: string) {
      if (isExpired(key)) {
        kv.delete(key)
        expiry.delete(key)
      }
      const current = Number(kv.get(key) || "0") + 1
      kv.set(key, String(current))
      return current
    },
    async expire(key: string, seconds: number) {
      if (!kv.has(key) && !lists.has(key)) return 0
      expiry.set(key, Date.now() + seconds * 1000)
      return 1
    },
    async lpush(key: string, value: string) {
      if (isExpired(key)) {
        lists.delete(key)
        expiry.delete(key)
      }
      const arr = lists.get(key) || []
      arr.unshift(value)
      lists.set(key, arr)
      return arr.length
    },
    async ltrim(key: string, start: number, stop: number) {
      if (isExpired(key)) return
      const arr = lists.get(key) || []
      lists.set(key, arr.slice(start, stop + 1))
    },
    async lrange(key: string, start: string | number = 0, stop: string | number = -1) {
      if (isExpired(key)) return []
      const arr = lists.get(key) || []
      const s = Number(start)
      const e = Number(stop)
      if (e === -1) return arr.slice(s)
      return arr.slice(s, e + 1)
    },
    on() {
      return this
    },
  }
}

/**
 * Fábrica de clientes.
 * Devuelve el Mock en modo test o la instancia real en desarrollo/producción.
 */
const buildRedisClient = (): RedisLike => {
  if (process.env.NODE_ENV === "test") return createInMemoryRedis()

  const redisUrl = process.env.REDIS_URL
  const baseOpts = {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    connectTimeout: 5000,
    commandTimeout: 3000,
    retryStrategy(times: number) {
      if (!isRedisReady() || times > 5) {
        if (times > 5) {
          redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS
        }
        return null
      }
      return Math.min(times * 2000, 30000)
    },
    reconnectOnError(err: Error) {
      if (err.message.includes("max requests limit exceeded")) {
        redisCooldownUntil = Date.now() + REDIS_COOLDOWN_MS
        return false
      }
      return false
    },
    ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
    ...(process.env.REDIS_USERNAME ? { username: process.env.REDIS_USERNAME } : {}),
  }

  const client = redisUrl
    ? new Redis(redisUrl, baseOpts)
    : new Redis({
        host: process.env.REDIS_HOST || "127.0.0.1",
        port: Number(process.env.REDIS_PORT) || 6379,
        ...baseOpts,
      })

  client.on("error", (err) => {
    handleRedisError("client", err)
    if (
      err instanceof Error &&
      err.message.includes("max requests limit exceeded")
    ) {
      client.disconnect(false)
    }
  })

  return client
}

/** Instancia exportada para su consumo en la aplicación */
const redis: RedisLike = buildRedisClient()

export { redis }
