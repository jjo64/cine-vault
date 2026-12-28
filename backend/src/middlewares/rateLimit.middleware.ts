/**
 * @file rateLimit.middleware.ts
 * @description Capa de protección contra abusos de red y ataques de fuerza bruta.
 * Implementa una jerarquía de limitación de tasa (Rate Limiting) con cuatro niveles
 * de severidad, integrando Redis como almacenamiento distribuido para garantizar
 * que los contadores de bloqueo sean persistentes y precisos.
 */

import rateLimit from "express-rate-limit"
import {
  RateLimiterMemory,
  RateLimiterRedis,
} from "rate-limiter-flexible"
import type { Request } from "express"
import { handleRedisError, redis } from "../lib/redis.js"
import { checkIPSpike } from "../services/security.services.js"
import { TooManyRequestsError } from "../errors/AppErrors.js"

const isProduction = process.env.NODE_ENV === "production"

/**
 * Resuelve la IP real del cliente priorizando la cabecera CF-Connecting-IP
 * únicamente si la petición pasó la validación de Cloudflare (o en fallback req.ip).
 */
export const getClientIp = (req: Request): string => {
  const cfSecret = process.env.CF_PROXY_SECRET
  const cfIp = req.headers["cf-connecting-ip"]
  if (
    (!cfSecret || req.headers["x-origin-secret"] === cfSecret) &&
    typeof cfIp === "string" &&
    cfIp.trim()
  ) {
    return cfIp.trim()
  }
  return req.ip || req.socket?.remoteAddress || "unknown"
}

const isRateLimiterRejection = (err: unknown): boolean =>
  Boolean(err && typeof err === "object" && "msBeforeNext" in err)

/**
 * 1. LIMITADOR GLOBAL (Escrituras y Lecturas separadas)
 * Aplica restricción tanto a mutaciones como a GET para frenar scrapers y bots.
 */
export const limitadorGlobal = rateLimit({
  windowMs: 15 * 60 * 1000, // Ventana de observación: 15 minutos
  max: (req) =>
    ["GET", "HEAD", "OPTIONS"].includes(req.method) ? 600 : 200,
  standardHeaders: true, // Expone cabeceras informativas RateLimit-*
  legacyHeaders: false,
  keyGenerator: (req) => getClientIp(req),
  skip: (req) =>
    !isProduction ||
    req.path === "/api/health" ||
    req.path === "/api/payments/webhook",
  message: {
    error: {
      code: "RATE_LIMIT",
      message:
        "Se ha detectado un volumen inusual de peticiones. Inténtelo de nuevo en 15 minutos.",
    },
  },
})

/**
 * 2. LIMITADOR ESTRICTO (Autenticación)
 * Diseñado específicamente para proteger rutas críticas (Login, 2FA, Registro)
 * contra ataques de fuerza bruta y diccionarios, con insuranceLimiter en memoria.
 */
const authMemoryFallback = new RateLimiterMemory({
  points: 5,
  duration: 15 * 60,
  blockDuration: 15 * 60,
})

const limiterRedis = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:auth", // Espacio de nombres en Redis
  points: 5, // Límite de 5 intentos fallidos
  duration: 15 * 60, // Reinicio de contador tras 15 minutos
  blockDuration: 15 * 60, // Duración del bloqueo tras exceder el límite
  insuranceLimiter: authMemoryFallback,
})

/**
 * Middleware que consume puntos de cuota para acciones de autenticación.
 */
export const limitadorAuth = async (
  req: import("express").Request,
  res: import("express").Response,
  next: import("express").NextFunction
) => {
  if (!isProduction) return next()

  const key = `${getClientIp(req)}:${req.path}`
  try {
    await limiterRedis.consume(key)
    next()
  } catch (err) {
    if (isRateLimiterRejection(err)) {
      return res.status(429).json({
        error: {
          code: "BRUTE_FORCE_BLOCKED",
          message:
            "Se han detectado demasiados intentos de acceso fallidos. Su IP ha sido bloqueada temporalmente.",
        },
      })
    }

    handleRedisError("limitadorAuth", err)
    try {
      await authMemoryFallback.consume(key)
      next()
    } catch {
      return res.status(429).json({
        error: {
          code: "BRUTE_FORCE_BLOCKED",
          message:
            "Se han detectado demasiados intentos de acceso fallidos. Su IP ha sido bloqueada temporalmente.",
        },
      })
    }
  }
}

/**
 * 3. LIMITADOR DE ENVÍO DE CORREOS
 * Previene el abuso de los servicios de notificaciones (Spam de verificación de email).
 */
const emailMemoryFallback = new RateLimiterMemory({
  points: 3,
  duration: 60 * 60,
  blockDuration: 60 * 60,
})

const limiterEmail = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "rl:email",
  points: 3, // Máximo 3 emails por hora
  duration: 60 * 60,
  blockDuration: 60 * 60,
  insuranceLimiter: emailMemoryFallback,
})

export const limitadorEmail = async (
  req: import("express").Request,
  res: import("express").Response,
  next: import("express").NextFunction
) => {
  if (!isProduction) return next()

  const ip = getClientIp(req)
  try {
    await limiterEmail.consume(ip)
    next()
  } catch (err) {
    if (isRateLimiterRejection(err)) {
      return res.status(429).json({
        error: {
          code: "EMAIL_LIMIT",
          message:
            "Límite de envío de correos alcanzado. Por favor, espere una hora.",
        },
      })
    }

    handleRedisError("limitadorEmail", err)
    try {
      await emailMemoryFallback.consume(ip)
      next()
    } catch {
      return res.status(429).json({
        error: {
          code: "EMAIL_LIMIT",
          message:
            "Límite de envío de correos alcanzado. Por favor, espere una hora.",
        },
      })
    }
  }
}

/**
 * 4. LIMITADOR ANTI-SPIKE
 * Protege contra ráfagas rápidas de peticiones de escritura (scripts automatizados).
 * Utiliza una heurística de monitoreo en tiempo real sobre la IP.
 */
export const limitarSpikesIP = async (
  req: import("express").Request,
  res: import("express").Response,
  next: import("express").NextFunction
) => {
  try {
    // Si se detecta un pico sospechoso en la ventana de segundos actual
    if (await checkIPSpike(getClientIp(req))) {
      throw new TooManyRequestsError(
        "Se detectó una actividad inusualmente rápida. Por favor, reduzca la velocidad."
      )
    }
    next()
  } catch (error) {
    next(error)
  }
}
