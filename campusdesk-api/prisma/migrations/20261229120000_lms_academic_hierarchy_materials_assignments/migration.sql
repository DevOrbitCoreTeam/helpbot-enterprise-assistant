-- Non-destructive migration: Professional LMS Course Materials, PDF Page Progress & Assignment PDF Support
-- Preserves all existing users, departments, courses, registrations, activities, submissions, and examinations.

-- 1. Extend activity_submissions.status enum (backward-compatible with existing Submitted & Graded rows)
ALTER TABLE `activity_submissions`
  MODIFY COLUMN `status` ENUM('NotStarted', 'InProgress', 'Submitted', 'UnderReview', 'Graded', 'LateSubmission') NOT NULL DEFAULT 'Submitted';

-- 2. Extend course_activities with Markdown content and optional single handout PDF metadata
ALTER TABLE `course_activities`
  ADD COLUMN `content_markdown` TEXT NOT NULL AFTER `instructions`,
  ADD COLUMN `attachment_file_name` VARCHAR(255) NULL AFTER `content_markdown`,
  ADD COLUMN `attachment_stored_path` VARCHAR(255) NULL AFTER `attachment_file_name`,
  ADD COLUMN `attachment_size_bytes` INTEGER NULL AFTER `attachment_stored_path`,
  ADD COLUMN `attachment_mime_type` VARCHAR(100) NULL AFTER `attachment_size_bytes`;

-- 3. Extend activity_submissions with written response, optional PDF submission metadata, and late flag
ALTER TABLE `activity_submissions`
  ADD COLUMN `written_response` TEXT NOT NULL AFTER `answers_json`,
  ADD COLUMN `submission_file_name` VARCHAR(255) NULL AFTER `written_response`,
  ADD COLUMN `submission_stored_path` VARCHAR(255) NULL AFTER `submission_file_name`,
  ADD COLUMN `submission_size_bytes` INTEGER NULL AFTER `submission_stored_path`,
  ADD COLUMN `submission_mime_type` VARCHAR(100) NULL AFTER `submission_size_bytes`,
  ADD COLUMN `is_late` BOOLEAN NOT NULL DEFAULT false AFTER `submission_mime_type`;

-- 4. Create course_materials table
CREATE TABLE IF NOT EXISTS `course_materials` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `course_id` INTEGER NOT NULL,
  `uploaded_by` INTEGER NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT NOT NULL,
  `kind` ENUM('pdf', 'image') NOT NULL DEFAULT 'pdf',
  `file_name` VARCHAR(255) NOT NULL,
  `stored_path` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
  `file_size_bytes` INTEGER NOT NULL DEFAULT 0,
  `total_pages` INTEGER NOT NULL DEFAULT 1,
  `is_published` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  INDEX `idx_course_materials_course_pub`(`course_id`, `is_published`),
  PRIMARY KEY (`id`),
  CONSTRAINT `course_materials_course_id_fkey`
    FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `course_materials_uploaded_by_fkey`
    FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 5. Create course_material_progress table
CREATE TABLE IF NOT EXISTS `course_material_progress` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `material_id` INTEGER NOT NULL,
  `student_id` INTEGER NOT NULL,
  `total_pages` INTEGER NOT NULL DEFAULT 1,
  `pages_read_count` INTEGER NOT NULL DEFAULT 0,
  `last_page_viewed` INTEGER NOT NULL DEFAULT 1,
  `progress_percent` INTEGER NOT NULL DEFAULT 0,
  `status` ENUM('NotStarted', 'InProgress', 'Completed') NOT NULL DEFAULT 'NotStarted',
  `first_opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_viewed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `completed_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `uq_material_progress_student`(`material_id`, `student_id`),
  INDEX `idx_material_progress_student`(`student_id`),
  PRIMARY KEY (`id`),
  CONSTRAINT `course_material_progress_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `course_materials`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `course_material_progress_student_id_fkey`
    FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 6. Create course_material_page_reads table
CREATE TABLE IF NOT EXISTS `course_material_page_reads` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `material_id` INTEGER NOT NULL,
  `student_id` INTEGER NOT NULL,
  `page_number` INTEGER NOT NULL,
  `viewed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `uq_material_page_read`(`material_id`, `student_id`, `page_number`),
  INDEX `idx_material_page_read_lookup`(`material_id`, `student_id`),
  PRIMARY KEY (`id`),
  CONSTRAINT `course_material_page_reads_material_id_fkey`
    FOREIGN KEY (`material_id`) REFERENCES `course_materials`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `course_material_page_reads_student_id_fkey`
    FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
