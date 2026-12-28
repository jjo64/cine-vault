/**
 * @file auth.ts
 * @description Esquemas de validación Zod para los flujos de autenticación y seguridad.
 * Define las reglas de integridad para el inicio de sesión, gestión de credenciales,
 * recuperación de cuentas y validación de factores múltiples (2FA).
 */

import { z } from "zod"

const RATING_PASSWORD_MSG = "La contraseña debe tener al menos 8 caracteres"

/** Esquema para la validación de credenciales en el inicio de sesión estándar */
export const loginSchema = z.object({
  username: z.string().min(1, "El nombre de usuario o email es requerido"),
  password: z.string().min(1, "La contraseña es requerida"),
})

/** Esquema para la solicitud inicial de recuperación de contraseña */
export const forgotPasswordSchema = z.object({
  email: z.string().email("Debe proporcionar un correo electrónico válido"),
})

/** Esquema para el establecimiento de una nueva contraseña mediante token de recuperación */
export const resetPasswordSchema = z.object({
  token: z.string().min(1, "El token de recuperación es requerido"),
  password: z.string().min(8, RATING_PASSWORD_MSG),
})

/** Esquema para el cambio voluntario de contraseña desde el perfil de usuario */
export const changePasswordSchema = z.object({
  contrasenaActual: z.string().min(1, "Debe introducir su contraseña actual"),
  contrasenaNueva: z.string().min(8, RATING_PASSWORD_MSG),
})

/** Esquema para la activación inicial del segundo factor (2FA) */
export const twoFAConfirmSchema = z.object({
  codigo: z
    .string()
    .trim()
    .length(6, "El código TOTP debe tener exactamente 6 dígitos"),
})

/**
 * Esquema para la verificación del 2FA durante el flujo de Login.
 * Soporta códigos TOTP (6 dígitos) y códigos de recuperación (XXXX-XXXX).
 */
export const twoFAVerifySchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(6, "El código debe tener al menos 6 caracteres")
    .max(16, "El código es demasiado largo")
    .refine(
      (val) => /^\d{6}$/.test(val) || /^[a-zA-Z0-9]{4}-?[a-zA-Z0-9]{4}$/.test(val),
      "Formato de código 2FA o de recuperación inválido"
    ),
  tokenTemporal: z.string().min(1, "El token de sesión temporal es requerido"),
  rememberDevice: z.boolean().optional(),
})

/** Esquema para la invalidación/revocación de sesiones activas */
export const revokeSessionParamsSchema = z.object({
  id: z.string().min(1, "El identificador de sesión es requerido"),
})

// Tipado exportado deducido
export type LoginDTO = z.infer<typeof loginSchema>
export type TwoFAVerifyDTO = z.infer<typeof twoFAVerifySchema>
export type ChangePasswordDTO = z.infer<typeof changePasswordSchema>
