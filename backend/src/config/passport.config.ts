/**
 * @file passport.config.ts
 * @description Configuración de estrategias de autenticación mediante Passport.js.
 * Implementa la integración con Google OAuth 2.0 para permitir el inicio
 * de sesión social en CineVault.
 */

import passport from "passport"
import { Strategy as GoogleStrategy } from "passport-google-oauth20"
import { prisma } from "../lib/prisma.js"
import { randomBytes } from "crypto"

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim()
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()

/**
 * Estrategia de Google OAuth.
 * Se registra únicamente cuando las credenciales están configuradas para no
 * bloquear el arranque en desarrollo local.
 */
if (googleClientId && googleClientSecret) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: googleClientId,
        clientSecret: googleClientSecret,
        callbackURL:
          process.env.GOOGLE_REDIRECT_URI ||
          `${process.env.BACKEND_URL}/api/auth/google/callback`,
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const primaryEmail = profile.emails?.[0]
          const email = primaryEmail?.value
          const isEmailVerified =
            (primaryEmail as { verified?: boolean } | undefined)?.verified !==
              false &&
            (profile as { _json?: { email_verified?: boolean } })._json
              ?.email_verified !== false

          if (!email || !isEmailVerified) {
            throw new Error(
              "El perfil de Google no contiene un correo electrónico verificado"
            )
          }

          // 1. Intentamos localizar al usuario por su email
          let usuario = await prisma.users.findUnique({ where: { email } })

          // 2. Si el usuario no existe, creamos una nueva cuenta verificada automáticamente
          if (!usuario) {
            const baseUsername =
              (profile.displayName || email.split("@")[0] || "cinephile")
                .replace(/[^a-zA-Z0-9_]/g, "_")
                .slice(0, 32) || "cinephile"
            const existingByName = await prisma.users.findUnique({
              where: { username: baseUsername },
              select: { id: true },
            })
            const finalUsername = existingByName
              ? `${baseUsername.slice(0, 24)}_${randomBytes(3).toString("hex")}`
              : baseUsername

            usuario = await prisma.users.create({
              data: {
                email,
                username: finalUsername,
                // Asignamos un password aleatorio inalcanzable para cuentas OAuth
                password: randomBytes(32).toString("hex"),
                google_id: profile.id,
                is_verified: true, // Google ya garantiza la veracidad del correo
              },
            })
          }
          // 3. Si existe pero no tiene Google ID, vinculamos la cuenta actual de forma segura
          else if (!usuario.google_id) {
            usuario = await prisma.users.update({
              where: { email },
              data: {
                google_id: profile.id,
                ...(usuario.is_verified
                  ? {}
                  : {
                      is_verified: true,
                      password: randomBytes(32).toString("hex"),
                    }),
              },
            })
          }

          return done(null, usuario)
        } catch (error) {
          console.error("Error en flujo Passport-Google:", error)
          return done(error)
        }
      }
    )
  )
} else if (process.env.NODE_ENV !== "test") {
  console.warn(
    "[Auth] Google OAuth deshabilitado: faltan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET."
  )
}
