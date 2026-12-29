/**
 * @file diary.services.ts
 * @description Capa de servicios para la gestión del "Diario de Visionado" (Letterboxd-style).
 * Implementa la lógica de registro cronológico de películas, validación de duplicados
 * diarios y orquestación de caché para optimizar la carga del feed personal.
 */

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../errors/AppErrors.js"
import { getCache, invalidateKeys, setCache } from "../lib/cache.js"
import { diaryRepository } from "../repositories/DiaryRepository.js"
import type {
  CrearEntradaDiarioDTO,
  CrearSesionDiarioDTO,
} from "../schemas/diary.js"
import { ensureMovieRefId } from "./movieRef.services.js"
import { ReviewMediaType } from "@prisma/client"
import { standardizeToMidnight } from "../utils/date.utils.js"
import { checkAndAwardAutomaticBadges } from "./badges.services.js"

// --- Constantes de Caché ---

const diarioCacheKey = (userId: number) => `diary:feed:v2:${userId}`
const movieAggregateKey = (movieId: number) => `movie:agg:${movieId}`

// --- Funciones de Utilidad y Apoyo ---

/**
 * Normaliza una fecha ISO o retorna la fecha actual sin componentes de tiempo.
 */
const normalizarFecha = (iso?: string) => standardizeToMidnight(iso)

/**
 * Gestiona la invalidación de claves de caché ante mutaciones en el diario.
 */
const invalidateCacheForDiary = async (userId: number, movieId: number) => {
  await invalidateKeys([diarioCacheKey(userId), movieAggregateKey(movieId)])
}

/**
 * Implementa la regla de negocio de evitar múltiples registros de la misma
 * película por el mismo usuario en el mismo día natural.
 */
const crearDiarioUnicoPorDia = async (
  userId: number,
  data: CrearEntradaDiarioDTO
) => {
  const mediaType =
    (data.media_type as ReviewMediaType) || ReviewMediaType.movie
  const movieId = await ensureMovieRefId(data.movie_id, mediaType)
  const watchedDate = normalizarFecha(data.watched_date)

  const existente = await diaryRepository.findByUserMovieDate(
    userId,
    movieId,
    watchedDate
  )

  if (existente) {
    throw new ConflictError("Ya registraste esta película en ese día")
  }

  const entry = await diaryRepository.create(userId, {
    ...data,
    movie_id: movieId,
    media_type: mediaType,
    watched_date: watchedDate.toISOString().slice(0, 10),
  })

  await invalidateCacheForDiary(userId, movieId)

  // Gamificación: Verificar si el usuario ha ganado insignias tras este registro
  checkAndAwardAutomaticBadges(userId).catch((err) => {
    console.error(
      "[Gamificación] Error al procesar insignias post-diario:",
      err
    )
  })

  return entry
}

// --- Servicios Principales ---

/**
 * Recupera el historial cronológico del usuario, empleando una capa de caché de Redis.
 */
export const obtenerDiarioService = async (userId: number) => {
  const cacheKey = diarioCacheKey(userId)
  const cached =
    await getCache<
      Awaited<ReturnType<typeof diaryRepository.buildRichResponse>>
    >(cacheKey)

  if (cached) return cached

  const diario = await diaryRepository.buildRichResponse(userId)
  if (!diario) throw new NotFoundError("No se encontraron entradas de diario")

  await setCache(cacheKey, diario)
  return diario
}

/**
 * Crea una nueva entrada en el diario del usuario.
 */
export const crearEntradaDiarioService = (
  userId: number,
  data: CrearEntradaDiarioDTO
) => crearDiarioUnicoPorDia(userId, data)

/**
 * Elimina una entrada del diario, validando la propiedad y limpiando la caché asociada.
 */
export const eliminarEntradaDiarioService = async (
  userId: number,
  entradaId: number
) => {
  const entrada = await diaryRepository.findById(entradaId)
  if (!entrada) throw new NotFoundError("Entrada no encontrada")

  if (entrada.user_id !== userId) {
    throw new ForbiddenError("No tienes permiso para eliminar esta entrada")
  }

  await invalidateCacheForDiary(userId, entrada.movie_id)
  await diaryRepository.delete(entradaId)
}

/**
 * Recupera el registro cronológico basado en múltiples sesiones.
 */
export const obtenerSesionesDiarioService = async (userId: number) => {
  return await diaryRepository.findSessionsByUserId(userId)
}

/**
 * Crea una sesión que contiene una o múltiples películas en la misma fecha.
 */
export const crearSesionDiarioService = async (
  userId: number,
  data: CrearSesionDiarioDTO
) => {
  const watchedDate = normalizarFecha(data.date)

  const resolvedRaw = await Promise.all(
    data.entries.map(async (entry) => {
      const tmdbId =
        typeof entry === "number" ? entry : entry.tmdbId || entry.movie_id!
      const mediaType: ReviewMediaType =
        typeof entry === "object"
          ? ((entry.mediaType || entry.media_type || "movie") as ReviewMediaType)
          : "movie"
      const rating =
        typeof entry === "object" && entry.rating && entry.rating > 0
          ? Number(entry.rating)
          : null
      const movieRefId = await ensureMovieRefId(tmdbId, mediaType)
      return {
        movie_id: movieRefId,
        media_type: mediaType,
        rating,
      }
    })
  )

  const seenMovies = new Set<number>()
  const resolvedEntries = resolvedRaw.filter((entry) => {
    if (seenMovies.has(entry.movie_id)) return false
    seenMovies.add(entry.movie_id)
    return true
  })

  const inferredType =
    data.session_type ||
    data.type ||
    (resolvedEntries.length >= 4
      ? "marathon"
      : resolvedEntries.length === 3
        ? "triple"
        : resolvedEntries.length === 2
          ? "double"
          : "single")

  const created = await diaryRepository.createSession(userId, {
    type: inferredType,
    date: watchedDate,
    has_order: data.has_order ?? inferredType !== "single",
    note: data.note?.trim() || null,
    mood: data.mood?.trim() || null,
    stage: data.stage?.trim() || null,
    entries: resolvedEntries,
  })

  const reviewInvalidations = resolvedEntries.flatMap((e) =>
    e.rating
      ? [`reviews:movie:${e.movie_id}`, movieAggregateKey(e.movie_id)]
      : [movieAggregateKey(e.movie_id)]
  )
  await invalidateKeys([diarioCacheKey(userId), ...reviewInvalidations])

  checkAndAwardAutomaticBadges(userId).catch((err) => {
    console.error(
      "[Gamificación] Error al procesar insignias post-sesión:",
      err
    )
  })

  return created
}
