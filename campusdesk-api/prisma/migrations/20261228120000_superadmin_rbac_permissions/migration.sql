-- Non-destructive migration: Super Admin User Types & Database-Driven Module/Feature Access Control
-- Preserves all existing users, sessions, and academic records.

-- 1. Extend users.role enum to include super_admin and custom
ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('super_admin', 'hod', 'professor', 'student', 'custom') NOT NULL;

-- 2. Create user_types table
CREATE TABLE IF NOT EXISTS `user_types` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `base_role` ENUM('super_admin', 'hod', 'professor', 'student', 'custom') NOT NULL DEFAULT 'custom',
  `is_system` BOOLEAN NOT NULL DEFAULT false,
  `is_super_admin` BOOLEAN NOT NULL DEFAULT false,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `display_order` INTEGER NOT NULL DEFAULT 100,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `user_types_code_key`(`code`),
  UNIQUE INDEX `user_types_name_key`(`name`),
  INDEX `idx_user_types_order`(`display_order`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. Create permissions catalog table
CREATE TABLE IF NOT EXISTS `permissions` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `permission_key` VARCHAR(96) NOT NULL,
  `module` VARCHAR(64) NOT NULL,
  `module_label` VARCHAR(100) NOT NULL,
  `feature` VARCHAR(120) NOT NULL,
  `description` VARCHAR(400) NOT NULL DEFAULT '',
  `display_order` INTEGER NOT NULL DEFAULT 0,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `permissions_permission_key_key`(`permission_key`),
  INDEX `idx_permissions_module_order`(`module`, `display_order`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 4. Create user_type_permissions mapping table
CREATE TABLE IF NOT EXISTS `user_type_permissions` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `user_type_id` INTEGER NOT NULL,
  `permission_id` INTEGER NOT NULL,
  `is_enabled` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `uq_user_type_permission`(`user_type_id`, `permission_id`),
  INDEX `idx_utp_type_enabled`(`user_type_id`, `is_enabled`),
  PRIMARY KEY (`id`),
  CONSTRAINT `user_type_permissions_user_type_id_fkey`
    FOREIGN KEY (`user_type_id`) REFERENCES `user_types`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `user_type_permissions_permission_id_fkey`
    FOREIGN KEY (`permission_id`) REFERENCES `permissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 5. Add user_type_id foreign key on users
ALTER TABLE `users`
  ADD COLUMN `user_type_id` INTEGER NULL AFTER `role`,
  ADD INDEX `idx_users_user_type`(`user_type_id`),
  ADD CONSTRAINT `users_user_type_id_fkey`
    FOREIGN KEY (`user_type_id`) REFERENCES `user_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- 6. Seed built-in system user types idempotently
INSERT IGNORE INTO `user_types` (`code`, `name`, `description`, `base_role`, `is_system`, `is_super_admin`, `is_active`, `display_order`)
VALUES
  ('super_admin', 'Super Admin', 'Unrestricted platform administrator with full module and access control.', 'super_admin', true, true, true, 1),
  ('hod', 'HOD', 'Head of Department with administrative oversight across academic operations.', 'hod', true, false, true, 2),
  ('professor', 'Professor', 'Faculty workspace for teaching courses, grading, library, fees, and exams.', 'professor', true, false, true, 3),
  ('student', 'Student', 'Learner workspace for profile, course enrollment, library, fees, and exams.', 'student', true, false, true, 4);

-- 7. Backfill existing users to their matching built-in user_type_id
UPDATE `users` u
JOIN `user_types` ut ON ut.`code` = u.`role`
SET u.`user_type_id` = ut.`id`
WHERE u.`user_type_id` IS NULL;
