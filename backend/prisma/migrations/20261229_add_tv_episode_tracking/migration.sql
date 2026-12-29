CREATE TABLE IF NOT EXISTS `tv_episode_progress` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tmdb_tv_id` INT NOT NULL,
  `season_number` INT NOT NULL,
  `episode_number` INT NOT NULL,
  `watched_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uniq_tv_ep_progress_user_ep` (`user_id`, `tmdb_tv_id`, `season_number`, `episode_number`),
  INDEX `idx_tv_ep_progress_user_watched` (`user_id`, `watched_at`),
  INDEX `idx_tv_ep_progress_user_tv` (`user_id`, `tmdb_tv_id`),
  CONSTRAINT `fk_tv_ep_progress_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tv_season_favorites` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tmdb_tv_id` INT NOT NULL,
  `season_number` INT NOT NULL,
  `episode_number` INT NOT NULL,
  `updated_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uniq_tv_season_fav_user_season` (`user_id`, `tmdb_tv_id`, `season_number`),
  INDEX `idx_tv_season_fav_user_tv` (`user_id`, `tmdb_tv_id`),
  CONSTRAINT `fk_tv_season_fav_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tv_episode_ratings` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tmdb_tv_id` INT NOT NULL,
  `season_number` INT NOT NULL,
  `episode_number` INT NOT NULL,
  `rating` DECIMAL(2, 1) NOT NULL,
  `updated_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `uniq_tv_ep_rating_user_ep` (`user_id`, `tmdb_tv_id`, `season_number`, `episode_number`),
  INDEX `idx_tv_ep_rating_ep` (`tmdb_tv_id`, `season_number`, `episode_number`),
  CONSTRAINT `fk_tv_ep_rating_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tv_episode_comments` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tmdb_tv_id` INT NOT NULL,
  `season_number` INT NOT NULL,
  `episode_number` INT NOT NULL,
  `content` TEXT NOT NULL,
  `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_tv_ep_comment_ep_created` (`tmdb_tv_id`, `season_number`, `episode_number`, `created_at`),
  INDEX `idx_tv_ep_comment_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_tv_ep_comment_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
