-- CreateTable: Centralized Super Admin file upload size management matrix
CREATE TABLE IF NOT EXISTS `upload_limit_settings` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `setting_key` VARCHAR(80) NOT NULL,
  `upload_location` VARCHAR(160) NOT NULL,
  `module` VARCHAR(60) NOT NULL,
  `file_category` VARCHAR(40) NOT NULL,
  `file_type_label` VARCHAR(60) NOT NULL,
  `accepted_extensions` VARCHAR(200) NOT NULL,
  `max_size_mb` INTEGER NOT NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `display_order` INTEGER NOT NULL DEFAULT 0,
  `updated_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `upload_limit_settings_setting_key_key`(`setting_key`),
  INDEX `idx_upload_limits_category_order`(`file_category`, `display_order`),
  INDEX `idx_upload_limits_updater`(`updated_by`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `upload_limit_settings`
  ADD CONSTRAINT `upload_limit_settings_updated_by_fkey`
  FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
