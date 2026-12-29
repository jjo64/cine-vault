/**
 * @file followedPersonSignals.ts
 * @description Señales personalizadas basadas en los actores y directores que el usuario sigue.
 * Nutre el motor de recomendaciones (Feed, Esta noche y Directores sugeridos).
 */

import { prisma } from "../lib/prisma.js"
import { consultarTMDB } from "../helpers/fetchTMDB.js"
import { getOSet } from "../config/redis.js"
import pMap from "p-map"

const PERSON_CREDITS_TTL = 60 * 60 * 12 // 12 horas

export type FollowedPersonCandidate = {
  id: number
  media_type: "movie" | "tv"
  title?: string
  name?: string
  poster_path: string | null
  backdrop_path?: string | null
  vote_average: number
  vote_count: number
  popularity: number
  release_date?: string
  first_air_date?: string
  genre_ids: number[]
  overview?: string
  director?: string | null
  reason: string
  followed_person_name: string
  followed_boost: number
}

export type FollowedDirectorSuggestion = {
  id: number
  name: string
  profile_path: string | null
  reason: string
  followed: boolean
}

const fetchPersonCreditsCached = async (tmdbId: number) => {
  return getOSet(
    `tmdb:person-credits:v1:${tmdbId}`,
    () =>
      consultarTMDB(
        `person/${tmdbId}/combined_credits`,
        { language: "es-ES" },
        { includeDefaultLanguage: false }
      ),
    PERSON_CREDITS_TTL
  )
}

export const getFollowedPersonsWithCredits = async (userId: number) => {
  const followedRows = await prisma.user_followed_persons.findMany({
    where: { user_id: userId },
    include: { persons: true },
    orderBy: { followed_at: "desc" },
    take: 10,
  })

  if (followedRows.length === 0) return []

  const enriched: Array<{
    person: (typeof followedRows)[number]["persons"]
    credits: any
  }> = await pMap(
    followedRows.slice(0, 8),
    async (row: (typeof followedRows)[number]) => {
      try {
        const credits: any = await fetchPersonCreditsCached(row.persons.tmdb_id)
        return { person: row.persons, credits }
      } catch {
        return { person: row.persons, credits: null }
      }
    },
    { concurrency: 3 }
  )

  return enriched
}

export const getUserExcludedTmdbIds = async (
  userId: number
): Promise<Set<number>> => {
  const [diaryRows, watchlistRows, vaultRows] = await Promise.all([
    prisma.diary_entries.findMany({
      where: { user_id: userId },
      select: { movies_ref: { select: { tmdb_id: true } } },
    }),
    prisma.watchlist.findMany({
      where: { user_id: userId },
      select: { movies_ref: { select: { tmdb_id: true } } },
    }),
    prisma.vault.findMany({
      where: { user_id: userId },
      select: { movies_ref: { select: { tmdb_id: true } } },
    }),
  ])

  const ids = new Set<number>()
  for (const r of [...diaryRows, ...watchlistRows, ...vaultRows]) {
    if (r.movies_ref?.tmdb_id) ids.add(r.movies_ref.tmdb_id)
  }
  return ids
}

export const getFollowedPersonCandidates = async (
  userId: number,
  excludeTmdbIds?: Set<number>,
  limit = 16
): Promise<FollowedPersonCandidate[]> => {
  const effectiveExclusions =
    excludeTmdbIds ?? (await getUserExcludedTmdbIds(userId))
  const followedList = await getFollowedPersonsWithCredits(userId)
  if (followedList.length === 0) return []

  const byKey = new Map<string, FollowedPersonCandidate>()

  for (const { person, credits } of followedList) {
    if (!credits) continue

    const crewItems = Array.isArray(credits.crew) ? credits.crew : []
    for (const item of crewItems) {
      const job = String(item?.job || "")
      if (job !== "Director" && job !== "Creator") continue
      const mediaType = item?.media_type === "tv" ? "tv" : item?.media_type === "movie" ? "movie" : null
      if (!mediaType || !item?.id || !item?.poster_path) continue
      if (effectiveExclusions.has(item.id)) continue
      if ((item.vote_count || 0) < 10) continue

      const key = `${mediaType}-${item.id}`
      const score =
        Number(item.vote_average || 6) * 1.4 +
        Math.min(4, Number(item.popularity || 0) / 25) +
        4.5

      const existing = byKey.get(key)
      if (!existing || score > existing.followed_boost) {
        byKey.set(key, {
          id: item.id,
          media_type: mediaType,
          title: item.title,
          name: item.name,
          poster_path: item.poster_path,
          backdrop_path: item.backdrop_path || null,
          vote_average: Number(item.vote_average || 0),
          vote_count: Number(item.vote_count || 0),
          popularity: Number(item.popularity || 0),
          release_date: item.release_date,
          first_air_date: item.first_air_date,
          genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids : [],
          overview: item.overview,
          director: person.name,
          reason:
            mediaType === "tv"
              ? `Creada/dirigida por ${person.name} (a quien sigues)`
              : `Dirigida por ${person.name} (a quien sigues)`,
          followed_person_name: person.name,
          followed_boost: score,
        })
      }
    }

    const castItems = Array.isArray(credits.cast) ? credits.cast : []
    // Excluir talk-shows/documentales genéricos de entrevistas (genre 10767 / 10763)
    const sortedCast = castItems
      .filter((item: any) => {
        const mediaType = item?.media_type === "tv" ? "tv" : item?.media_type === "movie" ? "movie" : null
        if (!mediaType || !item?.id || !item?.poster_path) return false
        if (effectiveExclusions.has(item.id)) return false
        if ((item.vote_count || 0) < 25) return false
        const genres: number[] = Array.isArray(item.genre_ids) ? item.genre_ids : []
        if (genres.includes(10767) || genres.includes(10763)) return false
        return true
      })
      .sort(
        (a: any, b: any) =>
          (Number(b.vote_average || 0) * 2 + Number(b.popularity || 0) / 30) -
          (Number(a.vote_average || 0) * 2 + Number(a.popularity || 0) / 30)
      )
      .slice(0, 6)

    for (const item of sortedCast) {
      const mediaType: "movie" | "tv" = item.media_type === "tv" ? "tv" : "movie"
      const key = `${mediaType}-${item.id}`
      const score =
        Number(item.vote_average || 6) * 1.3 +
        Math.min(3.5, Number(item.popularity || 0) / 30) +
        2.5

      const existing = byKey.get(key)
      if (!existing || score > existing.followed_boost) {
        byKey.set(key, {
          id: item.id,
          media_type: mediaType,
          title: item.title,
          name: item.name,
          poster_path: item.poster_path,
          backdrop_path: item.backdrop_path || null,
          vote_average: Number(item.vote_average || 0),
          vote_count: Number(item.vote_count || 0),
          popularity: Number(item.popularity || 0),
          release_date: item.release_date,
          first_air_date: item.first_air_date,
          genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids : [],
          overview: item.overview,
          director: existing?.director ?? null,
          reason: `Con ${person.name} (a quien sigues)`,
          followed_person_name: person.name,
          followed_boost: score,
        })
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => b.followed_boost - a.followed_boost)
    .slice(0, limit)
}

export const getFollowedPersonSuggestions = async (
  userId: number
): Promise<FollowedDirectorSuggestion[]> => {
  const followedList = await getFollowedPersonsWithCredits(userId)
  return followedList.map(({ person, credits }) => {
    const crew = Array.isArray(credits?.crew) ? credits.crew : []
    const isDirector = crew.some(
      (c: any) => c?.job === "Director" || c?.job === "Creator"
    )
    return {
      id: person.tmdb_id,
      name: person.name,
      profile_path: person.profile_path ?? null,
      reason: isDirector
        ? "Director que sigues"
        : "Actor / creador que sigues",
      followed: true,
    }
  })
}
