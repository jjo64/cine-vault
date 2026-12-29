/**
 * @file socketio.config.ts
 * @description Configuración y orquestación de WebSockets mediante Socket.io.
 * Gestiona la comunicación en tiempo real para notificaciones, actualizaciones
 * de feed y presencia de usuarios en CineVault.
 */

import { Server } from "socket.io"
import { Server as HttpServer } from "http"
import jwt from "jsonwebtoken"
import type { PayloadAcceso } from "../middlewares/auth.middlewares.js"

/**
 * Mapa de persistencia en memoria para relacionar IDs de usuario con IDs de socket.
 * Permite emitir eventos dirigidos a usuarios específicos (unicast).
 */
export const usuariosConectados = new Map<number, string>()

/** Instancia global de Socket.io accesible desde otros controladores */
export let io: Server

const parseCookieToken = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null
  const parts = cookieHeader.split(";")
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=")
    if (k === name) {
      return decodeURIComponent(rest.join("="))
    }
  }
  return null
}

/**
 * Inicializa la instancia de Socket.io vinculada al servidor HTTP principal.
 * Configura las políticas de CORS, autenticación JWT y los listeners de conexión/desconexión.
 *
 * @param httpServer - Servidor Node.js HTTP ya inicializado.
 * @returns La instancia de Socket.io configurada.
 */
export const initSocketIO = (httpServer: HttpServer) => {
  const localDevOrigins =
    process.env.NODE_ENV === "production"
      ? []
      : [
          "http://localhost:5000",
          "http://127.0.0.1:5000",
          "http://localhost:5173",
          "http://127.0.0.1:5173",
          "http://localhost:3000",
        ]

  const configuredOrigins = Array.from(
    new Set(
      [
        ...(process.env.FRONTEND_URLS
          ? process.env.FRONTEND_URLS.split(",")
          : []),
        ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
        ...localDevOrigins,
      ]
        .map((url) => url.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    )
  )

  io = new Server(httpServer, {
    cors: {
      origin: configuredOrigins,
      credentials: true,
    },
  })

  io.use((socket, next) => {
    try {
      const authTokenRaw =
        typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token.trim()
          : ""
      const headerAuth =
        typeof socket.handshake.headers?.authorization === "string"
          ? socket.handshake.headers.authorization.trim()
          : ""
      const bearer = headerAuth.startsWith("Bearer ")
        ? headerAuth.slice(7).trim()
        : ""
      const cookieToken = parseCookieToken(
        socket.handshake.headers?.cookie,
        "access_token"
      )

      const token =
        (authTokenRaw.startsWith("Bearer ")
          ? authTokenRaw.slice(7).trim()
          : authTokenRaw) ||
        bearer ||
        cookieToken

      if (!token || !process.env.JWT_SECRET) {
        return next(new Error("Unauthorized"))
      }

      const payload = jwt.verify(token, process.env.JWT_SECRET) as PayloadAcceso
      if (
        !payload ||
        typeof payload.user_id !== "number" ||
        payload.two_factor_pending === true ||
        (payload.token_type && payload.token_type !== "access")
      ) {
        return next(new Error("Unauthorized"))
      }

      socket.data.userId = payload.user_id
      next()
    } catch {
      next(new Error("Unauthorized"))
    }
  })

  io.on("connection", (socket) => {
    const authenticatedUserId = socket.data.userId as number
    usuariosConectados.set(authenticatedUserId, socket.id)

    /**
     * Compatibilidad con el evento legacy del cliente: ignora el userId enviado
     * por el cliente y vincula únicamente el usuario verificado por JWT.
     */
    socket.on("registrar_usuario", () => {
      usuariosConectados.set(authenticatedUserId, socket.id)
    })

    /**
     * Limpieza de la tabla de mapeo al perder la conexión física del cliente.
     */
    socket.on("disconnect", () => {
      if (usuariosConectados.get(authenticatedUserId) === socket.id) {
        usuariosConectados.delete(authenticatedUserId)
      }
    })
  })

  return io
}
