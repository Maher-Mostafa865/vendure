import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Add the selected preset and the archive of other presets' overrides.
 * Existing rows become Classic, which is the Phase 1 stylesheet palette.
 */
export class StorefrontThemePreset1795800000000 implements MigrationInterface {
    name = 'StorefrontThemePreset1795800000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "storefront_theme"
            ADD COLUMN IF NOT EXISTS "presetId" character varying NOT NULL DEFAULT 'classic'
        `);
        await queryRunner.query(`
            ALTER TABLE "storefront_theme"
            ADD COLUMN IF NOT EXISTS "presetLibrary" text
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "storefront_theme" DROP COLUMN IF EXISTS "presetLibrary"`);
        await queryRunner.query(`ALTER TABLE "storefront_theme" DROP COLUMN IF EXISTS "presetId"`);
    }
}
