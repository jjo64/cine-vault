/**
 * @file MoviesController.ts
 * @description Controlador para la gestión de información de películas.
 * Orquesta las peticiones hacia TMDB mediante MovieService y gestiona la caché.
 */

import { Request, Response } from "express"
import { getOSet } from "../config/redis.js"
import * as MovieService from "../services/movies.services.js"

const TTL_LISTAS = 3600 // 1 hora
const TTL_DETALLE = 21600 // 6 horas

/**
 * Obtiene películas por estrenar.
 */
export const getUpcoming = async (_req: Request, res: Response) => {
  const data = await getOSet(
    "tmdb:movies:upcoming",
    () => MovieService.getUpcomingMovies(),
    TTL_LISTAS
  )
  res.json(data)
}

/**
 * Obtiene películas mejor valoradas.
 */
export const getTopRated = async (_req: Request, res: Response) => {
  const data = await getOSet(
    "tmdb:movies:top-rated",
    () => MovieService.getTopRatedMovies(),
    TTL_LISTAS
  )
  res.json(data)
}

/**
 * Obtiene películas populares.
 */
export const getPopular = async (_req: Request, res: Response) => {
  const data = await getOSet(
    "tmdb:movies:popular",
    () => MovieService.getPopularMovies(),
    TTL_LISTAS
  )
  res.json(data)
}

const SAFE_MOVIE_PARAM = /^[a-zA-Z0-9_-]{1,200}$/

const extractLeadingMovieId = (idOrSlug: string): number => {
  const match = idOrSlug.match(/^(\d+)(?:-|$)/)
  if (!match) return NaN
  const parsed = Number(match[1])
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : NaN
}

/**
 * Motor de búsqueda de películas.
 */
export const search = async (req: Request, res: Response) => {
  const query = String(req.query.q || "").trim()
  const page = String(req.query.page || "1").trim()

  if (!query || query.length > 120) {
    return res
      .status(400)
      .json({ message: "Término de búsqueda inválido." })
  }

  if (!/^\d+$/.test(page)) {
    return res.status(400).json({ message: "Página inválida." })
  }

  const data = await getOSet(
    `tmdb:movies:search:${query.toLowerCase()}:p${page}`,
    () => MovieService.searchMovies(query, page),
    TTL_LISTAS
  )

  res.json(data)
}

/**
 * Obtiene el detalle profundo de una película por ID o Slug.
 */
export const getDetail = async (req: Request, res: Response) => {
  const idOrSlug = String(req.params.idOrSlug || "").trim()
  if (!SAFE_MOVIE_PARAM.test(idOrSlug)) {
    return res.status(400).json({ message: "Identificador de película inválido" })
  }
  let movieId: number = extractLeadingMovieId(idOrSlug)

  // 1. Resolución de Slug a ID si es necesario
  if (isNaN(movieId)) {
    movieId = await MovieService.resolveMovieIdFromSlug(idOrSlug)
    if (!movieId) {
      return res.status(404).json({ message: "Película no encontrada (Slug no resuelto)" })
    }
  }

  // 2. Obtención de metadatos expandidos
  const detalle = await getOSet(
    `tmdb:movie:${movieId}`,
    () => MovieService.getMovieDetails(movieId),
    TTL_DETALLE
  )

  if (!detalle) {
    return res.status(404).json({ message: "La película no existe en TMDB" })
  }

  res.status(200).json(detalle)
}

/**
 * Obtiene películas similares a una dada por ID o Slug.
 */
export const getSimilar = async (req: Request, res: Response) => {
  const idOrSlug = String(req.params.idOrSlug || "").trim()
  if (!SAFE_MOVIE_PARAM.test(idOrSlug)) {
    return res.status(400).json({ message: "Identificador de película inválido" })
  }
  let movieId: number = extractLeadingMovieId(idOrSlug)

  if (isNaN(movieId)) {
    const resolvedId = await getOSet(
      `tmdb:slug:${idOrSlug}`,
      () => MovieService.resolveMovieIdFromSlug(idOrSlug),
      TTL_DETALLE
    )

    if (!resolvedId) {
      return res.status(404).json({ message: "Referencia no encontrada." })
    }
    movieId = resolvedId as number
  }

  const data = await getOSet(
    `tmdb:movie:${movieId}:similar`,
    () => MovieService.getSimilarMovies(movieId),
    TTL_LISTAS
  )

  res.json(data)
}
