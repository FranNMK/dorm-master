-- CreateTable
CREATE TABLE `AcademicYear` (
    `yearId` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `label` VARCHAR(20) NOT NULL,
    `isCurrent` BOOLEAN NOT NULL DEFAULT false,

    INDEX `AcademicYear_schoolId_idx`(`schoolId` ASC),
    UNIQUE INDEX `AcademicYear_schoolId_label_key`(`schoolId` ASC, `label` ASC),
    UNIQUE INDEX `AcademicYear_schoolId_yearId_key`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`yearId` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `userId` VARCHAR(100) NOT NULL,
    `action` VARCHAR(50) NOT NULL,
    `targetTable` VARCHAR(50) NOT NULL,
    `rowCount` INTEGER NOT NULL,
    `timestamp` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `details` JSON NULL,

    INDEX `AuditLog_schoolId_timestamp_idx`(`schoolId` ASC, `timestamp` ASC),
    INDEX `AuditLog_schoolId_userId_idx`(`schoolId` ASC, `userId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Beds` (
    `schoolId` INTEGER NOT NULL,
    `bedNo` VARCHAR(20) NOT NULL,
    `dormCode` VARCHAR(20) NOT NULL,
    `cubeId` INTEGER NOT NULL,
    `bedCategory` ENUM('lower_odd', 'upper_even', 'single') NOT NULL DEFAULT 'lower_odd',
    `bedStatus` ENUM('ok', 'needs_repair') NOT NULL DEFAULT 'ok',
    `isOccupied` BOOLEAN NOT NULL DEFAULT false,

    INDEX `Beds_schoolId_bedCategory_isOccupied_dormCode_idx`(`schoolId` ASC, `bedCategory` ASC, `isOccupied` ASC, `dormCode` ASC),
    INDEX `Beds_schoolId_cubeId_idx`(`schoolId` ASC, `cubeId` ASC),
    INDEX `Beds_schoolId_dormCode_cubeId_idx`(`schoolId` ASC, `dormCode` ASC, `cubeId` ASC),
    INDEX `Beds_schoolId_dormCode_isOccupied_idx`(`schoolId` ASC, `dormCode` ASC, `isOccupied` ASC),
    PRIMARY KEY (`schoolId` ASC, `bedNo` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BedsAssignment` (
    `assignId` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `stAdmNo` VARCHAR(20) NOT NULL,
    `bedNo` VARCHAR(20) NOT NULL,
    `yearId` INTEGER NOT NULL,
    `startDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endDate` DATETIME(3) NULL,

    INDEX `BedsAssignment_schoolId_bedNo_endDate_idx`(`schoolId` ASC, `bedNo` ASC, `endDate` ASC),
    INDEX `BedsAssignment_schoolId_stAdmNo_endDate_idx`(`schoolId` ASC, `stAdmNo` ASC, `endDate` ASC),
    INDEX `BedsAssignment_schoolId_yearId_idx`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`assignId` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CleanerAssignments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `stAdmNo` VARCHAR(20) NOT NULL,
    `groupId` INTEGER NOT NULL,
    `yearId` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `assignedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CleanerAssignments_schoolId_groupId_yearId_idx`(`schoolId` ASC, `groupId` ASC, `yearId` ASC),
    UNIQUE INDEX `CleanerAssignments_schoolId_stAdmNo_yearId_key`(`schoolId` ASC, `stAdmNo` ASC, `yearId` ASC),
    INDEX `CleanerAssignments_schoolId_yearId_fkey`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CleaningAreas` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `CleaningAreas_schoolId_id_key`(`schoolId` ASC, `id` ASC),
    INDEX `CleaningAreas_schoolId_idx`(`schoolId` ASC),
    UNIQUE INDEX `CleaningAreas_schoolId_name_key`(`schoolId` ASC, `name` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CleaningGroups` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `areaId` INTEGER NOT NULL,
    `yearId` INTEGER NOT NULL,
    `groupName` VARCHAR(100) NOT NULL,
    `headcount` INTEGER NOT NULL,
    `supervisorAdmNo` VARCHAR(20) NOT NULL,
    `condition` ENUM('open', 'class_only', 'stream_only') NOT NULL DEFAULT 'open',
    `conditionValue` VARCHAR(20) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `CleaningGroups_schoolId_areaId_yearId_groupName_key`(`schoolId` ASC, `areaId` ASC, `yearId` ASC, `groupName` ASC),
    INDEX `CleaningGroups_schoolId_areaId_yearId_idx`(`schoolId` ASC, `areaId` ASC, `yearId` ASC),
    UNIQUE INDEX `CleaningGroups_schoolId_id_key`(`schoolId` ASC, `id` ASC),
    INDEX `CleaningGroups_schoolId_supervisorAdmNo_fkey`(`schoolId` ASC, `supervisorAdmNo` ASC),
    INDEX `CleaningGroups_schoolId_yearId_fkey`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Cubes` (
    `cubeId` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `dormCode` VARCHAR(20) NOT NULL,
    `location` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `Cubes_schoolId_cubeId_key`(`schoolId` ASC, `cubeId` ASC),
    INDEX `Cubes_schoolId_dormCode_idx`(`schoolId` ASC, `dormCode` ASC),
    PRIMARY KEY (`cubeId` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DormSecretaries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `stAdmNo` VARCHAR(20) NOT NULL,
    `dormCode` VARCHAR(20) NOT NULL,
    `yearId` INTEGER NOT NULL,
    `role` ENUM('secretary', 'assistant_secretary') NOT NULL DEFAULT 'secretary',
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    INDEX `DormSecretaries_schoolId_dormCode_yearId_idx`(`schoolId` ASC, `dormCode` ASC, `yearId` ASC),
    UNIQUE INDEX `DormSecretaries_schoolId_stAdmNo_yearId_role_key`(`schoolId` ASC, `stAdmNo` ASC, `yearId` ASC, `role` ASC),
    INDEX `DormSecretaries_schoolId_yearId_fkey`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Dorms` (
    `schoolId` INTEGER NOT NULL,
    `dormCode` VARCHAR(20) NOT NULL,
    `dName` VARCHAR(100) NOT NULL,
    `capacity` INTEGER NOT NULL,
    `patron` VARCHAR(100) NOT NULL,

    INDEX `Dorms_schoolId_idx`(`schoolId` ASC),
    PRIMARY KEY (`schoolId` ASC, `dormCode` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Prefects` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `stAdmNo` VARCHAR(20) NOT NULL,
    `yearId` INTEGER NOT NULL,
    `roleName` VARCHAR(100) NOT NULL,
    `scope` ENUM('dormitory', 'tuition', 'both') NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Prefects_schoolId_stAdmNo_yearId_roleName_key`(`schoolId` ASC, `stAdmNo` ASC, `yearId` ASC, `roleName` ASC),
    INDEX `Prefects_schoolId_yearId_idx`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Schools` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `motto` VARCHAR(255) NULL,
    `address` VARCHAR(255) NULL,
    `phone` VARCHAR(50) NULL,
    `email` VARCHAR(255) NULL,
    `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Schools_code_key`(`code` ASC),
    UNIQUE INDEX `Schools_slug_key`(`slug` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Students` (
    `schoolId` INTEGER NOT NULL,
    `stAdmNo` VARCHAR(20) NOT NULL,
    `stName` VARCHAR(100) NOT NULL,
    `cClass` VARCHAR(10) NOT NULL,
    `stream` VARCHAR(10) NOT NULL,
    `assessmentNo` VARCHAR(20) NULL,
    `yearId` INTEGER NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archivedAt` DATETIME(3) NULL,
    `requiresSingleBed` BOOLEAN NOT NULL DEFAULT false,
    `specialNeedNote` TEXT NULL,

    INDEX `Students_schoolId_assessmentNo_idx`(`schoolId` ASC, `assessmentNo` ASC),
    INDEX `Students_schoolId_cClass_stream_idx`(`schoolId` ASC, `cClass` ASC, `stream` ASC),
    INDEX `Students_schoolId_requiresSingleBed_idx`(`schoolId` ASC, `requiresSingleBed` ASC),
    INDEX `Students_schoolId_status_idx`(`schoolId` ASC, `status` ASC),
    INDEX `Students_schoolId_yearId_idx`(`schoolId` ASC, `yearId` ASC),
    PRIMARY KEY (`schoolId` ASC, `stAdmNo` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NULL,
    `email` VARCHAR(255) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `role` ENUM('admin', 'dorm_master', 'unassigned') NOT NULL DEFAULT 'unassigned',
    `dormScope` JSON NULL,
    `resetToken` VARCHAR(100) NULL,
    `resetExpiry` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Users_email_key`(`email` ASC),
    INDEX `Users_schoolId_idx`(`schoolId` ASC),
    PRIMARY KEY (`id` ASC)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AcademicYear` ADD CONSTRAINT `AcademicYear_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Beds` ADD CONSTRAINT `Beds_schoolId_cubeId_fkey` FOREIGN KEY (`schoolId`, `cubeId`) REFERENCES `Cubes`(`schoolId`, `cubeId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Beds` ADD CONSTRAINT `Beds_schoolId_dormCode_fkey` FOREIGN KEY (`schoolId`, `dormCode`) REFERENCES `Dorms`(`schoolId`, `dormCode`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Beds` ADD CONSTRAINT `Beds_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedsAssignment` ADD CONSTRAINT `BedsAssignment_schoolId_bedNo_fkey` FOREIGN KEY (`schoolId`, `bedNo`) REFERENCES `Beds`(`schoolId`, `bedNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedsAssignment` ADD CONSTRAINT `BedsAssignment_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedsAssignment` ADD CONSTRAINT `BedsAssignment_schoolId_stAdmNo_fkey` FOREIGN KEY (`schoolId`, `stAdmNo`) REFERENCES `Students`(`schoolId`, `stAdmNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BedsAssignment` ADD CONSTRAINT `BedsAssignment_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleanerAssignments` ADD CONSTRAINT `CleanerAssignments_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleanerAssignments` ADD CONSTRAINT `CleanerAssignments_schoolId_groupId_fkey` FOREIGN KEY (`schoolId`, `groupId`) REFERENCES `CleaningGroups`(`schoolId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleanerAssignments` ADD CONSTRAINT `CleanerAssignments_schoolId_stAdmNo_fkey` FOREIGN KEY (`schoolId`, `stAdmNo`) REFERENCES `Students`(`schoolId`, `stAdmNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleanerAssignments` ADD CONSTRAINT `CleanerAssignments_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleaningAreas` ADD CONSTRAINT `CleaningAreas_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleaningGroups` ADD CONSTRAINT `CleaningGroups_schoolId_areaId_fkey` FOREIGN KEY (`schoolId`, `areaId`) REFERENCES `CleaningAreas`(`schoolId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleaningGroups` ADD CONSTRAINT `CleaningGroups_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleaningGroups` ADD CONSTRAINT `CleaningGroups_schoolId_supervisorAdmNo_fkey` FOREIGN KEY (`schoolId`, `supervisorAdmNo`) REFERENCES `Students`(`schoolId`, `stAdmNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CleaningGroups` ADD CONSTRAINT `CleaningGroups_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cubes` ADD CONSTRAINT `Cubes_schoolId_dormCode_fkey` FOREIGN KEY (`schoolId`, `dormCode`) REFERENCES `Dorms`(`schoolId`, `dormCode`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Cubes` ADD CONSTRAINT `Cubes_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DormSecretaries` ADD CONSTRAINT `DormSecretaries_schoolId_dormCode_fkey` FOREIGN KEY (`schoolId`, `dormCode`) REFERENCES `Dorms`(`schoolId`, `dormCode`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DormSecretaries` ADD CONSTRAINT `DormSecretaries_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DormSecretaries` ADD CONSTRAINT `DormSecretaries_schoolId_stAdmNo_fkey` FOREIGN KEY (`schoolId`, `stAdmNo`) REFERENCES `Students`(`schoolId`, `stAdmNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DormSecretaries` ADD CONSTRAINT `DormSecretaries_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Dorms` ADD CONSTRAINT `Dorms_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prefects` ADD CONSTRAINT `Prefects_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prefects` ADD CONSTRAINT `Prefects_schoolId_stAdmNo_fkey` FOREIGN KEY (`schoolId`, `stAdmNo`) REFERENCES `Students`(`schoolId`, `stAdmNo`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Prefects` ADD CONSTRAINT `Prefects_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Students` ADD CONSTRAINT `Students_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Students` ADD CONSTRAINT `Students_schoolId_yearId_fkey` FOREIGN KEY (`schoolId`, `yearId`) REFERENCES `AcademicYear`(`schoolId`, `yearId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Users` ADD CONSTRAINT `Users_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

