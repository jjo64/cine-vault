/**
 * @file diary.ts
 * @description Esquemas de validación Zod para el Diario de Visionado personal.
 * Define las reglas de integridad para registrar cuándo y bajo qué circunstancias
 * un usuario ha visionado una obra cinematográfica.
 */

import { z } from "zod"

/**
 * Esquema para la creación de una nueva entrada en el diario.
 * Permite capturar la película, la fecha de visionado y notas privadas opcionales.
 */
export const crearEntradaDiarioSchema = z.object({
  movie_id: z.coerce
    .number({ error: "movie_id debe ser un número" })
    .int("movie_id debe ser un entero")
    .positive("movie_id debe ser positivo"),
  media_type: z.enum(["movie", "tv"]).optional().default("movie"),
  watched_date: z
    .string()
    .date({
      message: "La fecha de visionado debe seguir el formato YYYY-MM-DD",
    })
    .optional(),
  notes: z
    .string()
    .max(1000, "Las notas personales no pueden superar los 1000 caracteres")
    .optional(),
})

/** Esquema para validar consultas filtradas por el ID de un usuario específico */
export const diaryUserParamsSchema = z.object({
  id_user: z.coerce
    .number()
    .int()
    .positive("El identificador del usuario debe ser mayor a cero"),
})

/** Esquema para validar el acceso o borrado de una entrada específica del diario por su ID */
export const diaryIdParamsSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive("El identificador de la entrada debe ser mayor a cero"),
})

/** Esquema para validar una película dentro de una sesión del diario */
const sessionEntryItemSchema = z.union([
  z.coerce
    .number({ error: "movie_id debe ser un número" })
    .int("movie_id debe ser un entero")
    .positive("movie_id debe ser positivo"),
  z
    .object({
      movie_id: z.coerce.number().int().positive().optional(),
      tmdbId: z.coerce.number().int().positive().optional(),
      media_type: z.enum(["movie", "tv"]).optional(),
      mediaType: z.enum(["movie", "tv"]).optional(),
      rating: z.coerce
        .number()
        .min(0)
        .max(5)
        .refine((v) => v === 0 || Math.round(v * 2) === v * 2, {
          message: "La calificación debe ir en pasos de 0.5",
        })
        .optional()
        .nullable(),
    })
    .refine((entry) => Boolean(entry.movie_id || entry.tmdbId), {
      message: "Cada película debe incluir movie_id o tmdbId",
    }),
])

/**
 * Esquema para crear una sesión de visionado (Individual, Doble función,
 * Sesión triple o Maratón) con una o más películas en la misma fecha.
 */
export const crearSesionDiarioSchema = z
  .object({
    type: z.enum(["single", "double", "triple", "marathon"]).optional(),
    session_type: z.enum(["single", "double", "triple", "marathon"]).optional(),
    date: z
      .string()
      .date({
        message: "La fecha de la sesión debe seguir el formato YYYY-MM-DD",
      })
      .optional(),
    has_order: z.boolean().optional(),
    mood: z.string().trim().max(50).optional().nullable(),
    stage: z.string().trim().max(100).optional().nullable(),
    note: z
      .string()
      .trim()
      .max(2000, "La nota de sesión no puede superar los 2000 caracteres")
      .optional()
      .nullable(),
    entries: z
      .array(sessionEntryItemSchema)
      .min(1, "Debes incluir al menos una película o serie")
      .max(20, "Máximo 20 títulos por sesión"),
  })
  .superRefine((data, ctx) => {
    const requestedType = data.type || data.session_type
    const count = data.entries.length
    if (!requestedType) return

    const invalid =
      (requestedType === "single" && count !== 1) ||
      (requestedType === "double" && count !== 2) ||
      (requestedType === "triple" && count !== 3) ||
      (requestedType === "marathon" && count < 4)

    if (invalid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entries"],
        message:
          requestedType === "double"
            ? "Una doble función requiere exactamente 2 títulos"
            : requestedType === "triple"
              ? "Una sesión triple requiere exactamente 3 títulos"
              : requestedType === "marathon"
                ? "Una maratón requiere al menos 4 títulos"
                : "Una sesión individual requiere exactamente 1 título",
      })
    }
  })

// Tipado exportado deducido de los esquemas para uso en controladores
export type DiaryUserParamsDTO = z.infer<typeof diaryUserParamsSchema>
export type DiaryIdParamsDTO = z.infer<typeof diaryIdParamsSchema>
export type CrearEntradaDiarioDTO = z.infer<typeof crearEntradaDiarioSchema>
export type CrearSesionDiarioDTO = z.infer<typeof crearSesionDiarioSchema>
