-- AlterTable
ALTER TABLE `Schools` ADD COLUMN `enabledModules` JSON NULL,
    ADD COLUMN `forceLogoutAt` DATETIME(3) NULL,
    ADD COLUMN `studentQuota` INTEGER NOT NULL DEFAULT 150;

-- AlterTable
ALTER TABLE `Users` MODIFY `role` ENUM('admin', 'dorm_master', 'unassigned', 'super_admin') NOT NULL DEFAULT 'unassigned';

-- CreateTable
CREATE TABLE `Subscriptions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `schoolId` INTEGER NOT NULL,
    `moduleKey` VARCHAR(50) NOT NULL,
    `tierKey` VARCHAR(50) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `expiresAt` DATETIME(3) NULL,
    `intasendRef` VARCHAR(100) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Subscriptions_schoolId_moduleKey_idx`(`schoolId`, `moduleKey`),
    INDEX `Subscriptions_schoolId_status_idx`(`schoolId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Coupons` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(50) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `value` DECIMAL(10, 2) NOT NULL,
    `description` VARCHAR(255) NULL,
    `expiresAt` DATETIME(3) NULL,
    `maxRedemptions` INTEGER NULL,
    `usedCount` INTEGER NOT NULL DEFAULT 0,
    `moduleKey` VARCHAR(50) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdBy` INTEGER NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Coupons_code_key`(`code`),
    INDEX `Coupons_code_idx`(`code`),
    INDEX `Coupons_isActive_idx`(`isActive`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CouponRedemptions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `couponId` INTEGER NOT NULL,
    `schoolId` INTEGER NOT NULL,
    `moduleKey` VARCHAR(50) NOT NULL,
    `discountAmount` DECIMAL(10, 2) NOT NULL,
    `redeemedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CouponRedemptions_schoolId_idx`(`schoolId`),
    INDEX `CouponRedemptions_couponId_idx`(`couponId`),
    UNIQUE INDEX `CouponRedemptions_couponId_schoolId_moduleKey_key`(`couponId`, `schoolId`, `moduleKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Subscriptions` ADD CONSTRAINT `Subscriptions_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CouponRedemptions` ADD CONSTRAINT `CouponRedemptions_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `Coupons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CouponRedemptions` ADD CONSTRAINT `CouponRedemptions_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `Schools`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
