import React, { useState, useEffect, useRef } from "react";
import { Search, X, Plus, ArrowUp, ArrowDown, Film } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { searchMovies, type SearchMovieResult } from "../services/searchServices";
import {
  createReview,
  addToDiary,
  createDiarySession,
  type DiarySessionType,
  type MovieDetailApi,
  type ReviewMode,
} from "../services/movieDetailServices";
import { getStoredAccessToken, type AuthUser } from "../services/authServices";
import { ReviewLogModal } from "../features/movie-detail/components/ReviewLogModal";
import { StarRating } from "../features/movie-detail/components/StarRating";
import "./GlobalDiaryModal.css";

const getLocalTodayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

interface SessionFilmDraft {
  id: number;
  title: string;
  poster_path: string | null;
  media_type: "movie" | "tv";
  year?: number | null;
  rating: number;
}

interface OpenDiaryModalDetail {
  sessionType?: DiarySessionType;
  date?: string;
  initialFilm?: {
    id: number;
    title: string;
    poster_path: string | null;
    media_type?: "movie" | "tv";
    rating?: number;
  };
}

const SESSION_OPTIONS: Array<{
  id: DiarySessionType;
  label: string;
  shortHint: string;
}> = [
  { id: "single", label: "Individual", shortHint: "1 título" },
  { id: "double", label: "Doble función", shortHint: "2 títulos" },
  { id: "triple", label: "Sesión triple", shortHint: "3 títulos" },
  { id: "marathon", label: "Maratón", shortHint: "4+ títulos" },
];

const SESSION_MOODS = [
  "cinéfilo",
  "nostálgico",
  "emocionado",
  "contemplativo",
  "crítico",
  "sorprendido",
  "inspirado",
];

const SESSION_STAGES = [
  "primera vez",
  "revisión",
  "maratón",
  "sesión temática",
  "placer culpable",
];

const SESSION_TITLES: Record<DiarySessionType, string> = {
  single: "Entrada individual",
  double: "Doble función",
  triple: "Sesión triple",
  marathon: "Maratón",
};

interface GlobalDiaryModalProps {
  user: AuthUser | null;
}

export const GlobalDiaryModal: React.FC<GlobalDiaryModalProps> = ({ user }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionType, setSessionType] = useState<DiarySessionType>("single");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [results, setResults] = useState<SearchMovieResult[]>([]);
  const [loading, setLoading] = useState(false);

  // Multi-film session state
  const [sessionFilms, setSessionFilms] = useState<SessionFilmDraft[]>([]);
  const [sessionDate, setSessionDate] = useState(getLocalTodayISO());
  const [sessionHasOrder, setSessionHasOrder] = useState(true);
  const [sessionMood, setSessionMood] = useState("");
  const [sessionStage, setSessionStage] = useState("");
  const [sessionNote, setSessionNote] = useState("");
  const [sessionSaving, setSessionSaving] = useState(false);

  // Selected single movie and review states
  const [selectedMovie, setSelectedMovie] = useState<MovieDetailApi | null>(null);
  const [selectedMediaType, setSelectedMediaType] = useState<"movie" | "tv">("movie");
  const [reviewLogOpen, setReviewLogOpen] = useState(false);
  const [reviewLogSaving, setReviewLogSaving] = useState(false);

  const [reviewLogForm, setReviewLogForm] = useState({
    text: "",
    rating: 0,
    mode: "RAPIDO" as ReviewMode,
    veredicto: "",
    contieneSpoilers: false,
    citaDialogo: "",
    citaPersonaje: "",
    timestamps: [] as Array<{ minuto: string; descripcion: string }>,
    dimensions: {
      direccion: 0,
      guion: 0,
      fotografia: 0,
      actuaciones: 0,
      bandaSonora: 0,
    },
    liked: false,
    seenDate: getLocalTodayISO(),
    seenBefore: false,
  });

  const searchRef = useRef<HTMLDivElement>(null);

  // Listen to custom event to open search / session builder modal
  useEffect(() => {
    const handleOpen = (event: Event) => {
      const customEvent = event as CustomEvent<OpenDiaryModalDetail | undefined>;
      const detail = customEvent.detail;
      const requestedType = detail?.sessionType ?? "single";

      setSearchQuery("");
      setDebouncedQuery("");
      setResults([]);
      setSessionType(requestedType);
      setSessionDate(detail?.date || getLocalTodayISO());
      setSessionHasOrder(requestedType !== "single");
      setSessionMood("");
      setSessionStage(requestedType === "marathon" ? "maratón" : "");
      setSessionNote("");

      if (detail?.initialFilm) {
        setSessionFilms([
          {
            id: detail.initialFilm.id,
            title: detail.initialFilm.title,
            poster_path: detail.initialFilm.poster_path,
            media_type: detail.initialFilm.media_type ?? "movie",
            rating: detail.initialFilm.rating ?? 0,
          },
        ]);
      } else {
        setSessionFilms([]);
      }

      setReviewLogOpen(false);
      setIsOpen(true);
    };

    window.addEventListener("open-diary-search-modal", handleOpen);
    return () => window.removeEventListener("open-diary-search-modal", handleOpen);
  }, []);

  // Handle outside clicks to close modal
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isOpen && searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch search results
  useEffect(() => {
    if (!debouncedQuery) {
      setResults([]);
      return;
    }
    setLoading(true);
    searchMovies(debouncedQuery)
      .then((data) => {
        const filtered = (data?.results || []).filter(
          (item) => item.media_type === "movie" || item.media_type === "tv",
        );
        setResults(filtered.slice(0, 8));
      })
      .catch((err) => {
        console.error("Error fetching movies:", err);
        setResults([]);
      })
      .finally(() => setLoading(false));
  }, [debouncedQuery]);

  const maxFilmsForType =
    sessionType === "double" ? 2 : sessionType === "triple" ? 3 : null;
  const minFilmsForType =
    sessionType === "double"
      ? 2
      : sessionType === "triple"
        ? 3
        : sessionType === "marathon"
          ? 4
          : 1;
  const isSessionSlotFull =
    maxFilmsForType !== null && sessionFilms.length >= maxFilmsForType;

  const openSingleReviewModalFor = (film: {
    id: number;
    title: string;
    poster_path: string | null;
    media_type: "movie" | "tv";
    rating?: number;
  }) => {
    setSelectedMediaType(film.media_type);
    setSelectedMovie({
      id: film.id,
      title: film.title || "Sin título",
      poster_path: film.poster_path,
    } as MovieDetailApi);
    setReviewLogForm({
      text: "",
      rating: film.rating ?? 0,
      mode: "RAPIDO",
      veredicto: "",
      contieneSpoilers: false,
      citaDialogo: "",
      citaPersonaje: "",
      timestamps: [],
      dimensions: {
        direccion: 0,
        guion: 0,
        fotografia: 0,
        actuaciones: 0,
        bandaSonora: 0,
      },
      liked: false,
      seenDate: sessionDate || getLocalTodayISO(),
      seenBefore: false,
    });
    setIsOpen(false);
    setReviewLogOpen(true);
  };

  const handleSelectSessionType = (nextType: DiarySessionType) => {
    if (nextType === "single" && sessionFilms.length === 1) {
      openSingleReviewModalFor(sessionFilms[0]);
      return;
    }
    setSessionType(nextType);
    if (nextType === "marathon" && !sessionStage) {
      setSessionStage("maratón");
    }
  };

  const handleSelectMovie = (item: SearchMovieResult) => {
    const mediaType: "movie" | "tv" = item.media_type === "tv" ? "tv" : "movie";
    const title = item.title || item.name || "Sin título";
    const rawDate = item.release_date || item.first_air_date;
    const year = rawDate ? new Date(rawDate).getFullYear() : null;

    if (sessionType === "single") {
      openSingleReviewModalFor({
        id: item.id,
        title,
        poster_path: item.poster_path ?? null,
        media_type: mediaType,
      });
      return;
    }

    if (isSessionSlotFull) return;

    setSessionFilms((prev) => {
      if (prev.some((f) => f.id === item.id && f.media_type === mediaType)) {
        return prev;
      }
      return [
        ...prev,
        {
          id: item.id,
          title,
          poster_path: item.poster_path ?? null,
          media_type: mediaType,
          year: Number.isFinite(year) ? year : null,
          rating: 0,
        },
      ];
    });
    setSearchQuery("");
    setDebouncedQuery("");
    setResults([]);
  };

  const moveSessionFilm = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= sessionFilms.length) return;
    setSessionFilms((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  };

  const removeSessionFilm = (index: number) => {
    setSessionFilms((prev) => prev.filter((_, i) => i !== index));
  };

  const updateSessionFilmRating = (index: number, rating: number) => {
    setSessionFilms((prev) =>
      prev.map((f, i) => (i === index ? { ...f, rating } : f)),
    );
  };

  const handleSaveSession = async () => {
    const token = getStoredAccessToken();
    if (!token) {
      const { notify } = await import("../lib/notify");
      notify.unauthorized();
      return;
    }
    if (sessionFilms.length < minFilmsForType) return;

    setSessionSaving(true);
    try {
      await createDiarySession(token, {
        type: sessionType,
        date: sessionDate || getLocalTodayISO(),
        has_order: sessionHasOrder,
        mood: sessionMood || null,
        stage: sessionStage || null,
        note: sessionNote.trim() || null,
        entries: sessionFilms.map((film) => ({
          movie_id: film.id,
          media_type: film.media_type,
          rating: film.rating > 0 ? film.rating : undefined,
        })),
      });

      const { notify } = await import("../lib/notify");
      notify.success(`${SESSION_TITLES[sessionType]} guardada en tu diario.`);
      setIsOpen(false);
      setSessionFilms([]);
      window.dispatchEvent(new CustomEvent("diary-updated"));
    } catch (err) {
      console.error("Error al guardar sesión del diario", err);
      const raw = err instanceof Error ? err.message : String(err || "");
      let msg = "No se pudo guardar la sesión.";
      try {
        const parsed = JSON.parse(raw);
        msg = parsed?.error?.message || parsed?.message || msg;
      } catch {
        if (raw.trim()) msg = raw.trim();
      }
      const { notify } = await import("../lib/notify");
      notify.error(msg);
    } finally {
      setSessionSaving(false);
    }
  };

  const updateForm = (updates: Partial<typeof reviewLogForm>) => {
    setReviewLogForm((prev) => ({ ...prev, ...updates }));
  };

  const updateDimension = (
    key: keyof typeof reviewLogForm.dimensions,
    val: number,
  ) => {
    setReviewLogForm((p) => ({
      ...p,
      dimensions: { ...p.dimensions, [key]: val },
    }));
  };

  const addTimestamp = () => {
    setReviewLogForm((p) => ({
      ...p,
      timestamps: [...p.timestamps, { minuto: "", descripcion: "" }],
    }));
  };

  const updateTimestamp = (
    idx: number,
    field: "minuto" | "descripcion",
    val: string,
  ) => {
    setReviewLogForm((p) => ({
      ...p,
      timestamps: p.timestamps.map((t, i) =>
        i === idx ? { ...t, [field]: val } : t,
      ),
    }));
  };

  const removeTimestamp = (idx: number) => {
    setReviewLogForm((p) => ({
      ...p,
      timestamps: p.timestamps.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveReviewLog = async () => {
    const token = getStoredAccessToken();
    if (!token || !selectedMovie) return;
    setReviewLogSaving(true);
    try {
      const trimmedText = reviewLogForm.text.trim();
      const trimmedVeredicto = reviewLogForm.veredicto.trim();
      const trimmedQuote = reviewLogForm.citaDialogo.trim();
      const trimmedCharacter = reviewLogForm.citaPersonaje.trim();
      const validTimestamps = reviewLogForm.timestamps
        .filter((t) => t.minuto.trim() && t.descripcion.trim())
        .map((t) => ({
          minuto: t.minuto.trim(),
          descripcion: t.descripcion.trim(),
        }));
      const hasDimensions = Object.values(reviewLogForm.dimensions).some(
        (v) => Number(v) > 0,
      );
      const hasRating = reviewLogForm.rating > 0;
      const hasReviewData = Boolean(
        trimmedText ||
          trimmedVeredicto ||
          trimmedQuote ||
          validTimestamps.length > 0 ||
          hasDimensions ||
          hasRating,
      );

      if (
        reviewLogForm.mode === "CRITICO" &&
        hasReviewData &&
        trimmedText.length < 500
      ) {
        const { notify } = await import("../lib/notify");
        notify.error("El modo Crítico requiere al menos 500 caracteres.");
        return;
      }

      if (hasReviewData) {
        const payload = {
          mode: reviewLogForm.mode,
          content: trimmedText || undefined,
          rating: hasRating ? reviewLogForm.rating : undefined,
          veredicto: trimmedVeredicto || undefined,
          rating_direccion: reviewLogForm.dimensions.direccion || undefined,
          rating_guion: reviewLogForm.dimensions.guion || undefined,
          rating_fotografia: reviewLogForm.dimensions.fotografia || undefined,
          rating_actuaciones: reviewLogForm.dimensions.actuaciones || undefined,
          rating_banda_sonora:
            reviewLogForm.dimensions.bandaSonora || undefined,
          cita_dialogo: trimmedQuote || undefined,
          cita_personaje: trimmedCharacter || undefined,
          timestamps: validTimestamps.length > 0 ? validTimestamps : undefined,
          contiene_spoilers: reviewLogForm.contieneSpoilers,
        };

        await createReview(token, {
          movie_id: selectedMovie.id,
          media_type: selectedMediaType,
          ...payload,
        });
      }

      try {
        await addToDiary(
          token,
          selectedMovie.id,
          reviewLogForm.seenDate,
          selectedMediaType,
        );
      } catch (diaryErr) {
        const diaryMsg =
          diaryErr instanceof Error ? diaryErr.message : String(diaryErr || "");
        if (!diaryMsg.includes("Ya registraste") && !hasReviewData) {
          throw diaryErr;
        }
      }

      const { notify } = await import("../lib/notify");
      notify.success(
        hasReviewData ? "Reseña y log guardados." : "Entrada añadida al diario.",
      );
      setReviewLogOpen(false);
      window.dispatchEvent(new CustomEvent("diary-updated"));
    } catch (err) {
      console.error("Error al guardar log", err);
      const raw = err instanceof Error ? err.message : String(err || "");
      let msg = "No se pudo guardar el registro.";
      try {
        const parsed = JSON.parse(raw);
        msg = parsed?.error?.message || parsed?.message || msg;
      } catch {
        if (raw.trim()) msg = raw.trim();
      }
      const { notify } = await import("../lib/notify");
      notify.error(msg);
    } finally {
      setReviewLogSaving(false);
    }
  };

  const canSaveSession =
    sessionFilms.length >= minFilmsForType && !sessionSaving;

  const filteredResults = results.filter(
    (item) =>
      !sessionFilms.some(
        (f) =>
          f.id === item.id &&
          f.media_type === (item.media_type === "tv" ? "tv" : "movie"),
      ),
  );

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="md-modal-overlay" onClick={() => setIsOpen(false)}>
            <motion.div
              ref={searchRef}
              className="md-modal-card"
              style={{ maxWidth: sessionType === "single" ? 540 : 800 }}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.985 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="md-modal-header">
                <div className="md-modal-header-title">
                  <Plus size={12} strokeWidth={1.6} />
                  {sessionType === "single"
                    ? "Añadir entrada al diario"
                    : `Registrar ${SESSION_TITLES[sessionType]}`}
                </div>
                <button
                  className="md-modal-close-btn"
                  onClick={() => setIsOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>

              {/* Format tabs */}
              <div
                className="md-modal-session-bar"
                style={{ padding: "12px 20px 10px", marginBottom: 0 }}
              >
                <span className="md-modal-session-bar-label">Formato</span>
                {SESSION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectSessionType(opt.id)}
                    className={`md-modal-session-pill ${
                      sessionType === opt.id
                        ? "md-modal-session-pill--active"
                        : ""
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {sessionType === "single" ? (
                <div className="md-search-layout">
                  <div style={{ position: "relative" }}>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar película o serie..."
                      className="md-modal-input"
                      autoFocus
                      style={{ marginBottom: 0, paddingRight: 36 }}
                    />
                    <Search
                      size={16}
                      style={{
                        position: "absolute",
                        right: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "var(--md-text-soft)",
                      }}
                    />
                  </div>

                  {loading && (
                    <div className="md-search-loading">Buscando...</div>
                  )}
                  {!loading && searchQuery && filteredResults.length === 0 && (
                    <div
                      className="md-search-loading"
                      style={{ textTransform: "none" }}
                    >
                      No se encontraron películas o series.
                    </div>
                  )}

                  <div className="md-search-results-list">
                    {filteredResults.map((item) => (
                      <button
                        key={`${item.media_type}-${item.id}`}
                        className="md-search-result-item"
                        onClick={() => handleSelectMovie(item)}
                      >
                        <div className="md-search-result-poster">
                          {(item.poster_path || item.profile_path) && (
                            <img
                              src={`https://image.tmdb.org/t/p/w92${item.poster_path || item.profile_path}`}
                              alt=""
                            />
                          )}
                        </div>
                        <div className="md-search-result-info">
                          <div className="md-search-result-title">
                            {item.title || item.name}
                          </div>
                          <div className="md-search-result-meta">
                            {item.media_type === "tv" ? "Serie" : "Película"}
                            {item.release_date || item.first_air_date ? (
                              <span style={{ marginLeft: 6 }}>
                                (
                                {new Date(
                                  item.release_date || item.first_air_date!,
                                ).getFullYear()}
                                )
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="md-session-body">
                    {/* Left column: Films order & search */}
                    <div className="md-session-col">
                      <div className="md-session-count-row">
                        <span
                          className="md-modal-section-title"
                          style={{ marginBottom: 0 }}
                        >
                          Títulos de la sesión
                        </span>
                        <span className="md-session-count-badge">
                          {maxFilmsForType
                            ? `${sessionFilms.length} / ${maxFilmsForType}`
                            : `${sessionFilms.length} (mín. 4)`}
                        </span>
                      </div>

                      {sessionFilms.length > 0 ? (
                        <div className="md-session-film-list">
                          {sessionFilms.map((film, idx) => (
                            <div
                              key={`${film.media_type}-${film.id}`}
                              className="md-session-film-card"
                            >
                              <div className="md-session-order-badge">
                                #{idx + 1}
                              </div>
                              <div className="md-session-film-poster">
                                {film.poster_path && (
                                  <img
                                    src={`https://image.tmdb.org/t/p/w92${film.poster_path}`}
                                    alt={film.title}
                                  />
                                )}
                              </div>
                              <div className="md-session-film-info">
                                <div className="md-session-film-title">
                                  {film.title}
                                </div>
                                <div className="md-session-film-meta">
                                  {film.media_type === "tv"
                                    ? "Serie"
                                    : "Película"}
                                  {film.year ? ` · ${film.year}` : ""}
                                </div>
                                <div className="md-session-film-stars">
                                  <StarRating
                                    value={film.rating}
                                    onChange={(val) =>
                                      updateSessionFilmRating(idx, val)
                                    }
                                  />
                                </div>
                              </div>
                              <div className="md-session-film-actions">
                                <button
                                  type="button"
                                  className="md-session-icon-btn"
                                  disabled={idx === 0}
                                  onClick={() => moveSessionFilm(idx, -1)}
                                  title="Subir orden"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="md-session-icon-btn"
                                  disabled={idx === sessionFilms.length - 1}
                                  onClick={() => moveSessionFilm(idx, 1)}
                                  title="Bajar orden"
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="md-session-icon-btn"
                                  onClick={() => removeSessionFilm(idx)}
                                  title="Quitar título"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div
                          className="md-session-complete-note"
                          style={{ borderStyle: "solid" }}
                        >
                          Buscá y seleccioná los títulos en el orden en que los
                          viste (ej. Harry Potter 1 y luego Harry Potter 2).
                        </div>
                      )}

                      {isSessionSlotFull ? (
                        <div className="md-session-complete-note">
                          <span>
                            {SESSION_TITLES[sessionType]} completa (
                            {sessionFilms.length}/{maxFilmsForType}). Quitá un
                            título para cambiarlo o pasá a un formato mayor.
                          </span>
                          {sessionType === "double" && (
                            <button
                              type="button"
                              className="md-session-upgrade-link"
                              onClick={() => setSessionType("triple")}
                            >
                              ¿Viste una tercera? Cambiar a Sesión triple
                            </button>
                          )}
                          {sessionType === "triple" && (
                            <button
                              type="button"
                              className="md-session-upgrade-link"
                              onClick={() => {
                                setSessionType("marathon");
                                if (!sessionStage) setSessionStage("maratón");
                              }}
                            >
                              ¿Viste más de 3? Cambiar a Maratón
                            </button>
                          )}
                        </div>
                      ) : (
                        <div>
                          <div style={{ position: "relative" }}>
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder={`Buscar título #${sessionFilms.length + 1}...`}
                              className="md-modal-input"
                              autoFocus
                              style={{ marginBottom: 0, paddingRight: 36 }}
                            />
                            <Search
                              size={16}
                              style={{
                                position: "absolute",
                                right: 12,
                                top: "50%",
                                transform: "translateY(-50%)",
                                color: "var(--md-text-soft)",
                              }}
                            />
                          </div>

                          {loading && (
                            <div className="md-search-loading">Buscando...</div>
                          )}
                          {!loading &&
                            searchQuery &&
                            filteredResults.length === 0 && (
                              <div
                                className="md-search-loading"
                                style={{ textTransform: "none" }}
                              >
                                No se encontraron películas o series nuevas.
                              </div>
                            )}

                          {filteredResults.length > 0 && (
                            <div
                              className="md-search-results-list"
                              style={{ maxHeight: 220 }}
                            >
                              {filteredResults.map((item) => (
                                <button
                                  key={`${item.media_type}-${item.id}`}
                                  type="button"
                                  className="md-search-result-item"
                                  onClick={() => handleSelectMovie(item)}
                                >
                                  <div className="md-search-result-poster">
                                    {item.poster_path && (
                                      <img
                                        src={`https://image.tmdb.org/t/p/w92${item.poster_path}`}
                                        alt=""
                                      />
                                    )}
                                  </div>
                                  <div className="md-search-result-info">
                                    <div className="md-search-result-title">
                                      {item.title || item.name}
                                    </div>
                                    <div className="md-search-result-meta">
                                      {item.media_type === "tv"
                                        ? "Serie"
                                        : "Película"}
                                      {item.release_date ||
                                      item.first_air_date ? (
                                        <span style={{ marginLeft: 6 }}>
                                          (
                                          {new Date(
                                            item.release_date ||
                                              item.first_air_date!,
                                          ).getFullYear()}
                                          )
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                  <Plus
                                    size={14}
                                    style={{ color: "var(--md-accent)" }}
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right column: Date, order, mood, stage & note */}
                    <div className="md-session-col">
                      <div>
                        <div className="md-modal-section-title">
                          Fecha de visionado
                        </div>
                        <input
                          type="date"
                          value={sessionDate}
                          onChange={(e) => setSessionDate(e.target.value)}
                          className="md-modal-input"
                          style={{ marginBottom: 0, fontSize: 13 }}
                        />
                      </div>

                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          color: "var(--md-text-soft)",
                          fontFamily: "var(--md-font-sans)",
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={sessionHasOrder}
                          onChange={(e) => setSessionHasOrder(e.target.checked)}
                          style={{ accentColor: "#D4AF7A" }}
                        />
                        Conservar orden de visionado
                      </label>

                      <div>
                        <div className="md-modal-section-title">
                          Estado de ánimo (opcional)
                        </div>
                        <div className="md-session-chips">
                          {SESSION_MOODS.map((mood) => (
                            <button
                              key={mood}
                              type="button"
                              onClick={() =>
                                setSessionMood((prev) =>
                                  prev === mood ? "" : mood,
                                )
                              }
                              className={`md-session-chip ${
                                sessionMood === mood
                                  ? "md-session-chip--active"
                                  : ""
                              }`}
                            >
                              {mood}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="md-modal-section-title">
                          Contexto (opcional)
                        </div>
                        <div className="md-session-chips">
                          {SESSION_STAGES.map((stage) => (
                            <button
                              key={stage}
                              type="button"
                              onClick={() =>
                                setSessionStage((prev) =>
                                  prev === stage ? "" : stage,
                                )
                              }
                              className={`md-session-chip ${
                                sessionStage === stage
                                  ? "md-session-chip--active"
                                  : ""
                              }`}
                            >
                              {stage}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="md-modal-section-title">
                          Nota de la sesión (opcional)
                        </div>
                        <textarea
                          rows={3}
                          value={sessionNote}
                          onChange={(e) => setSessionNote(e.target.value)}
                          placeholder="¿Cómo conectaste estas películas o qué sensaciones dejó la sesión?"
                          className="md-modal-textarea"
                          style={{ marginBottom: 0, fontSize: 15 }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className="md-modal-footer"
                    style={{
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--md-font-sans)",
                        fontSize: 11,
                        color: "var(--md-text-soft)",
                      }}
                    >
                      {sessionFilms.length < minFilmsForType
                        ? `Necesitás ${minFilmsForType - sessionFilms.length} título${minFilmsForType - sessionFilms.length > 1 ? "s" : ""} más para ${SESSION_TITLES[sessionType].toLowerCase()}.`
                        : `${SESSION_TITLES[sessionType]} lista para guardar.`}
                    </span>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        className="md-modal-mode-btn"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveSession}
                        disabled={!canSaveSession}
                        className="md-modal-btn-save"
                      >
                        <Film size={12} strokeWidth={1.6} />
                        {sessionSaving
                          ? "Guardando..."
                          : `Guardar ${SESSION_TITLES[sessionType].toLowerCase()}`}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Single Review / Log Modal */}
      <ReviewLogModal
        open={reviewLogOpen}
        movie={selectedMovie}
        mediaType={selectedMediaType}
        membership={user?.membership}
        role={user?.role}
        text={reviewLogForm.text}
        rating={reviewLogForm.rating}
        mode={reviewLogForm.mode}
        veredicto={reviewLogForm.veredicto}
        contieneSpoilers={reviewLogForm.contieneSpoilers}
        citaDialogo={reviewLogForm.citaDialogo}
        citaPersonaje={reviewLogForm.citaPersonaje}
        timestamps={reviewLogForm.timestamps}
        dimensions={reviewLogForm.dimensions}
        liked={reviewLogForm.liked}
        seenDate={reviewLogForm.seenDate}
        seenBefore={reviewLogForm.seenBefore}
        saving={reviewLogSaving}
        onClose={() => setReviewLogOpen(false)}
        onTextChange={(val) => updateForm({ text: val })}
        onRatingChange={(val) => updateForm({ rating: val })}
        onModeChange={(val) => updateForm({ mode: val })}
        onVeredictoChange={(val) => updateForm({ veredicto: val })}
        onContieneSpoilersChange={(val) =>
          updateForm({ contieneSpoilers: val })
        }
        onCitaDialogoChange={(val) => updateForm({ citaDialogo: val })}
        onCitaPersonajeChange={(val) => updateForm({ citaPersonaje: val })}
        onDimensionsChange={updateDimension}
        onAddTimestamp={addTimestamp}
        onTimestampChange={updateTimestamp}
        onRemoveTimestamp={removeTimestamp}
        onToggleLike={() => updateForm({ liked: !reviewLogForm.liked })}
        onSeenDateChange={(val) => updateForm({ seenDate: val })}
        onSeenBeforeChange={(val) => updateForm({ seenBefore: val })}
        onSave={handleSaveReviewLog}
      />
    </>
  );
};
