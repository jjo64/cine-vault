import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Search, UserCheck, UserMinus, UserPlus, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { createSlug } from "../../../../../utils/stringUtils";
import { getStoredAccessToken } from "../../../../../services/authServices";
import {
  followPerson,
  getFollowedPersons,
  getUserFollowedPersons,
  searchPersonsCatalog,
  unfollowPerson,
  type FollowedPersonRecord,
  type PersonSearchResult,
} from "../../../../../services/personsServices";
import { notify } from "../../../../../lib/notify";
import { SectionHeader } from "../../primitives/primitives";

interface ArtistsPanelProps {
  username: string;
  canManage: boolean;
}

export function ArtistsPanel({ username, canManage }: ArtistsPanelProps) {
  const navigate = useNavigate();
  const [followed, setFollowed] = useState<FollowedPersonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PersonSearchResult[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadFollowed = useCallback(async () => {
    setLoading(true);
    try {
      const token = getStoredAccessToken();
      const normalized = username.trim();
      if (canManage && token) {
        const items = await getFollowedPersons(token);
        setFollowed(items || []);
      } else if (normalized && normalized.toLowerCase() !== "perfil") {
        const items = await getUserFollowedPersons(normalized);
        setFollowed(items || []);
      } else {
        setFollowed([]);
      }
    } catch {
      setFollowed([]);
    } finally {
      setLoading(false);
    }
  }, [canManage, username]);

  useEffect(() => {
    loadFollowed();
  }, [loadFollowed]);

  useEffect(() => {
    const handler = () => {
      loadFollowed();
    };
    window.addEventListener("followed-persons-updated", handler);
    return () => window.removeEventListener("followed-persons-updated", handler);
  }, [loadFollowed]);

  useEffect(() => {
    if (!canManage) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      searchPersonsCatalog(trimmed)
        .then((items) => setResults(items))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, canManage]);

  const followedIds = useMemo(
    () => new Set(followed.map((f) => f.persons.tmdb_id)),
    [followed],
  );

  const handleFollow = async (person: PersonSearchResult) => {
    const token = getStoredAccessToken();
    if (!token) {
      notify.unauthorized();
      return;
    }
    setBusyId(person.id);
    try {
      const created = await followPerson(
        token,
        person.id,
        person.name,
        person.profile_path,
      );
      setFollowed((prev) => {
        if (prev.some((f) => f.persons.tmdb_id === person.id)) return prev;
        if (created?.persons) return [created, ...prev];
        return prev;
      });
      if (!created?.persons) {
        await loadFollowed();
      }
      notify.success(
        `Ahora sigues a ${person.name}. Alimentará tus recomendaciones.`,
      );
      window.dispatchEvent(new CustomEvent("followed-persons-updated"));
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "No se pudo seguir a esta persona",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleUnfollow = async (tmdbId: number, name: string) => {
    const token = getStoredAccessToken();
    if (!token) {
      notify.unauthorized();
      return;
    }
    setBusyId(tmdbId);
    try {
      await unfollowPerson(token, tmdbId);
      setFollowed((prev) => prev.filter((f) => f.persons.tmdb_id !== tmdbId));
      notify.success(`Dejaste de seguir a ${name}`);
      window.dispatchEvent(new CustomEvent("followed-persons-updated"));
    } catch (err) {
      notify.error(
        err instanceof Error
          ? err.message
          : "No se pudo dejar de seguir a esta persona",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <SectionHeader
        title="Actores y directores seguidos"
        em={`— ${followed.length} ${followed.length === 1 ? "artista" : "artistas"}`}
        link=""
      />

      {canManage && (
        <div
          style={{
            marginBottom: 24,
            padding: 16,
            background: "#111111",
            border: "1px solid rgba(255,255,255,0.09)",
            borderRadius: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: results.length > 0 || searching ? 12 : 0,
            }}
          >
            <Search size={15} color="#D4AF7A" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Busca un director o actor para seguir (ej: Scorsese, Emma Stone)..."
              style={{
                flex: 1,
                background: "#0A0A0A",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 5,
                padding: "9px 12px",
                color: "#F5EFE6",
                fontFamily: "'Syne', sans-serif",
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          {searching && (
            <div style={{ fontSize: 12, color: "#8E8A82", fontFamily: "'Syne', sans-serif" }}>
              Buscando artistas...
            </div>
          )}

          {!searching && results.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                gap: 10,
              }}
            >
              {results.map((person) => {
                const isFollowed = followedIds.has(person.id);
                return (
                  <div
                    key={person.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 10px",
                      background: "#0B0B0B",
                      border: "1px solid rgba(255,255,255,0.08)",
                      borderRadius: 6,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/person/${person.id}-${createSlug(person.name)}`)
                      }
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        background: "transparent",
                        border: "none",
                        color: "#F5EFE6",
                        cursor: "pointer",
                        textAlign: "left",
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      {person.profile_path ? (
                        <img
                          src={`https://image.tmdb.org/t/p/w185${person.profile_path}`}
                          alt={person.name}
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: "50%",
                            objectFit: "cover",
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: "50%",
                            background: "#1C1C1C",
                            display: "grid",
                            placeItems: "center",
                            color: "#D4AF7A",
                            fontSize: 13,
                            flexShrink: 0,
                          }}
                        >
                          {person.name.charAt(0)}
                        </div>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {person.name}
                        </div>
                        {person.known_for_department && (
                          <div style={{ fontSize: 10, color: "#8E8A82" }}>
                            {person.known_for_department === "Directing"
                              ? "Dirección"
                              : person.known_for_department === "Acting"
                                ? "Actuación"
                                : person.known_for_department}
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyId === person.id}
                      onClick={() =>
                        isFollowed
                          ? handleUnfollow(person.id, person.name)
                          : handleFollow(person)
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "5px 9px",
                        borderRadius: 4,
                        border: `1px solid ${isFollowed ? "rgba(212,175,122,0.5)" : "#D4AF7A"}`,
                        background: isFollowed ? "transparent" : "#D4AF7A",
                        color: isFollowed ? "#D4AF7A" : "#0A0A0A",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      {isFollowed ? <UserCheck size={12} /> : <UserPlus size={12} />}
                      {isFollowed ? "Siguiendo" : "Seguir"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div style={{ color: "#8E8A82", fontSize: 13, padding: "20px 0" }}>
          Cargando actores y directores seguidos...
        </div>
      ) : followed.length === 0 ? (
        <div
          style={{
            padding: "32px 24px",
            background: "#101010",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 8,
            textAlign: "center",
            color: "#9E9A90",
            fontFamily: "'Syne', sans-serif",
            fontSize: 13,
          }}
        >
          <Users size={22} color="#D4AF7A" style={{ margin: "0 auto 10px" }} />
          {canManage
            ? "Todavía no sigues a ningún actor o director. Usa el buscador de arriba o entra en la ficha de cualquier artista para seguirlo y nutrir tus recomendaciones."
            : `@${username} todavía no sigue a ningún actor o director.`}
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))",
            gap: 14,
          }}
        >
          {followed.map((entry) => {
            const p = entry.persons;
            const href = `/person/${p.tmdb_id}-${createSlug(p.name)}`;
            return (
              <div
                key={entry.id}
                style={{
                  background: "#111111",
                  border: "1px solid rgba(255,255,255,0.09)",
                  borderRadius: 8,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(href)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      navigate(href);
                    }
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <div
                    style={{
                      width: "100%",
                      aspectRatio: "3/4",
                      borderRadius: 6,
                      overflow: "hidden",
                      background: "#181818",
                      marginBottom: 10,
                    }}
                  >
                    {p.profile_path ? (
                      <img
                        src={`https://image.tmdb.org/t/p/w300${p.profile_path}`}
                        alt={p.name}
                        loading="lazy"
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "grid",
                          placeItems: "center",
                          color: "#D4AF7A",
                          fontSize: 32,
                          fontFamily: "'Cormorant Garamond', Georgia, serif",
                        }}
                      >
                        {p.name.charAt(0)}
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      fontFamily: "'Cormorant Garamond', Georgia, serif",
                      fontSize: 18,
                      fontWeight: 600,
                      color: "#F5EFE6",
                      lineHeight: 1.2,
                    }}
                  >
                    {p.name}
                  </div>
                  <div
                    style={{
                      marginTop: 3,
                      fontSize: 11,
                      color: "#8E8A82",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Bell size={10} color="#D4AF7A" />
                    Siguiendo desde{" "}
                    {new Date(entry.followed_at).toLocaleDateString("es-ES")}
                  </div>
                </div>

                {canManage && (
                  <button
                    type="button"
                    disabled={busyId === p.tmdb_id}
                    onClick={() => handleUnfollow(p.tmdb_id, p.name)}
                    style={{
                      marginTop: "auto",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "6px 10px",
                      borderRadius: 4,
                      border: "1px solid rgba(255,255,255,0.14)",
                      background: "transparent",
                      color: "#C9C3B8",
                      fontFamily: "'Syne', sans-serif",
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                  >
                    <UserMinus size={12} />
                    Dejar de seguir
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
