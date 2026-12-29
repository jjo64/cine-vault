import { API_URL, parseApiErrorMessage } from "../lib/apiConfig";
import { getStoredAccessToken } from "./authServices";

export type EpisodeCommentItem = {
  id: number;
  user_id: number;
  username: string;
  avatar_url: string | null;
  season_number: number;
  episode_number: number;
  content: string;
  created_at: string;
};

export type EpisodeRatingStats = {
  avg_rating: number;
  ratings_count: number;
};

export type TVTrackingResponse = {
  tmdb_tv_id: number;
  watched_episodes: string[];
  favorite_by_season: Record<string, number>;
  my_ratings: Record<string, number>;
  community_ratings: Record<string, EpisodeRatingStats>;
  comments_by_episode: Record<string, EpisodeCommentItem[]>;
};

export type ContinueWatchingItem = {
  tmdb_id: number;
  name: string;
  poster_path: string | null;
  backdrop_path: string | null;
  watched_count: number;
  total_episodes: number;
  progress_pct: number;
  last_watched_at: string;
  last_episode: {
    season_number: number;
    episode_number: number;
    name?: string;
  } | null;
  next_episode: {
    season_number: number;
    episode_number: number;
    name: string;
    still_path: string | null;
    air_date: string | null;
  };
};

export const makeEpisodeStorageKey = (
  seasonNumber: number,
  episodeNumber: number,
) => `${seasonNumber}:${episodeNumber}`;

async function tvRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(parseApiErrorMessage(text, `Error ${res.status}`));
  }

  return (await res.json()) as T;
}

export async function fetchTVTracking(tvId: number | string): Promise<TVTrackingResponse> {
  return tvRequest<TVTrackingResponse>(`/api/tv/${tvId}/tracking`);
}

export async function toggleTVEpisodeWatched(
  tvId: number | string,
  seasonNumber: number,
  episodeNumber: number,
  watched?: boolean,
): Promise<{ watched: boolean; watched_episodes: string[] }> {
  return tvRequest(`/api/tv/${tvId}/episodes/toggle`, {
    method: "POST",
    body: JSON.stringify({
      season_number: seasonNumber,
      episode_number: episodeNumber,
      ...(typeof watched === "boolean" ? { watched } : {}),
    }),
  });
}

export async function toggleTVSeasonFavoriteEpisode(
  tvId: number | string,
  seasonNumber: number,
  episodeNumber: number,
): Promise<{ season_number: number; episode_number: number | null }> {
  return tvRequest(`/api/tv/${tvId}/seasons/${seasonNumber}/favorite`, {
    method: "POST",
    body: JSON.stringify({ episode_number: episodeNumber }),
  });
}

export async function rateTVEpisode(
  tvId: number | string,
  seasonNumber: number,
  episodeNumber: number,
  rating: number,
): Promise<{
  season_number: number;
  episode_number: number;
  rating: number;
  avg_rating: number;
  ratings_count: number;
}> {
  return tvRequest(`/api/tv/${tvId}/episodes/rating`, {
    method: "PUT",
    body: JSON.stringify({
      season_number: seasonNumber,
      episode_number: episodeNumber,
      rating,
    }),
  });
}

export async function addTVEpisodeComment(
  tvId: number | string,
  seasonNumber: number,
  episodeNumber: number,
  content: string,
): Promise<EpisodeCommentItem> {
  return tvRequest(`/api/tv/${tvId}/episodes/comments`, {
    method: "POST",
    body: JSON.stringify({
      season_number: seasonNumber,
      episode_number: episodeNumber,
      content,
    }),
  });
}

export async function deleteTVEpisodeComment(commentId: number): Promise<void> {
  await tvRequest(`/api/tv/comments/${commentId}`, { method: "DELETE" });
}

export async function fetchContinueWatching(): Promise<ContinueWatchingItem[]> {
  try {
    const res = await tvRequest<{ items?: ContinueWatchingItem[] }>(
      "/api/tv/continue-watching",
    );
    return res.items || [];
  } catch {
    return [];
  }
}

export async function fetchUserContinueWatching(
  username: string,
): Promise<ContinueWatchingItem[]> {
  try {
    const res = await tvRequest<{ items?: ContinueWatchingItem[] }>(
      `/api/tv/continue-watching/user/${encodeURIComponent(username)}`,
    );
    return res.items || [];
  } catch {
    return [];
  }
}
