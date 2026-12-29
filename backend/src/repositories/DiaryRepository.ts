/**
 * @file DiaryRepository.ts
 * @description Repositorio central para la gestión del historial cronológico de visionado (Diario).
 * Encapsula la persistencia del diario de usuario y orquestra la hidratación de datos
 * heterogéneos, integrando metadatos externos de TMDB y vinculaciones automáticas
 * con la capa de reseñas y calificaciones.
 */

import { diary_entries, ReviewMediaType } from "@prisma/client"
import { prisma } from "../lib/prisma.js"
import { consultarTMDB } from "../helpers/fetchTMDB.js"
import type { CrearEntradaDiarioDTO } from "../schemas/diary.js"

/** Contrato contractual para las operaciones del diario de visionado */
export interface IDiaryRepository {
  /** Recupera el historial plano de un usuario */
  findByUserId(userId: number): Promise<diary_entries[]>
  /** Localiza una entrada específica por su ID */
  findById(id: number): Promise<diary_entries | null>
  /** Registra un hito de visionado */
  create(userId: number, data: CrearEntradaDiarioDTO): Promise<diary_entries>
  /** Elimina un registro del historial */
  delete(id: number): Promise<void>
  /** Valida duplicados para una misma fecha y película */
  findByUserMovieDate(
    userId: number,
    movieId: number,
    watchedDate: Date
  ): Promise<diary_entries | null>
  /** Métrica de popularidad de una obra */
  countByMovie(movieId: number): Promise<number>
  /** Genera la vista de usuario enriquecida (Metadatos + Reseñas) */
  buildRichResponse(userId: number): Promise<RichDiaryEntry[] | null>
  /** Crea una sesión agrupada de visionado */
  createSession(userId: number, data: any): Promise<any>
  /** Obtiene las sesiones de diario de un usuario con sus películas */
  findSessionsByUserId(userId: number): Promise<any>
}

/**
 * Estructura de datos hidratada para la capa de presentación.
 * Fusiona la entrada del diario con información de arte gráfico y la última crítica realizada.
 */
export interface RichDiaryEntry {
  id: number
  movie_id: number
  watched_date: Date | null
  tmdb_id: number | null
  /** Metadatos básicos de TMDB (Título y Póster) */
  movie_info: {
    title: string
    poster_path: string | null
    media_type?: string | null
  } | null
  /** Vínculo opcional con la reseña realizada por el usuario */
  review: {
    movie_id: number
    rating: unknown
    content: string | null
    created_at: Date
  } | null
}

/**
 * Repositorio de Diario
 * Provee una interfaz de acceso unificado al "Log" de actividad de los usuarios.
 */
export class DiaryRepository implements IDiaryRepository {
  /**
   * Recupera el diario cronológico del usuario.
   *
   * @param userId - Propietario del historial.
   */
  async findByUserId(userId: number) {
    return prisma.diary_entries.findMany({
      where: { user_id: userId },
      orderBy: [{ watched_date: "desc" }, { id: "desc" }],
    })
  }

  /**
   * Localiza un registro único de visionado.
   */
  async findById(id: number) {
    return prisma.diary_entries.findUnique({ where: { id } })
  }

  /**
   * Registra un nuevo hito de visionado.
   */
  async create(
    userId: number,
    data: CrearEntradaDiarioDTO & { media_type?: ReviewMediaType }
  ) {
    return prisma.diary_entries.create({
      data: {
        user_id: userId,
        movie_id: data.movie_id,
        media_type: data.media_type || (data as any).mediaType || "movie",
        ...(data.watched_date && { watched_date: new Date(data.watched_date) }),
      },
    })
  }

  /**
   * Verifica solapamientos en el diario para evitar registros redundantes
   * de una misma fecha para la misma película.
   */
  async findByUserMovieDate(
    userId: number,
    movieId: number,
    watchedDate: Date
  ) {
    return prisma.diary_entries.findFirst({
      where: {
        user_id: userId,
        movie_id: movieId,
        watched_date: watchedDate,
      },
    })
  }

  /**
   * Elimina un registro del diario personal.
   */
  async delete(id: number) {
    await prisma.diary_entries.delete({ where: { id } })
  }

  /**
   * Obtiene el conteo total de visionados registrados para una película.
   */
  async countByMovie(movieId: number) {
    return prisma.diary_entries.count({ where: { movie_id: movieId } })
  }

  /**
   * Construye el historial visual y narrativo del usuario.
   * Proceso de Alta Disponibilidad: Utiliza Promise.allSettled para garantizar que un fallo
   * en la API externa de TMDB no bloquee la carga de los datos locales del diario.
   *
   * @param userId - ID del usuario de quien se recupera el diario.
   */
  async buildRichResponse(userId: number): Promise<RichDiaryEntry[] | null> {
    // 1. Fase de Extracción: Recuperación de hitos cronológicos
    const entries = await prisma.diary_entries.findMany({
      where: { user_id: userId },
      select: {
        id: true,
        movie_id: true,
        watched_date: true,
        media_type: true,
      },
      orderBy: [{ watched_date: "desc" }, { id: "desc" }],
    })

    if (entries.length === 0) return null

    const movieIds = entries.map((d) => d.movie_id)

    // 2. Fase de Hidratación Local: Carga paralela de ID TMDB y críticas emitidas
    const [movies, reviews] = await Promise.all([
      prisma.movies_ref.findMany({
        where: { id: { in: movieIds } },
        select: { id: true, tmdb_id: true, media_type: true },
      }),
      prisma.reviews.findMany({
        where: { user_id: userId, movie_id: { in: movieIds } },
        orderBy: { created_at: "desc" },
        select: {
          movie_id: true,
          rating: true,
          content: true,
          created_at: true,
        },
      }),
    ])

    // 3. Fase de Enriquecimiento Externo: Consulta concurrente a TMDB
    type TmdbMedia = {
      title?: string
      name?: string
      poster_path: string | null
      release_date?: string
      first_air_date?: string
      credits?: { crew: Array<{ job: string; name: string }> }
    }
    const tmdbResults = await Promise.allSettled(
      movies.map((movie) =>
        movie.tmdb_id
          ? consultarTMDB(`${movie.media_type}/${movie.tmdb_id}`, {
              append_to_response: "credits",
            }).then((data) => {
              const mediaData = data as TmdbMedia
              const director =
                mediaData.credits?.crew?.find((p) => p.job === "Director")
                  ?.name ||
                mediaData.credits?.crew?.find((p) => p.job === "Creator")
                  ?.name ||
                "Desconocido"
              const dateStr = mediaData.release_date || mediaData.first_air_date
              const year = dateStr ? parseInt(dateStr.split("-")[0]) : null

              return {
                title: mediaData.title || mediaData.name || "Sin título",
                poster_path: mediaData.poster_path,
                director,
                year,
                media_type: movie.media_type,
              }
            })
          : Promise.resolve(null)
      )
    )

    // 4. Fase de Indexación: Mapeo de resultados para ensamblaje O(N)
    const tmdbMap = new Map(
      movies.map((movie, index) => {
        const result = tmdbResults[index]
        return [movie.id, result.status === "fulfilled" ? result.value : null]
      })
    )
    const movieMap = new Map(movies.map((m) => [m.id, m.tmdb_id]))

    // De-duplicación de reseñas: Solo vinculamos la más reciente a la entrada del diario
    const reviewMap = new Map<number, (typeof reviews)[number]>()
    for (const review of reviews) {
      if (!reviewMap.has(review.movie_id)) {
        reviewMap.set(review.movie_id, review)
      }
    }

    // 5. Fase de Ensamblaje: Construcción de la respuesta final hidratada
    return entries.map((entry) => ({
      id: entry.id,
      movie_id: entry.movie_id,
      watched_date: entry.watched_date,
      tmdb_id: movieMap.get(entry.movie_id) ?? null,
      movie_info: tmdbMap.get(entry.movie_id) ?? null,
      review: reviewMap.get(entry.movie_id) ?? null,
    }))
  }

  /**
   * Crea una nueva sesión agrupada y asocia (o crea) las entradas correspondientes
   * junto con calificaciones rápidas opcionales por película.
   */
  async createSession(userId: number, data: any) {
    const sessionType = data.session_type || data.type || "single"
    const sessionDate =
      data.date instanceof Date
        ? data.date
        : data.date
          ? new Date(data.date)
          : new Date()

    return prisma.$transaction(async (tx) => {
      const session = await tx.diary_sessions.create({
        data: {
          user_id: userId,
          type: sessionType,
          date: sessionDate,
          has_order:
            typeof data.has_order === "boolean"
              ? data.has_order
              : sessionType !== "single",
          note: data.note ?? null,
          mood: data.mood ?? null,
          stage: data.stage ?? null,
        },
      })

      const linkedEntries = []
      for (const entry of data.entries || []) {
        const mediaType = entry.media_type || "movie"
        const existingStandalone = await tx.diary_entries.findFirst({
          where: {
            user_id: userId,
            movie_id: entry.movie_id,
            watched_date: sessionDate,
            session_id: null,
          },
        })

        if (existingStandalone) {
          const updated = await tx.diary_entries.update({
            where: { id: existingStandalone.id },
            data: { session_id: session.id },
          })
          linkedEntries.push(updated)
        } else {
          const createdEntry = await tx.diary_entries.create({
            data: {
              user_id: userId,
              movie_id: entry.movie_id,
              media_type: mediaType,
              watched_date: sessionDate,
              session_id: session.id,
            },
          })
          linkedEntries.push(createdEntry)
        }

        if (entry.rating && Number(entry.rating) > 0) {
          const existingReview = await tx.reviews.findFirst({
            where: { user_id: userId, movie_id: entry.movie_id },
            orderBy: { created_at: "desc" },
          })

          if (existingReview) {
            await tx.reviews.update({
              where: { id: existingReview.id },
              data: { rating: Number(entry.rating) },
            })
          } else {
            await tx.reviews.create({
              data: {
                user_id: userId,
                movie_id: entry.movie_id,
                media_type: mediaType,
                mode: "RAPIDO",
                rating: Number(entry.rating),
                content: null,
              },
            })
          }
        }
      }

      return { ...session, entries: linkedEntries }
    })
  }

  /**
   * Obtiene todas las sesiones de un usuario hidratadas, incluyendo entradas
   * individuales del diario sin sesión asignada (session_id = null).
   */
  async findSessionsByUserId(userId: number) {
    const [sessions, standaloneEntries] = await Promise.all([
      prisma.diary_sessions.findMany({
        where: { user_id: userId },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        include: {
          entries: {
            orderBy: { id: "asc" },
            include: {
              movies_ref: true,
            },
          },
        },
      }),
      prisma.diary_entries.findMany({
        where: { user_id: userId, session_id: null },
        orderBy: [{ watched_date: "desc" }, { id: "desc" }],
        include: {
          movies_ref: true,
        },
      }),
    ])

    if (sessions.length === 0 && standaloneEntries.length === 0) return []

    // Recolectar movie_ids y pares [tmdb_id, media_type] únicos
    const movieIdSet = new Set<number>()
    const tmdbToFetch = new Map<number, string>()

    const registerEntry = (entry: {
      movie_id: number
      media_type?: ReviewMediaType | null
      movies_ref: { tmdb_id: number; media_type: ReviewMediaType } | null
    }) => {
      movieIdSet.add(entry.movie_id)
      if (entry.movies_ref?.tmdb_id) {
        tmdbToFetch.set(
          entry.movies_ref.tmdb_id,
          entry.movies_ref.media_type || entry.media_type || "movie"
        )
      }
    }

    sessions.forEach((session) => session.entries.forEach(registerEntry))
    standaloneEntries.forEach(registerEntry)

    const allMovieIds = Array.from(movieIdSet)

    // Batch de reseñas del usuario + consultas TMDB en paralelo
    const [reviews, tmdbPairs] = await Promise.all([
      allMovieIds.length > 0
        ? prisma.reviews.findMany({
            where: { user_id: userId, movie_id: { in: allMovieIds } },
            orderBy: { created_at: "desc" },
            select: {
              movie_id: true,
              rating: true,
              content: true,
              created_at: true,
            },
          })
        : Promise.resolve([]),
      Promise.all(
        Array.from(tmdbToFetch.entries()).map(async ([tmdbId, mediaType]) => {
          try {
            const data = await consultarTMDB(`${mediaType}/${tmdbId}`)
            return [tmdbId, { ...(data as any), _media_type: mediaType }] as const
          } catch {
            return [tmdbId, null] as const
          }
        })
      ),
    ])

    const tmdbMap = new Map<number, any>(tmdbPairs)
    const reviewByMovie = new Map<number, (typeof reviews)[number]>()
    for (const review of reviews) {
      if (!reviewByMovie.has(review.movie_id)) {
        reviewByMovie.set(review.movie_id, review)
      }
    }

    const buildFilmItem = (entry: {
      id: number
      movie_id: number
      media_type?: ReviewMediaType | null
      movies_ref: { tmdb_id: number; media_type: ReviewMediaType } | null
    }) => {
      const tmdbId = entry.movies_ref?.tmdb_id ?? null
      const tmdbData = tmdbId ? tmdbMap.get(tmdbId) : null
      const matchingReview = reviewByMovie.get(entry.movie_id)
      const dateStr = tmdbData?.release_date || tmdbData?.first_air_date

      return {
        id: entry.id,
        movieId: entry.movie_id,
        tmdbId,
        title: tmdbData?.title || tmdbData?.name || `Obra ${entry.movie_id}`,
        year: dateStr ? parseInt(dateStr.split("-")[0], 10) : null,
        director: "TMDB Auth",
        poster: tmdbData?.poster_path
          ? `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}`
          : "https://images.unsplash.com/photo-1698159929266-28e8e8ef6b33?w=300&q=80",
        rating: matchingReview ? Number(matchingReview.rating || 0) : 0,
        media_type: entry.movies_ref?.media_type || entry.media_type || "movie",
      }
    }

    const sessionItems = sessions
      .filter((session) => session.entries.length > 0)
      .map((session) => ({
        id: session.id,
        dateISO: (session.date || session.created_at).toISOString(),
        _sortTs: session.created_at.getTime(),
        type: session.type.toLowerCase(),
        note: session.note,
        mood: session.mood,
        stage: session.stage,
        hasOrder: Boolean(session.has_order),
        films: session.entries.map(buildFilmItem),
      }))

    const standaloneItems = standaloneEntries.map((entry) => {
      const matchingReview = reviewByMovie.get(entry.movie_id)
      const rawContent = matchingReview?.content?.trim() || ""
      const cleanNote =
        rawContent &&
        rawContent.toLowerCase() !== "rating rápido desde movie detail" &&
        rawContent.toLowerCase() !== "rating rapido desde movie detail"
          ? rawContent
          : null

      return {
        id: -entry.id,
        dateISO: (entry.watched_date || new Date()).toISOString(),
        _sortTs: entry.id,
        type: "single",
        note: cleanNote,
        mood: null,
        stage: null,
        hasOrder: false,
        films: [buildFilmItem(entry)],
      }
    })

    return [...standaloneItems, ...sessionItems]
      .sort((a, b) => {
        const dayDiff =
          new Date(b.dateISO).getTime() - new Date(a.dateISO).getTime()
        if (dayDiff !== 0) return dayDiff
        return b._sortTs - a._sortTs
      })
      .map(({ _sortTs: _ignored, ...rest }) => rest)
  }
}

export const diaryRepository = new DiaryRepository()
