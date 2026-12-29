import { useEffect, useRef } from "react";
import { searchMovies, searchUsers } from "../../../services/searchServices";
import {
  fetchMyWatchlist,
  fetchMyDiary,
} from "../../../services/movieDetailServices";
import { getStoredAccessToken } from "../../../services/authServices";
import { useSearchStore } from "../store/useSearchStore";
import {
  toFilmResult,
  toPersonResult,
  toUserResult,
  toPoster,
} from "../utils";
import type { FilmResult, PersonResult } from "../types";

const ITEMS_PER_UI_PAGE = 5;

function extractPeople(data: Awaited<ReturnType<typeof searchMovies>>): PersonResult[] {
  const rawResults = Array.isArray(data.results) ? data.results : [];
  const peopleFromPanel = Array.isArray(data.people_results)
    ? data.people_results.map(toPersonResult)
    : [];
  const peopleFromResults = rawResults
    .filter((item) => item.media_type === "person" && item.name)
    .slice(0, 8)
    .map((item) => ({
      id: item.id,
      name: item.name as string,
      role: item.known_for_department || "Persona",
      notable: [],
      img: toPoster(item.profile_path),
    }));

  const uniquePeople = new Map<number, PersonResult>();
  [...peopleFromPanel, ...peopleFromResults].forEach((person) => {
    uniquePeople.set(person.id, person);
  });
  return Array.from(uniquePeople.values());
}

function mergeUniqueFilms(prev: FilmResult[], next: FilmResult[]): FilmResult[] {
  const seen = new Set(prev.map((f) => `${f.mediaType}-${f.id}`));
  const merged = [...prev];
  for (const item of next) {
    const key = `${item.mediaType}-${item.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

export function useSearchData(query: string) {
  const page = useSearchStore((state) => state.page);
  const filmResults = useSearchStore((state) => state.filmResults);
  const isSearching = useSearchStore((state) => state.isSearching);
  const apiPage = useSearchStore((state) => state.apiPage);
  const apiTotalPages = useSearchStore((state) => state.apiTotalPages);
  const isLoadingMore = useSearchStore((state) => state.isLoadingMore);
  const setPage = useSearchStore((state) => state.setPage);
  const setFilmResults = useSearchStore((state) => state.setFilmResults);
  const setPersonResults = useSearchStore((state) => state.setPersonResults);
  const setUserResults = useSearchStore((state) => state.setUserResults);
  const setIsSearching = useSearchStore((state) => state.setIsSearching);
  const setFetchError = useSearchStore((state) => state.setFetchError);
  const setApiPagination = useSearchStore((state) => state.setApiPagination);
  const setIsLoadingMore = useSearchStore((state) => state.setIsLoadingMore);
  const setMyWatchlist = useSearchStore((state) => state.setMyWatchlist);
  const setMyDiary = useSearchStore((state) => state.setMyDiary);

  const activeQueryRef = useRef("");

  // 1. Cargar Watchlist y Diario del usuario logueado (solo al montar)
  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token) return;

    fetchMyWatchlist(token)
      .then((list) => setMyWatchlist(list.map((i) => i.movie_id)))
      .catch(() => {});
    fetchMyDiary(token)
      .then((res) => setMyDiary((res.diary || []).map((i) => i.movie_id)))
      .catch(() => {});
  }, [setMyWatchlist, setMyDiary]);

  // 2. Buscar página 1 cuando cambia la query (la paginación UI de 5 items no reemplaza resultados previos)
  useEffect(() => {
    const q = query.trim();
    activeQueryRef.current = q;

    if (!q) {
      setFilmResults([]);
      setPersonResults([]);
      setUserResults([]);
      setApiPagination(1, 1);
      setIsSearching(false);
      return;
    }

    let active = true;
    setPage(1);
    setApiPagination(1, 1);
    setIsSearching(true);
    setFetchError(null);

    Promise.all([searchMovies(q, 1), searchUsers(q, 16)])
      .then(([data, users]) => {
        if (!active || activeQueryRef.current !== q) return;

        const rawResults = Array.isArray(data.results) ? data.results : [];
        const moviesAndTv = rawResults
          .filter((item) => item.media_type !== "person")
          .map(toFilmResult);

        setFilmResults(moviesAndTv);
        setPersonResults(extractPeople(data));
        setUserResults(users.map(toUserResult));
        setApiPagination(1, Math.max(1, Number(data.total_pages || 1)));
      })
      .catch(() => {
        if (!active || activeQueryRef.current !== q) return;
        setFetchError("No se pudieron cargar resultados. Intenta nuevamente.");
        setFilmResults([]);
        setPersonResults([]);
        setUserResults([]);
        setApiPagination(1, 1);
      })
      .finally(() => {
        if (active) setIsSearching(false);
      });

    return () => {
      active = false;
    };
  }, [
    query,
    setPage,
    setFilmResults,
    setPersonResults,
    setUserResults,
    setIsSearching,
    setFetchError,
    setApiPagination,
  ]);

  // 3. Cargar y anexar la siguiente página de la API cuando el usuario se acerca al final de los resultados cargados
  useEffect(() => {
    const q = query.trim();
    if (!q || isSearching || isLoadingMore) return;
    if (apiPage >= apiTotalPages) return;
    if (page * ITEMS_PER_UI_PAGE < filmResults.length) return;

    let active = true;
    const nextApiPage = apiPage + 1;
    setIsLoadingMore(true);

    searchMovies(q, nextApiPage)
      .then((data) => {
        if (!active || activeQueryRef.current !== q) return;
        const rawResults = Array.isArray(data.results) ? data.results : [];
        const moreFilms = rawResults
          .filter((item) => item.media_type !== "person")
          .map(toFilmResult);

        setFilmResults((prev) => mergeUniqueFilms(prev, moreFilms));
        setApiPagination(
          nextApiPage,
          Math.max(nextApiPage, Number(data.total_pages || apiTotalPages)),
        );
      })
      .catch(() => {
        // Ignorar error silenciosamente si el usuario ya tiene resultados previos
      })
      .finally(() => {
        if (active) setIsLoadingMore(false);
      });

    return () => {
      active = false;
    };
  }, [
    query,
    page,
    filmResults.length,
    isSearching,
    isLoadingMore,
    apiPage,
    apiTotalPages,
    setFilmResults,
    setApiPagination,
    setIsLoadingMore,
  ]);

  return { filmResults };
}
