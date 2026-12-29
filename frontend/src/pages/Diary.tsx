/**
 * CineVault — Diario Cinematográfico (/diary)
 * Con componente de Doble Función / Sesión Triple / Maratón.
 */

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { motion } from "motion/react";
import {
  fetchDiarySessions,
  resolveViewerId,
} from "../services/profileServices";
import { createSlug } from "../utils/stringUtils";
import "./Diary.css";

// ─── PALETTE ─────────────────────────────────────────────────
const C = {
  bg: "#080808",
  surface: "#111111",
  elevated: "#1A1A1A",
  border: "#2A2A2A",
  accent: "#D4AF7A",
  accentDim: "#9A7A48",
  accentGlow: "rgba(212,175,122,0.15)",
  text: "#E2E2E2",
  textSoft: "#7A7A7A",
  textMuted: "#3A3A3A",
  gold: "#C8A96E",
} as const;

const SERIF = "'Playfair Display', 'Cormorant Garamond', serif";
const SANS = "'Syne', sans-serif";

// ─── TYPES ───────────────────────────────────────────────────
type SessionType = "single" | "double" | "triple" | "marathon";

interface FilmEntry {
  id: number;
  movieId?: number;
  tmdbId?: number | null;
  media_type?: string;
  title: string;
  year: number;
  director: string;
  poster: string;
  rating: number;
}

interface DiarySession {
  id: number;
  date: string;
  dateISO: string;
  type: SessionType;
  films: FilmEntry[];
  note?: string;
  mood?: string;
  stage?: string;
  hasOrder: boolean;
}


// ─── IMAGE HELPER ─────────────────────────────────────────────
function Img({
  src,
  alt,
  style,
  ...rest
}: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [err, setErr] = useState(false);
  if (err) return <div style={{ ...style, background: "#1a1a1a" }} />;
  return (
    <img
      src={src}
      alt={alt}
      style={style}
      onError={() => setErr(true)}
      {...rest}
    />
  );
}

function GrainOverlay() {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 1000,
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E")`,
        opacity: 0.3,
      }}
    />
  );
}

// Mock data removed in favor of dynamic fetch

// ─── SESSION BADGE ───────────────────────────────────────────
const SESSION_LABELS: Record<SessionType, string | null> = {
  single: null,
  double: "DOBLE FUNCIÓN",
  triple: "SESIÓN TRIPLE",
  marathon: "MARATÓN",
};

function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  const clamped = Math.max(0, Math.min(5, Number(rating) || 0));
  return (
    <div style={{ display: "inline-flex", gap: 3, alignItems: "center" }}>
      {Array.from({ length: 5 }).map((_, i) => {
        const fillRatio = Math.max(0, Math.min(1, clamped - i));
        return (
          <span
            key={i}
            style={{
              position: "relative",
              display: "inline-block",
              width: size,
              height: size,
              flexShrink: 0,
            }}
          >
            <svg
              width={size}
              height={size}
              viewBox="0 0 12 12"
              fill={C.textMuted}
              style={{ display: "block" }}
            >
              <path d="M6 1l1.3 2.6L10 4l-2 2 .5 2.8L6 7.5 3.5 8.8 4 6 2 4l2.7-.4z" />
            </svg>
            {fillRatio > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: `${fillRatio * 100}%`,
                  height: "100%",
                  overflow: "hidden",
                }}
              >
                <svg
                  width={size}
                  height={size}
                  viewBox="0 0 12 12"
                  fill={C.gold}
                  style={{ display: "block", minWidth: size }}
                >
                  <path d="M6 1l1.3 2.6L10 4l-2 2 .5 2.8L6 7.5 3.5 8.8 4 6 2 4l2.7-.4z" />
                </svg>
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

// ─── ABANICO DE POSTERS ───────────────────────────────────────
function PosterFan({ films, type }: { films: FilmEntry[]; type: SessionType }) {
  const count = films.length;
  const posterW = type === "marathon" ? 60 : 72;
  const posterH = type === "marathon" ? 86 : 102;

  // Rotation and offset configs per count
  const transforms: Record<
    number,
    { rotate: number; tx: number; ty: number; z: number }[]
  > = {
    1: [{ rotate: 0, tx: 0, ty: 0, z: 1 }],
    2: [
      { rotate: -6, tx: -12, ty: 4, z: 1 },
      { rotate: 6, tx: 12, ty: 4, z: 2 },
    ],
    3: [
      { rotate: -8, tx: -20, ty: 6, z: 1 },
      { rotate: 0, tx: 0, ty: 0, z: 3 },
      { rotate: 8, tx: 20, ty: 6, z: 2 },
    ],
    4: [
      { rotate: -12, tx: -28, ty: 10, z: 1 },
      { rotate: -4, tx: -9, ty: 3, z: 2 },
      { rotate: 4, tx: 9, ty: 3, z: 3 },
      { rotate: 12, tx: 28, ty: 10, z: 4 },
    ],
  };

  const configs = transforms[Math.min(count, 4)] ?? transforms[4];
  const containerW = posterW + 80;

  return (
    <div
      className="diary-poster-fan-container"
      style={{ width: containerW + 40, height: posterH + 24 }}
    >
      {films.slice(0, 4).map((film, i) => {
        const cfg = configs[i] ?? configs[configs.length - 1];
        return (
          <div
            key={film.id}
            className="diary-poster-fan-item"
            style={{
              top: cfg.ty,
              left: "50%",
              width: posterW,
              height: posterH,
              marginLeft: -(posterW / 2) + cfg.tx,
              zIndex: cfg.z,
              transform: `rotate(${cfg.rotate}deg)`,
            }}
          >
            <Img
              src={film.poster}
              alt={film.title}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                filter: "saturate(0.65)",
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

// ─── SESSION CARD ────────────────────────────────────────────
function SessionCard({
  session,
  delay,
}: {
  session: DiarySession;
  delay: number;
}) {
  const [hov, setHov] = useState(false);
  const label = SESSION_LABELS[session.type];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.55 }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      className="diary-session-card"
      style={{
        borderColor: hov ? C.accentDim : C.border,
        transform: hov ? "translateY(-3px)" : "none",
        boxShadow: hov ? "0 8px 32px rgba(0,0,0,0.4)" : "none",
      }}
    >
      {/* Badge */}
      {label && (
        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            fontSize: 8,
            letterSpacing: "0.25em",
            textTransform: "uppercase",
            color: C.accent,
            border: `1px solid ${C.accentDim}`,
            padding: "3px 10px",
            fontFamily: SANS,
            background: C.bg,
          }}
        >
          {label}
        </div>
      )}

      <div
        className="diary-session-layout"
        style={{ paddingTop: label ? 28 : 0 }}
      >
        {/* Abanico */}
        <PosterFan films={session.films} type={session.type} />

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Date */}
          <div
            className="diary-session-date-col"
            style={{
              fontSize: 12,
              color: C.textSoft,
              fontFamily: SANS,
              marginBottom: 10,
              letterSpacing: "0.08em",
            }}
          >
            {session.date}
          </div>

          {/* Film titles */}
          <div
            style={{
              fontFamily: SERIF,
              fontSize: "clamp(20px, 2.2vw, 25px)",
              color: C.text,
              lineHeight: 1.3,
              marginBottom: 10,
            }}
          >
            {session.films.map((f, i) => {
              const targetId = f.tmdbId || f.movieId || f.id;
              const prefix = f.media_type === "tv" ? "tv" : "movie";
              const href = `/${prefix}/${targetId}-${createSlug(f.title)}`;
              return (
                <span key={f.id}>
                  <Link
                    to={href}
                    style={{ color: "inherit", textDecoration: "none" }}
                  >
                    {f.title}
                  </Link>
                  {i < session.films.length - 1 && (
                    <span style={{ color: C.textMuted, margin: "0 8px" }}>·</span>
                  )}
                </span>
              );
            })}
          </div>

          {/* Per-film ratings */}
          <div className="diary-session-films" style={{ marginBottom: 14 }}>
            {session.films.map((f) => (
              <div
                key={f.id}
                style={{ display: "flex", alignItems: "center", gap: 8 }}
              >
                {session.films.length > 1 && (
                  <span
                    style={{
                      fontSize: 13,
                      color: C.textSoft,
                      fontFamily: SANS,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {f.title.length > 22 ? f.title.slice(0, 22) + "…" : f.title}
                  </span>
                )}
                <Stars
                  rating={f.rating}
                  size={session.films.length > 1 ? 14 : 16}
                />
                {f.rating > 0 && (
                  <span
                    style={{
                      fontSize: 12,
                      color: C.accent,
                      fontFamily: SANS,
                      letterSpacing: "0.04em",
                    }}
                  >
                    {Number.isInteger(f.rating)
                      ? f.rating.toFixed(0)
                      : f.rating.toFixed(1)}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Mood + stage badges */}
          {(session.mood || session.stage) && (
            <div
              style={{
                display: "flex",
                gap: 8,
                marginBottom: 14,
                flexWrap: "wrap",
              }}
            >
              {session.mood && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "4px 12px",
                    border: `1px solid rgba(212,175,122,0.3)`,
                    color: C.accent,
                    fontFamily: SANS,
                    letterSpacing: "0.1em",
                  }}
                >
                  {session.mood}
                </span>
              )}
              {session.stage && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "4px 12px",
                    border: `1px solid ${C.border}`,
                    color: C.textSoft,
                    fontFamily: SANS,
                  }}
                >
                  {session.stage}
                </span>
              )}
              {session.hasOrder && (
                <span
                  style={{
                    fontSize: 11,
                    padding: "4px 12px",
                    border: `1px solid ${C.border}`,
                    color: C.textSoft,
                    fontFamily: SANS,
                  }}
                >
                  Con orden de visionado
                </span>
              )}
            </div>
          )}

          {/* Note */}
          {session.note && (
            <div
              style={{
                fontFamily: SERIF,
                fontStyle: "italic",
                fontSize: 17,
                color: C.textSoft,
                lineHeight: 1.65,
              }}
            >
              "{session.note}"
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ─── PAGE ────────────────────────────────────────────────────
export function Diary() {
  const [filter, setFilter] = useState<SessionType | "TODO">("TODO");
  const [sessions, setSessions] = useState<DiarySession[]>([]);
  const [loading, setLoading] = useState(true);
  const filters: Array<SessionType | "TODO"> = [
    "TODO",
    "single",
    "double",
    "triple",
    "marathon",
  ];
  const filterLabels: Record<string, string> = {
    TODO: "Todo",
    single: "Individual",
    double: "Doble función",
    triple: "Sesión triple",
    marathon: "Maratón",
  };

  const filtered =
    filter === "TODO" ? sessions : sessions.filter((s) => s.type === filter);

  const loadDiary = () => {
    setLoading(true);
    resolveViewerId().then(({ token }) => {
      if (!token) {
        setLoading(false);
        return;
      }
      fetchDiarySessions(token)
        .then((res) => {
          setSessions(
            (res.sessions || []).map((s: any) => ({
              ...s,
              date: new Date(s.dateISO).toLocaleDateString("es-AR", {
                year: "numeric",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              }),
            })),
          );
          setLoading(false);
        })
        .catch(() => {
          setLoading(false);
        });
    });
  };

  useEffect(() => {
    loadDiary();
  }, []);

  useEffect(() => {
    const handleDiaryUpdated = () => {
      loadDiary();
    };
    window.addEventListener("diary-updated", handleDiaryUpdated);
    return () => window.removeEventListener("diary-updated", handleDiaryUpdated);
  }, []);

  return (
    <div
      style={{
        background: C.bg,
        minHeight: "100vh",
        paddingTop: "var(--nav-height, 64px)",
        color: C.text,
        fontFamily: SANS,
      }}
    >
      <GrainOverlay />

      {/* Header */}
      <div className="diary-main" style={{ paddingTop: 40, paddingBottom: 24 }}>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
        >
          <div
            style={{
              fontFamily: SERIF,
              fontSize: 52,
              fontWeight: 400,
              color: C.text,
              lineHeight: 1,
              marginBottom: 14,
              letterSpacing: "-0.02em",
            }}
          >
            Diario
          </div>
          <div
            style={{
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: 18,
              color: C.textSoft,
              marginBottom: 8,
            }}
          >
            Autobiografía en películas.
          </div>
          <div
            style={{
              fontSize: 13,
              color: C.textSoft,
              fontFamily: SANS,
              lineHeight: 1.7,
              maxWidth: 560,
            }}
          >
            No es un historial. Es el registro de cuándo viste qué y con qué
            estado de ánimo. Las Dobles Funciones y Maratones tienen su propio
            formato.
          </div>
        </motion.div>
      </div>

      {/* Filters */}
      <div
        className="diary-main"
        style={{
          paddingTop: 0,
          paddingBottom: 0,
          borderBottom: `1px solid ${C.border}`,
          marginBottom: 28,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", gap: 0, overflowX: "auto", scrollbarWidth: "none" }}>
            {filters.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "12px 18px",
                  background: "none",
                  border: "none",
                  borderBottom:
                    filter === f
                      ? `2px solid ${C.accent}`
                      : "2px solid transparent",
                  color: filter === f ? C.text : C.textSoft,
                  fontFamily: SANS,
                  fontSize: 10,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  marginBottom: -1,
                  transition: "all 0.2s",
                  whiteSpace: "nowrap",
                }}
              >
                {filterLabels[f]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("open-diary-search-modal", {
                  detail: {
                    sessionType: filter !== "TODO" ? filter : "single",
                  },
                }),
              )
            }
            style={{
              padding: "8px 14px",
              marginBottom: 8,
              background: C.accentGlow,
              border: `1px solid ${C.accentDim}`,
              color: C.accent,
              fontFamily: SANS,
              fontSize: 10,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            + Registrar
          </button>
        </div>
      </div>

      {/* Sessions */}
      <div
        className="diary-main"
        style={{
          paddingTop: 0,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        {loading && (
          <div
            style={{
              textAlign: "center",
              padding: "80px 0",
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: 20,
              color: C.textSoft,
            }}
          >
            Cargando diario...
          </div>
        )}

        {!loading &&
          filtered.map((session, i) => {
            const curDate = new Date(session.dateISO);
            const prevDate = i > 0 ? new Date(filtered[i - 1].dateISO) : null;
            const isNewMonth =
              prevDate === null ||
              curDate.getUTCMonth() !== prevDate.getUTCMonth() ||
              curDate.getUTCFullYear() !== prevDate.getUTCFullYear();
            return (
              <div key={session.id}>
                {isNewMonth && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      margin: i === 0 ? "0 0 12px" : "24px 0 12px",
                    }}
                  >
                    <div style={{ flex: 1, height: 1, background: C.border }} />
                    <span
                      style={{
                        fontSize: 10,
                        letterSpacing: "0.24em",
                        textTransform: "uppercase",
                        color: C.textSoft,
                        fontFamily: SANS,
                      }}
                    >
                      {curDate.toLocaleString("es-AR", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </span>
                    <div style={{ flex: 1, height: 1, background: C.border }} />
                  </div>
                )}
                <SessionCard session={session} delay={i * 0.07} />
              </div>
            );
          })}

        {!loading && filtered.length === 0 && (
          <div
            style={{
              textAlign: "center",
              padding: "80px 0",
              fontFamily: SERIF,
              fontStyle: "italic",
              fontSize: 20,
              color: C.textSoft,
            }}
          >
            Todavía no tenés entradas de este tipo.
          </div>
        )}
      </div>
    </div>
  );
}
