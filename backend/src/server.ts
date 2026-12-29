/**
 * @file server.ts
 * @description Punto de entrada principal para el backend de CineVault.
 * Configura el servidor Express, orquestra los middlewares de seguridad y
 * optimización, establece la conexión de WebSockets (Socket.io),
 * define la arquitectura de rutas de la API y arranca las tareas programadas.
 */

import "dotenv/config"
import express from "express"
import cors from "cors"
import helmet from "helmet"
import cookieParser from "cookie-parser"
import compression from "compression"
import crypto from "crypto"
import path from "path"
import fs from "fs"
import { fileURLToPath } from "url"
import cron from "node-cron"
import { createServer } from "http"
import "./config/passport.config.js"
import passport from "passport"

// --- Importación de Rutas de la API ---
import rutasAuth from "./routes/auth.routes.js"
import rutasUsuarios from "./routes/users.routes.js"
import rutasPeliculas from "./routes/movies.routes.js"
import rutasDiario from "./routes/diary.routes.js"
import rutasWatchlist from "./routes/watchlist.routes.js"
import rutasVault from "./routes/vault.routes.js"
import rutasListas from "./routes/lists.routes.js"
import rutasResenas from "./routes/reviews.routes.js"
import rutasBusqueda from "./routes/search.routes.js"
import rutasPagos from "./routes/payments.routes.js"
import rutasRbac from "./routes/rbac.routes.js"
import rutasInformacion from "./routes/information.routes.js"
import rutasFavorities from "./routes/favorities.routes.js"
import rutasSettings from "./routes/settings.routes.js"
import rutasNotificaciones from "./routes/notifications.routes.js"
import rutasSeo from "./routes/seo.routes.js"
import rutasDirectors from "./routes/directors.routes.js"
import rutasMentiras from "./routes/mentiras.routes.js"
import rutasArcos from "./routes/arcos.routes.js"
import rutasActivity from "./routes/activity.routes.js"
import rutasFeed from "./routes/feed.routes.js"
import rutasRecommendations from "./routes/recommendations.routes.js"
import rutasReports from "./routes/reports.routes.js"
import rutasPersons from "./routes/persons.routes.js"
import rutasSubscriptions from "./routes/subscriptions.routes.js"
import rutasStats from "./routes/stats.routes.js"
import rutasTVTracking from "./routes/tvTracking.routes.js"

// --- Middlewares de Soporte ---
import { manejadorErrores } from "./middlewares/error.middlewares.js"
import { limitadorGlobal } from "./middlewares/rateLimit.middleware.js"
import { seoHeaders } from "./middlewares/seoHeaders.js"

// --- Librerías y Utilidades ---
import { limpiarUsuariosNoVerificados } from "./lib/jobs.js"
import { initSocketIO } from "./config/socketio.config.js"
import { ensureTVTrackingTables } from "./services/tvTracking.services.js"

// --- Documentación Swagger ---
import swaggerUi from "swagger-ui-express"
import { swaggerSpec } from "../docs/swagger.js"

// Configuración de rutas para ES Modules (sustituto de __dirname)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const publicPath = path.resolve(__dirname, "../../frontend/dist")

// Inicialización de la aplicación y el servidor HTTP
const app = express()
const httpServer = createServer(app)
initSocketIO(httpServer)

// Configuración de proxy para despliegues tras balanceadores de carga (Cloudflare + Render/Railway)
app.set("trust proxy", process.env.NODE_ENV === "production" ? 2 : 1)

const PUERTO = process.env.PORT || 3000

// Validaciones críticas de entorno antes del arranque
if (!process.env.JWT_SECRET)
  throw new Error("CRÍTICO: JWT_SECRET no definido en el entorno.")
if (!process.env.API_KEY_TMDB)
  throw new Error("CRÍTICO: API_KEY_TMDB no definido en el entorno.")

const timingSafeSecretMatch = (incoming: string, expected: string): boolean => {
  const a = Buffer.from(incoming)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

/**
 * 0. Validación de Origen Exclusivo vía Cloudflare (CF_PROXY_SECRET)
 * Bloquea tráfico directo al dominio de Render/Railway que intente saltarse el WAF.
 */
const CF_PROXY_SECRET = process.env.CF_PROXY_SECRET?.trim()
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== "production" || !CF_PROXY_SECRET) {
    return next()
  }

  if (req.path === "/health" || req.path === "/api/health") {
    return next()
  }

  const incomingSecret = req.headers["x-origin-secret"]
  if (
    typeof incomingSecret !== "string" ||
    !timingSafeSecretMatch(incomingSecret, CF_PROXY_SECRET)
  ) {
    return res.status(403).json({ error: "Forbidden" })
  }

  next()
})

/**
 * 1. Middlewares de Optimización y Seguridad Base
 */
app.use(compression()) // Comprime las respuestas HTTP para mejorar el rendimiento
app.use(
  helmet({
    contentSecurityPolicy: false, // Se configura manualmente abajo para mayor granularidad
  })
)

/**
 * 2. Configuración Robusta de CORS y Lista de Orígenes Permitidos
 */
const normalizeOrigin = (value: string) => value.trim().replace(/\/+$/, "")
const configuredOrigins = String(process.env.FRONTEND_URLS || "")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean)

const frontendUrl = String(process.env.FRONTEND_URL || "").trim()
const localDevOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5000",
  "http://localhost:3000",
]

const allowedOrigins = new Set(
  [
    ...configuredOrigins,
    ...(frontendUrl ? [frontendUrl] : []),
    ...(process.env.NODE_ENV === "production" ? [] : localDevOrigins),
  ].map(normalizeOrigin)
)

const cspConnectOrigins = Array.from(allowedOrigins).join(" ")

/**
 * 3. Políticas de Seguridad (CSP y Frame Options)
 */
app.use((req, res, next) => {
  res.setHeader("X-Frame-Options", "SAMEORIGIN")
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; " +
      "script-src 'self' 'unsafe-inline' https://*.stripe.com; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "img-src 'self' https://image.tmdb.org https://res.cloudinary.com https://lh3.googleusercontent.com https://avatars.githubusercontent.com data: blob:; " +
      `connect-src 'self' ${cspConnectOrigins} ws: wss: https://*.stripe.com; ` +
      "frame-src 'self' https://*.stripe.com; " +
      "object-src 'none'; base-uri 'self';"
  )
  next()
})

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true) // Permite herramientas de test / server-to-server

      if (allowedOrigins.has(normalizeOrigin(origin))) {
        return callback(null, true)
      }

      console.warn(
        "Seguridad: Intento de acceso bloqueado por CORS desde:",
        origin
      )
      return callback(new Error("Acceso no permitido por la política CORS"))
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true, // Permite el intercambio de cookies de sesión
  })
)

/**
 * 4. Middlewares de Utilidad, Parsing y Protección Anti-CSRF
 */
app.use(seoHeaders) // Inyecta headers optimizados para rastreadores
app.use(limitadorGlobal) // Prevención de ataques de fuerza bruta (Rate-limit)

// Stripe Webhook requiere el cuerpo en formato raw para validar firmas criptográficas
app.use("/api/payments/webhook", express.raw({ type: "application/json" }))

// Límite ampliado únicamente para subida de avatar en base64
const avatarJsonParser = express.json({ limit: "8mb" })
app.use("/api/settings/avatar", avatarJsonParser)
app.use("/api/users/me/banner", avatarJsonParser)

app.use(express.json({ limit: "1mb" })) // Límite global contenido para evitar DoS por payload
app.use(cookieParser()) // Habilita la lectura de cookies firmadas
app.disable("x-powered-by") // Oculta la cabecera Express por seguridad

// Protección CSRF para mutaciones autenticadas exclusivamente vía cookies
app.use((req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return next()
  }

  if (req.path === "/api/payments/webhook") {
    return next()
  }

  const hasBearerAuth =
    typeof req.headers.authorization === "string" &&
    req.headers.authorization.startsWith("Bearer ")
  const hasSessionCookie = Boolean(
    req.cookies?.access_token || req.cookies?.refresh_token
  )

  if (!hasBearerAuth && hasSessionCookie) {
    const rawOrigin = req.headers.origin
    const rawReferer = req.headers.referer
    let requestOrigin = ""

    if (typeof rawOrigin === "string" && rawOrigin.trim()) {
      requestOrigin = normalizeOrigin(rawOrigin)
    } else if (typeof rawReferer === "string" && rawReferer.trim()) {
      try {
        requestOrigin = normalizeOrigin(new URL(rawReferer).origin)
      } catch {
        requestOrigin = ""
      }
    }

    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      return res.status(403).json({
        error: {
          code: "CSRF_FORBIDDEN",
          message: "Origen de solicitud no autorizado",
        },
      })
    }
  }

  next()
})

/**
 * 5. Tareas Programadas, Autenticación y Diagnóstico
 */
cron.schedule("0 * * * *", limpiarUsuariosNoVerificados) // Mantenimiento cada hora

// Middleware de diagnóstico para depurar 404s
if (process.env.NODE_ENV !== "production") {
  app.use((req, _res, next) => {
    if (req.path.startsWith("/api")) {
      console.log(`[API Request] ${req.method} ${req.path}`)
    }
    next()
  })
}

app.use(passport.initialize())

/**
 * 6. Definición de Rutas de la API
 */

// Healthchecks básicos
app.get(["/health", "/api/health"], (req, res) => {
  res.json({ message: "API CineVault operacional", status: "OK" })
})

// Documentación interactiva (Swagger) — deshabilitada en producción salvo habilitación explícita
if (
  process.env.NODE_ENV !== "production" ||
  process.env.ENABLE_SWAGGER === "true"
) {
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec))
}

// Mapeo de routers por módulo funcional
app.use("/", rutasSeo)
app.use("/api/auth", rutasAuth)
app.use("/api/users", rutasUsuarios)
app.use("/api/movies", rutasPeliculas)
app.use("/api/search", rutasBusqueda)
app.use("/api/diary", rutasDiario)
app.use("/api/watchlist", rutasWatchlist)
app.use("/api/vault", rutasVault)
app.use("/api/lists", rutasListas)
app.use("/api/reviews", rutasResenas)
app.use("/api/payments", rutasPagos)
app.use("/api/subscriptions", rutasSubscriptions)
app.use("/api/stats", rutasStats)
app.use("/api/rbac", rutasRbac)
app.use("/api/information", rutasInformacion)
app.use("/api/favorites", rutasFavorities)
app.use("/api/settings", rutasSettings)
app.use("/api/notifications", rutasNotificaciones)
app.use("/api/directors", rutasDirectors)
app.use("/api/mentiras", rutasMentiras)
app.use("/api/arcos", rutasArcos)
app.use("/api/activity", rutasActivity)
app.use("/api/feed", rutasFeed)
app.use("/api/recommendations", rutasRecommendations)
app.use("/api/reports", rutasReports)
app.use("/api/persons", rutasPersons)
app.use("/api/tv", rutasTVTracking)

/**
 * 7. Servido de Archivos Estáticos y SPA Catch-all
 * Se registra al final para que las rutas de la API tengan prioridad.
 */
const shouldServeStatic =
  process.env.NODE_ENV === "production" || process.env.SERVE_STATIC === "true"
const hasFrontendDist = fs.existsSync(path.join(publicPath, "index.html"))

if (shouldServeStatic && hasFrontendDist) {
  app.use(
    express.static(publicPath, {
      maxAge: "1y",
      etag: true,
      index: false,
    })
  )

  // SPA Catch-all: Envía index.html para cualquier ruta que no sea de la API o sitemap
  app.use((req, res, next) => {
    if (req.path.startsWith("/api") || req.path.includes(".")) {
      return next()
    }
    res.sendFile(path.join(publicPath, "index.html"))
  })
} else if (shouldServeStatic && !hasFrontendDist) {
  console.warn(
    `[Static] Se omitio el servido SPA porque no existe index.html en ${publicPath}`
  )
}

/**
 * 8. Middleware Centralizado de Manejo de Errores (SIEMPRE AL FINAL)
 */
app.use(manejadorErrores)

/**
 * Arranque del Servidor
 */
httpServer.listen(PUERTO, () => {
  console.log(`\n-----------------------------------------------------------`)
  console.log(`Bóveda Cinematográfica Abierta: http://localhost:${PUERTO}`)
  console.log(`Entorno: ${process.env.NODE_ENV || "development"}`)
  console.log(`-----------------------------------------------------------\n`)

  ensureTVTrackingTables().catch((err) => {
    console.warn("[TVTracking] No se pudieron verificar tablas al arranque:", err?.message || err)
  })
})
