/**
 * @file RecommendationController.ts
 * @description Controlador para el motor de recomendaciones.
 * Gestiona el flujo de entrada para las sugerencias de películas y directores.
 */

import { Request, Response } from "express"
import { prisma } from "../lib/prisma.js"
import * as RecommendationService from "../services/recommendation.services.js"
import {
  getFollowedPersonCandidates,
  getFollowedPersonSuggestions,
} from "../services/followedPersonSignals.js"

const toNumber = (value: unknown, fallback: number) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

/**
 * Obtiene el flujo de recomendaciones "Para Ti".
 */
export const getForYou = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const page = Math.max(1, toNumber(req.query.page, 1))
  const limit = Math.min(50, Math.max(1, toNumber(req.query.limit, 20)))

  console.log(`[RecommendationController] getForYou para usuario ${viewerId} (Página: ${page})`)

  try {
    const [feedResult, followedCandidates] = await Promise.all([
      RecommendationService.getPersonalizedFeed(viewerId, page, limit),
      page === 1 ? getFollowedPersonCandidates(viewerId, undefined, 8) : Promise.resolve([]),
    ])

    let items = [...(feedResult.items || [])]

    if (followedCandidates.length > 0) {
      const followedByKey = new Map(
        followedCandidates.map((c) => [`${c.media_type}-${c.id}`, c])
      )

      // Enriquecer elementos existentes que coincidan con artistas seguidos
      items = items.map((item: any) => {
        const key = `${item.media_type || "movie"}-${item.id}`
        const match = followedByKey.get(key)
        if (!match) return item
        followedByKey.delete(key)
        return {
          ...item,
          reason: match.reason,
          director: item.director || match.director || null,
          followed_person: match.followed_person_name,
        }
      })

      // Intercalar obras nuevas de actores/directores seguidos al inicio del carrusel
      const extraFollowed = Array.from(followedByKey.values()).slice(0, 6)
      if (extraFollowed.length > 0) {
        const merged: any[] = []
        let fIdx = 0
        let baseIdx = 0
        while (merged.length < limit && (fIdx < extraFollowed.length || baseIdx < items.length)) {
          if (fIdx < extraFollowed.length && (merged.length % 2 === 0 || baseIdx >= items.length)) {
            const c = extraFollowed[fIdx++]
            merged.push({
              id: c.id,
              media_type: c.media_type,
              title: c.title,
              name: c.name,
              poster_path: c.poster_path,
              backdrop_path: c.backdrop_path,
              vote_average: c.vote_average,
              release_date: c.release_date,
              first_air_date: c.first_air_date,
              genre_ids: c.genre_ids,
              reason: c.reason,
              director: c.director || null,
              followed_person: c.followed_person_name,
            })
          } else if (baseIdx < items.length) {
            merged.push(items[baseIdx++])
          }
        }
        items = merged
      }
    }

    res.json({
      page,
      limit,
      total: Math.max(feedResult.total || 0, items.length),
      has_more: feedResult.has_more,
      items,
    })
  } catch (error) {
    console.error(`[RecommendationController] Error en getForYou para usuario ${viewerId}:`, error)
    throw error
  }
}

/**
 * Sugiere directores basados en el perfil del usuario.
 */
export const getSuggestedDirectors = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const queryUserId = toNumber(req.query.userId, viewerId)

  // Si no se pasa userId, usamos el del usuario autenticado
  const targetUserId = Number.isFinite(queryUserId) ? queryUserId : viewerId

  console.log(`[RecommendationController] getSuggestedDirectors para usuario ${targetUserId}`)
  const [suggested, followedSuggestions] = await Promise.all([
    RecommendationService.getSuggestedDirectors(targetUserId),
    getFollowedPersonSuggestions(targetUserId).catch(() => []),
  ])

  const seenIds = new Set<number>()
  const merged: any[] = []
  for (const person of [...followedSuggestions, ...(suggested || [])]) {
    if (!person?.id || seenIds.has(person.id)) continue
    seenIds.add(person.id)
    merged.push(person)
  }

  res.json({ items: merged.slice(0, 12) })
}

/**
 * Obtiene la única película recomendada para "Esta Noche"
 */
export const getTonight = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const localHour = toNumber(req.query.hour, new Date().getHours())
  const weather =
    typeof req.query.weather === "string" ? req.query.weather : "clear"

  console.log(`[RecommendationController] getTonight para usuario ${viewerId} (Clima: ${weather}, Hora: ${localHour})`)

  try {
    const [item, followedCandidates] = await Promise.all([
      RecommendationService.getTonightMovie(viewerId, localHour, weather),
      getFollowedPersonCandidates(viewerId, undefined, 6).catch(() => []),
    ])

    const movieCandidates = followedCandidates.filter((c) => c.media_type === "movie")
    if (movieCandidates.length > 0 && item?.media) {
      const daySeed = Math.floor(Date.now() / (1000 * 60 * 60 * 24))
      // Alternar o priorizar obras de artistas seguidos para nutrir "Esta noche"
      if (daySeed % 2 === 0 || !item.media.reason) {
        const pick = movieCandidates[daySeed % movieCandidates.length]
        return res.json({
          ...item,
          media: {
            ...item.media,
            id: pick.id,
            title: pick.title || pick.name,
            poster_path: pick.poster_path,
            backdrop_path: pick.backdrop_path || pick.poster_path,
            vote_average: pick.vote_average,
            release_date: pick.release_date,
            overview:
              pick.overview || (item.media as { overview?: string }).overview,
            director:
              pick.director || (item.media as { director?: string }).director,
            media_type: pick.media_type,
            reason: pick.reason,
          },
        })
      }
    }

    res.json(item)
  } catch (error) {
    console.error(`[RecommendationController] Error en getTonight para usuario ${viewerId}:`, error)
    throw error
  }
}

/**
 * Verifica si el usuario necesita onboarding
 */
export const checkStatus = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  console.log(`[RecommendationController] checkStatus para usuario ${viewerId}`)
  
  try {
    const [
      profile,
      user,
      diaryCount,
      watchlistCount,
      vaultCount,
      reviewCount,
      listCount,
      onboardingInteractionsCount,
    ] = await Promise.all([
      prisma.user_taste_profiles.findUnique({ where: { user_id: viewerId } }),
      prisma.users.findUnique({
        where: { id: viewerId },
        select: { created_at: true },
      }),
      prisma.diary_entries.count({ where: { user_id: viewerId } }),
      prisma.watchlist.count({ where: { user_id: viewerId } }),
      prisma.vault.count({ where: { user_id: viewerId } }),
      prisma.reviews.count({ where: { user_id: viewerId } }),
      prisma.user_lists.count({ where: { user_id: viewerId } }),
      prisma.explicit_interactions.count({
        where: {
          user_id: viewerId,
          interaction_type: { in: ["like_onboarding", "skip_onboarding"] },
        },
      }),
    ])

    const footprintCount =
      diaryCount + watchlistCount + vaultCount + reviewCount + listCount

    const createdAt = user?.created_at
    const accountAgeHours = createdAt
      ? (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60)
      : Number.POSITIVE_INFINITY

    // El onboarding es requerido si la cuenta es nueva, no tiene huella previa,
    // y no ha realizado al menos 3 valoraciones en el onboarding.
    const needsOnboarding =
      onboardingInteractionsCount < 3 &&
      footprintCount === 0 &&
      accountAgeHours <= 72

    res.json({ needs_onboarding: needsOnboarding })
  } catch (error) {
    console.error(`[RecommendationController] Error en checkStatus para usuario ${viewerId}:`, error)
    throw error
  }
}

/**
 * Obtiene la siguiente película para el onboarding
 */
export const getOnboarding = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const step = toNumber(req.query.step, 0)
  const seedId = req.query.seedId ? toNumber(req.query.seedId, 0) : undefined

  console.log(`[RecommendationController] getOnboarding para usuario ${viewerId} (Step: ${step})`)

  const data = await RecommendationService.getOnboardingMovies(
    viewerId,
    step,
    seedId
  )
  res.json(data)
}

/**
 * Registra una interacción (Like/Dislike)
 */
export const postInteraction = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const { movieId, type, metadata } = req.body
  const normalizedMovieId = Number(movieId)

  if (!Number.isFinite(normalizedMovieId) || !type) {
    return res.status(400).json({ error: "movieId y type son requeridos" })
  }

  console.log(`[RecommendationController] postInteraction para usuario ${viewerId} (Tipo: ${type}, Movie: ${movieId})`)

  const result = await RecommendationService.saveExplicitInteraction(
    viewerId,
    normalizedMovieId,
    type,
    metadata
  )
  res.json(result)
}

export const completeRecommendation = async (req: Request, res: Response) => {
  const viewerId = req.user!.user_id
  const result = await RecommendationService.completeRecommendationService(
    viewerId,
    req.body
  )
  res.json(result)
}
