import { useMemo } from "react";
import type { TVDetailApi } from "../../../services/tvDetailServices";
import { makeEpisodeStorageKey } from "../../../services/tvTrackingServices";

export function episodeKey(seasonNum: number, episodeNum: number): string {
  return makeEpisodeStorageKey(seasonNum, episodeNum);
}

type SeasonEpisode = NonNullable<
  NonNullable<TVDetailApi["season_details"]>[number]["episodes"]
>[number];

export function useSeasonProgress(
  watchedIds: Set<string>,
  activeSeason: number,
  episodes: SeasonEpisode[],
  episodeCountFallback = 0,
) {
  const watched = useMemo(
    () =>
      episodes.filter((e) =>
        watchedIds.has(episodeKey(activeSeason, e.episode_number ?? 0)),
      ).length,
    [watchedIds, activeSeason, episodes],
  );

  const total = episodes.length || episodeCountFallback || 0;
  const pct = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;

  return { watched, total, pct };
}

export function toggleEpisode(
  watchedIds: Set<string>,
  seasonNum: number,
  episodeNum: number,
): Set<string> {
  const next = new Set(watchedIds);
  const key = episodeKey(seasonNum, episodeNum);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}
