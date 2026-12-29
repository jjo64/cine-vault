import React from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Check, Trophy, ArrowRight } from "lucide-react";
import { C, SERIF, SANS } from "../../../constants";
import { movieHref } from "../../../utils";
import { SectionLabel } from "../../shared/SectionLabel";
import { Img } from "../../../../../components/shared/Img";
import styles from "../../HomeLogged.module.css";

interface TonightFilmProps {
  tonightFilm: any | null;
  watchedTonight: boolean;
  setWatchedTonight: React.Dispatch<React.SetStateAction<boolean>>;
}

export const TonightFilm: React.FC<TonightFilmProps> = ({
  tonightFilm,
  watchedTonight,
  setWatchedTonight,
}) => {
  if (!tonightFilm) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7 }}
        style={{ marginBottom: 56 }}
      >
        <SectionLabel link="Ver catalogo" linkHref="/search">
          Esta noche para vos
        </SectionLabel>
        <div
          style={{
            border: `1px solid ${C.border}`,
            background: C.surface,
            color: C.textSoft,
            padding: 20,
          }}
        >
          Todavia no hay peliculas para recomendarte esta noche.
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7 }}
      style={{ marginBottom: 56 }}
    >
      <SectionLabel link="Ver catalogo" linkHref="/search">
        Esta noche para vos
      </SectionLabel>
      <div className={styles.tonightCard}>
        <div style={{ position: "absolute", inset: 0 }}>
          <Img
            src={tonightFilm.backdropUrl}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: "center center",
              filter: "saturate(0.28) brightness(0.33)",
            }}
          />
          <div className={styles.tonightOverlay} />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(circle at 0% 42%, rgba(212,175,122,0.18) 0%, rgba(212,175,122,0.05) 20%, transparent 44%)",
            }}
          />
        </div>
        <div className={styles.tonightSideGlow} />
        <div className={styles.tonightInner}>
          <Link
            to={movieHref(
              tonightFilm.movieId,
              tonightFilm.tmdbId,
              tonightFilm.title,
              tonightFilm.mediaType,
            )}
            className={styles.tonightPosterLink}
          >
            <div className={styles.tonightPoster}>
              <Img
                src={tonightFilm.posterUrl}
                alt={tonightFilm.title}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  filter: "saturate(0.7)",
                }}
              />
            </div>
          </Link>
          <div className={styles.tonightBody}>
            <div
              style={{
                fontFamily: SANS,
                fontSize: 9,
                letterSpacing: "0.3em",
                textTransform: "uppercase",
                color: C.accent,
                marginBottom: 10,
                lineHeight: 1,
              }}
            >
              Recomendacion personal
            </div>
            <Link
              to={movieHref(
                tonightFilm.movieId,
                tonightFilm.tmdbId,
                tonightFilm.title,
                tonightFilm.mediaType,
              )}
              style={{ textDecoration: "none" }}
            >
              <div
                style={{
                  fontFamily: SERIF,
                  fontSize: "clamp(26px,3vw,38px)",
                  fontWeight: 300,
                  lineHeight: 1.05,
                  color: C.text,
                  marginBottom: 4,
                  letterSpacing: "-0.01em",
                  overflowWrap: "anywhere",
                }}
              >
                {tonightFilm.title}
              </div>
            </Link>
            <div
              style={{
                fontFamily: SANS,
                fontSize: 10,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: C.accent,
                marginBottom: 6,
              }}
            >
              {tonightFilm.director}
            </div>
            <div
              style={{
                fontFamily: SERIF,
                fontStyle: "italic",
                fontSize: 16,
                color: C.textSoft,
                marginBottom: 14,
                lineHeight: 1.1,
              }}
            >
              {tonightFilm.year || "N/D"} · {tonightFilm.duration}
            </div>
            <p className={styles.tonightSynopsis}>
              {tonightFilm.synopsis}
            </p>
            <div className={styles.tonightGenres}>
              {tonightFilm.genres.map((g: string) => (
                <span
                  key={g}
                  style={{
                    fontSize: 9,
                    letterSpacing: "0.12em",
                    textTransform: "uppercase",
                    color: C.textSoft,
                    background: "rgba(255,255,255,0.03)",
                    border: `1px solid ${C.border}`,
                    padding: "4px 10px",
                    fontFamily: SANS,
                  }}
                >
                  {g}
                </span>
              ))}
            </div>
            <div className={styles.tonightActions}>
              <button
                onClick={() => setWatchedTonight((v) => !v)}
                aria-pressed={watchedTonight}
                className={styles.tonightActionBtn}
                style={{
                  background: watchedTonight ? C.accentDim : C.accent,
                  color: C.bg,
                }}
              >
                {watchedTonight ? (
                  <>
                    <Check size={11} aria-hidden="true" /> Vista
                  </>
                ) : (
                  "Marcar como vista"
                )}
              </button>
              <div className={styles.tonightPoints}>
                <Trophy size={12} fill={C.accent} color={C.accent} /> +
                {tonightFilm.points} pts esta noche
              </div>
            </div>
          </div>
          <Link
            to={movieHref(
              tonightFilm.movieId,
              tonightFilm.tmdbId,
              tonightFilm.title,
              tonightFilm.mediaType,
            )}
            className={styles.tonightArrowLink}
            aria-label={`Ver detalle de ${tonightFilm.title}`}
          >
            <div
              style={{
                width: 28,
                height: 28,
                border: `1px solid ${C.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: C.textSoft,
                background: "rgba(8,8,8,0.55)",
              }}
            >
              <ArrowRight size={12} />
            </div>
          </Link>
        </div>
      </div>
    </motion.div>
  );
};
