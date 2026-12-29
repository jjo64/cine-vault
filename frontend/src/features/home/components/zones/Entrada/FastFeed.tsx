import React from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { Heart, MessageCircle, ArrowRight } from "lucide-react";
import { C, SANS } from "../../../constants";
import { movieHref } from "../../../utils";
import { SectionLabel } from "../../shared/SectionLabel";
import { Img } from "../../../../../components/shared/Img";
import styles from "../../HomeLogged.module.css";

interface FastFeedProps {
  followingReviews: any[];
  likedFeedIds: Set<number>;
  likeBusyIds: Set<number>;
  handleToggleFeedLike: (id: number) => void;
}

export const FastFeed: React.FC<FastFeedProps> = ({
  followingReviews,
  likedFeedIds,
  likeBusyIds,
  handleToggleFeedLike,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.7 }}
      style={{ marginBottom: 32 }}
    >
      <SectionLabel link="Abrir feed" linkHref="/feed">
        Feed rapido
      </SectionLabel>
      <div className={styles.fastFeedList}>
        {followingReviews.length === 0 && (
          <div
            style={{
              padding: "20px 0",
              borderBottom: `1px solid ${C.border}`,
              color: C.textSoft,
              fontFamily: SANS,
              fontSize: 12,
            }}
          >
            Todavía no hay reseñas recientes en tu feed.
          </div>
        )}
        {followingReviews.map((post, i) => {
          const threadHref = `/${encodeURIComponent(post.username)}/${post.mediaType === "tv" ? "tv" : "movie"}/${post.id}`;
          const filmHref = movieHref(
            post.movieId,
            post.tmdbId,
            post.film,
            post.mediaType,
          );
          const isLiked = likedFeedIds.has(post.id);

          return (
            <motion.article
              key={post.id}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08, duration: 0.45 }}
              className={styles.fastFeedCard}
            >
              <Link to={filmHref} className={styles.fastFeedPoster}>
                <Img
                  src={post.posterUrl}
                  alt={post.film}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    filter: "saturate(0.4)",
                  }}
                />
              </Link>

              <div className={styles.fastFeedMain}>
                <header className={styles.fastFeedHeader}>
                  <div className={styles.fastFeedAuthor}>
                    <Link
                      to={`/${encodeURIComponent(post.username)}`}
                      style={{ textDecoration: "none" }}
                      aria-label={post.user}
                    >
                      <div className={styles.fastFeedAvatar}>{post.avatar}</div>
                    </Link>
                    <Link
                      to={`/${encodeURIComponent(post.username)}`}
                      className={styles.fastFeedUsername}
                    >
                      {post.user}
                    </Link>
                    <span className={styles.fastFeedActionLabel}>reseñó</span>
                  </div>

                  <div
                    className={styles.fastFeedRating}
                    aria-label={`Puntuación ${post.rating} de 5`}
                  >
                    {[1, 2, 3, 4, 5].map((s) => (
                      <span
                        key={s}
                        style={{
                          fontSize: 10,
                          color: s <= post.rating ? C.gold : C.textMuted,
                        }}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </header>

                <Link to={filmHref} className={styles.fastFeedFilmTitle}>
                  {post.film}
                </Link>

                <Link to={threadHref} style={{ textDecoration: "none" }}>
                  <p className={styles.fastFeedReviewText}>
                    {post.text || "Sin comentario escrito."}
                  </p>
                </Link>

                <footer className={styles.fastFeedFooter}>
                  <div className={styles.fastFeedMetrics}>
                    <button
                      type="button"
                      onClick={() => handleToggleFeedLike(post.id)}
                      disabled={likeBusyIds.has(post.id)}
                      aria-pressed={isLiked}
                      className={styles.fastFeedMetricBtn}
                      style={{
                        color: isLiked ? C.accent : C.textSoft,
                        cursor: likeBusyIds.has(post.id) ? "default" : "pointer",
                      }}
                    >
                      <Heart
                        size={13}
                        strokeWidth={1.5}
                        fill={isLiked ? C.accent : "none"}
                      />
                      <span>{post.likes}</span>
                    </button>
                    <Link
                      to={threadHref}
                      className={styles.fastFeedMetricBtn}
                      style={{ color: C.textMuted }}
                    >
                      <MessageCircle size={12} strokeWidth={1.5} />
                      <span>{post.comments || 0}</span>
                    </Link>
                  </div>

                  <Link to={threadHref} className={styles.fastFeedReadMore}>
                    Leer reseña <ArrowRight size={11} />
                  </Link>
                </footer>
              </div>
            </motion.article>
          );
        })}

        <Link
          to="/feed"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "16px 0",
            color: C.accent,
            textDecoration: "none",
            fontFamily: SANS,
            fontSize: 11,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
          }}
        >
          Abrir el feed completo <ArrowRight size={13} />
        </Link>
      </div>
    </motion.div>
  );
};
