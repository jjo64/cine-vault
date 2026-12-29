import { API_URL, parseApiErrorMessage } from "../lib/apiConfig";

export type FollowedPersonRecord = {
  id: number;
  user_id: number;
  person_id: number;
  followed_at: string;
  persons: {
    id: number;
    tmdb_id: number;
    name: string;
    profile_path: string | null;
  };
};

export type PersonSearchResult = {
  id: number;
  name: string;
  profile_path: string | null;
  known_for_department?: string;
};

export const followPerson = async (
  token: string,
  tmdbId: number,
  name: string,
  profilePath: string | null,
): Promise<FollowedPersonRecord> => {
  const res = await fetch(`${API_URL}/api/persons/follow`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
    body: JSON.stringify({
      tmdb_id: tmdbId,
      name,
      profile_path: profilePath,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(parseApiErrorMessage(text, "Error al seguir a la persona"));
  }
  return res.json();
};

export const unfollowPerson = async (token: string, tmdbId: number) => {
  const res = await fetch(`${API_URL}/api/persons/follow/${tmdbId}`, {
    method: "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    credentials: "include",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      parseApiErrorMessage(text, "Error al dejar de seguir a la persona"),
    );
  }
  return res.json();
};

export const getFollowedPersons = async (
  token: string,
): Promise<FollowedPersonRecord[]> => {
  const res = await fetch(`${API_URL}/api/persons/followed`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    credentials: "include",
  });
  if (!res.ok) throw new Error("Error al obtener personas seguidas");
  return res.json();
};

export const getUserFollowedPersons = async (
  username: string,
): Promise<FollowedPersonRecord[]> => {
  const res = await fetch(
    `${API_URL}/api/persons/user/${encodeURIComponent(username)}`,
  );
  if (!res.ok) return [];
  return res.json();
};

export const searchPersonsCatalog = async (
  query: string,
): Promise<PersonSearchResult[]> => {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const res = await fetch(
    `${API_URL}/api/search/multi?q=${encodeURIComponent(trimmed)}`,
  );
  if (!res.ok) return [];
  const data = await res.json();
  const list = Array.isArray(data?.results) ? data.results : [];
  return list
    .filter((item: any) => item?.media_type === "person" && item?.id && item?.name)
    .slice(0, 8)
    .map((item: any) => ({
      id: item.id,
      name: item.name,
      profile_path: item.profile_path ?? null,
      known_for_department: item.known_for_department,
    }));
};

export const checkFollowingStatus = async (
  token: string,
  tmdbId: number,
): Promise<{ isFollowing: boolean; following: boolean }> => {
  if (!token) return { isFollowing: false, following: false };
  const res = await fetch(`${API_URL}/api/persons/check/${tmdbId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    credentials: "include",
  });
  if (!res.ok) return { isFollowing: false, following: false };
  const data = await res.json();
  const active = Boolean(data?.isFollowing ?? data?.following);
  return { isFollowing: active, following: active };
};
