/**
 * @file tvTracking.ts
 * @description Esquemas de validación Zod para el seguimiento de series por episodios,
 * favoritos por temporada, puntuaciones y comentarios individuales por capítulo.
 */

import { z } from "zod"

export const tvIdParamsSchema = z.object({
  tvId: z.coerce.number().int().positive("ID de serie inválido"),
})

export const tvSeasonParamsSchema = z.object({
  tvId: z.coerce.number().int().positive("ID de serie inválido"),
  seasonNumber: z.coerce
    .number()
    .int()
    .min(0, "Número de temporada inválido")
    .max(200),
})

export const tvCommentParamsSchema = z.object({
  commentId: z.coerce.number().int().positive("ID de comentario inválido"),
})

export const tvUsernameParamsSchema = z.object({
  username: z.string().trim().min(1, "Usuario inválido").max(60),
})

export const toggleEpisodeSchema = z.object({
  season_number: z.coerce.number().int().min(0).max(200),
  episode_number: z.coerce.number().int().positive().max(2000),
  watched: z.boolean().optional(),
})

export const favoriteEpisodeSchema = z.object({
  episode_number: z.coerce.number().int().positive().max(2000),
})

export const rateEpisodeSchema = z.object({
  season_number: z.coerce.number().int().min(0).max(200),
  episode_number: z.coerce.number().int().positive().max(2000),
  rating: z.coerce
    .number({ error: "El rating debe ser un valor numérico" })
    .min(0.5, "La calificación mínima es 0.5 estrellas")
    .max(5, "La calificación máxima es 5 estrellas")
    .refine((n) => Number.isFinite(n) && (n * 2) % 1 === 0, {
      message: "La calificación debe progresar en incrementos de 0.5",
    }),
})

export const createEpisodeCommentSchema = z.object({
  season_number: z.coerce.number().int().min(0).max(200),
  episode_number: z.coerce.number().int().positive().max(2000),
  content: z
    .string()
    .trim()
    .min(1, "El comentario no puede estar vacío")
    .max(1500, "El comentario no puede superar los 1500 caracteres"),
})

export type TVIdParamsDTO = z.infer<typeof tvIdParamsSchema>
export type TVSeasonParamsDTO = z.infer<typeof tvSeasonParamsSchema>
export type TVCommentParamsDTO = z.infer<typeof tvCommentParamsSchema>
export type TVUsernameParamsDTO = z.infer<typeof tvUsernameParamsSchema>
export type ToggleEpisodeDTO = z.infer<typeof toggleEpisodeSchema>
export type FavoriteEpisodeDTO = z.infer<typeof favoriteEpisodeSchema>
export type RateEpisodeDTO = z.infer<typeof rateEpisodeSchema>
export type CreateEpisodeCommentDTO = z.infer<typeof createEpisodeCommentSchema>
