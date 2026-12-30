-- CreateTable: Centralized database binary attachment storage (LONGBLOB)
CREATE TABLE IF NOT EXISTS `attachments` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `module` VARCHAR(60) NOT NULL,
  `record_id` INTEGER NOT NULL,
  `storage_key` VARCHAR(160) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_extension` VARCHAR(20) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `file_size_bytes` INTEGER NOT NULL,
  `content` LONGBLOB NOT NULL,
  `uploaded_by` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `attachments_storage_key_key`(`storage_key`),
  INDEX `idx_attachments_module_record`(`module`, `record_id`),
  INDEX `idx_attachments_uploader`(`uploaded_by`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `attachments`
  ADD CONSTRAINT `attachments_uploaded_by_fkey`
  FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
