-- MySQL Workbench Forward Engineering

SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0;
SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0;
SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

-- -----------------------------------------------------
-- Schema CST3106_ASSIGNMENT3
-- -----------------------------------------------------
DROP SCHEMA IF EXISTS `CST3106_ASSIGNMENT3` ;
CREATE SCHEMA IF NOT EXISTS `CST3106_ASSIGNMENT3` DEFAULT CHARACTER SET utf8mb3 ;
USE `CST3106_ASSIGNMENT3` ;

-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`injury_types`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`injury_types` (
  `injury_type_id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(30) NOT NULL,
  PRIMARY KEY (`injury_type_id`),
  UNIQUE INDEX `uq_injury_types_name` (`name` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`priorities`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`priorities` (
  `ctas_level` TINYINT NOT NULL,
  `name` VARCHAR(30) NOT NULL,
  `target_minutes` INT NOT NULL,
  PRIMARY KEY (`ctas_level`),
  UNIQUE INDEX `uq_priorities_name` (`name` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`staff`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`staff` (
  `staff_id` INT NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('[role1]', '[role2]', '[role3]') NOT NULL,
  `created_at` TIMESTAMP NOT NULL,
  PRIMARY KEY (`staff_id`),
  UNIQUE INDEX `uq_staff_email` (`email` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`patients`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`patients` (
  `patient_id` INT NOT NULL AUTO_INCREMENT,
  `health_card_number` VARCHAR(20) NULL DEFAULT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `date_of_birth` DATE NOT NULL,
  `phone` VARCHAR(20) NULL DEFAULT NULL,
  `allergies` VARCHAR(255) NULL DEFAULT NULL,
  `medical_notes` TEXT NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL,
  PRIMARY KEY (`patient_id`),
  UNIQUE INDEX `uq_patients_health_card` (`health_card_number` ASC) VISIBLE)
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`visits`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`visits` (
  `visit_id` INT NOT NULL AUTO_INCREMENT,
  `ctas_level` TINYINT NOT NULL,
  `patient_id` INT NOT NULL,
  `added_by` INT NOT NULL,
  `code` CHAR(3) NOT NULL,
  `pain_level` TINYINT NULL DEFAULT NULL,
  `status` ENUM('[status1]', '[status2]', '[status3]') NOT NULL,
  `registered_at` TIMESTAMP NOT NULL,
  `closed_at` TIMESTAMP NULL DEFAULT NULL,
  `treatment_notes` TEXT NULL DEFAULT NULL,
  PRIMARY KEY (`visit_id`),
  INDEX `idx_visits_ctas_level` (`ctas_level` ASC) VISIBLE,
  INDEX `idx_visits_patient_id` (`patient_id` ASC) VISIBLE,
  INDEX `idx_visits_added_by` (`added_by` ASC) VISIBLE,
  CONSTRAINT `fk_visits_patient`
    FOREIGN KEY (`patient_id`)
    REFERENCES `CST3106_ASSIGNMENT3`.`patients` (`patient_id`),
  CONSTRAINT `fk_visits_priority`
    FOREIGN KEY (`ctas_level`)
    REFERENCES `CST3106_ASSIGNMENT3`.`priorities` (`ctas_level`),
  CONSTRAINT `fk_visits_staff`
    FOREIGN KEY (`added_by`)
    REFERENCES `CST3106_ASSIGNMENT3`.`staff` (`staff_id`))
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`level_changes`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`level_changes` (
  `change_id` INT NOT NULL AUTO_INCREMENT,
  `visit_id` INT NOT NULL,
  `staff_id` INT NOT NULL,
  `new_level` TINYINT NOT NULL,
  `old_level` TINYINT NOT NULL,
  `changed_at` TIMESTAMP NOT NULL,
  PRIMARY KEY (`change_id`),
  INDEX `idx_level_changes_visit_id` (`visit_id` ASC) VISIBLE,
  INDEX `idx_level_changes_staff_id` (`staff_id` ASC) VISIBLE,
  INDEX `idx_level_changes_new_level` (`new_level` ASC) VISIBLE,
  INDEX `idx_level_changes_old_level` (`old_level` ASC) VISIBLE,
  CONSTRAINT `fk_level_changes_new_level`
    FOREIGN KEY (`new_level`)
    REFERENCES `CST3106_ASSIGNMENT3`.`priorities` (`ctas_level`),
  CONSTRAINT `fk_level_changes_old_level`
    FOREIGN KEY (`old_level`)
    REFERENCES `CST3106_ASSIGNMENT3`.`priorities` (`ctas_level`),
  CONSTRAINT `fk_level_changes_staff`
    FOREIGN KEY (`staff_id`)
    REFERENCES `CST3106_ASSIGNMENT3`.`staff` (`staff_id`),
  CONSTRAINT `fk_level_changes_visit`
    FOREIGN KEY (`visit_id`)
    REFERENCES `CST3106_ASSIGNMENT3`.`visits` (`visit_id`))
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


-- -----------------------------------------------------
-- Table `CST3106_ASSIGNMENT3`.`visit_injuries`
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `CST3106_ASSIGNMENT3`.`visit_injuries` (
  `visit_id` INT NOT NULL,
  `injury_type_id` INT NOT NULL,
  PRIMARY KEY (`visit_id`, `injury_type_id`),
  INDEX `idx_visit_injuries_injury_type_id` (`injury_type_id` ASC) VISIBLE,
  CONSTRAINT `fk_visit_injuries_injury_type`
    FOREIGN KEY (`injury_type_id`)
    REFERENCES `CST3106_ASSIGNMENT3`.`injury_types` (`injury_type_id`),
  CONSTRAINT `fk_visit_injuries_visit`
    FOREIGN KEY (`visit_id`)
    REFERENCES `CST3106_ASSIGNMENT3`.`visits` (`visit_id`))
ENGINE = InnoDB
DEFAULT CHARACTER SET = utf8mb4
COLLATE = utf8mb4_0900_ai_ci;


SET SQL_MODE=@OLD_SQL_MODE;
SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;
SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS;
