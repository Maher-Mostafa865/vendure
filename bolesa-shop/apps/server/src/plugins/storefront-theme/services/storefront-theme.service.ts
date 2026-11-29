import { Injectable } from '@nestjs/common';
import {
    ChannelService,
    Logger,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { themeToCss } from '../color/css';
import {
    applyThemeSelection,
    classicPreset,
    CLASSIC_PRESET_ID,
    presetById,
    resolveChannelTheme,
    sanitizeLibrary,
    type PresetLibrary,
} from '../color/presets';
import { THEME_VERSION, type ColorScheme } from '../color/tokens';
import { mergeScheme, parseSchemeInput, ThemeColorError } from '../color/theme-state';
import { StorefrontTheme } from '../entities/storefront-theme.entity';
import { postStorefrontRevalidation } from '../../storefront-revalidation/post-storefront-revalidation';

const loggerCtx = 'StorefrontThemeService';

export interface StorefrontThemeView {
    channelId: string;
    presetId: string;
    presetKnown: boolean;
    customized: boolean;
    version: number;
    revision: string;
    light: ColorScheme;
    dark: ColorScheme;
    defaultsLight: ColorScheme;
    defaultsDark: ColorScheme;
    presetLibrary: PresetLibrary;
    previewUrl: string | null;
}

@Injectable()
export class StorefrontThemeService {
    constructor(
        private connection: TransactionalConnection,
        private channelService: ChannelService,
    ) {}

    /**
     * One palette per channel. The join predicate is the same rule as
     * themeForChannel: a row is visible only for a channel linked in the join table.
     */
    async getForChannel(ctx: RequestContext): Promise<StorefrontTheme | null> {
        return this.connection.rawConnection
            .getRepository(StorefrontTheme)
            .createQueryBuilder('theme')
            .innerJoin('theme.channels', 'channel', 'channel.id = :channelId', {
                channelId: ctx.channelId,
            })
            .orderBy('theme.id', 'ASC')
            .getOne();
    }

    async getView(ctx: RequestContext): Promise<StorefrontThemeView> {
        return this.toView(ctx, await this.getForChannel(ctx));
    }

    async getShopCss(ctx: RequestContext): Promise<{ version: number; css: string }> {
        const entity = await this.getForChannel(ctx);
        const resolved = resolveChannelTheme(entity);
        return {
            version: entity?.configVersion ?? THEME_VERSION,
            css: themeToCss(resolved.cssLight, resolved.cssDark),
        };
    }

    async update(
        ctx: RequestContext,
        input: { presetId?: string | null; light?: unknown; dark?: unknown },
    ): Promise<StorefrontThemeView> {
        const current = await this.getForChannel(ctx);
        const currentPresetId = current?.presetId || CLASSIC_PRESET_ID;
        const nextPresetId = this.presetId(input.presetId, currentPresetId);
        const preset = presetById(nextPresetId) ?? classicPreset();
        const editedLight = mergeScheme(preset.light, this.parse(input.light, 'light'));
        const editedDark = mergeScheme(preset.dark, this.parse(input.dark, 'dark'));
        const entity = await this.saveSelection(ctx, current, {
            nextPresetId,
            editedLight,
            editedDark,
        });
        await this.refreshStorefront();
        return this.toView(ctx, entity);
    }

    async reset(ctx: RequestContext): Promise<StorefrontThemeView> {
        const current = await this.getForChannel(ctx);
        const preset = presetById(current?.presetId) ?? classicPreset();
        const entity = await this.saveSelection(ctx, current, {
            nextPresetId: preset.id,
            editedLight: preset.light,
            editedDark: preset.dark,
        });
        await this.refreshStorefront();
        return this.toView(ctx, entity);
    }

    private async saveSelection(
        ctx: RequestContext,
        current: StorefrontTheme | null,
        input: { nextPresetId: string; editedLight: ColorScheme; editedDark: ColorScheme },
    ): Promise<StorefrontTheme> {
        const selection = this.select(current, input);
        let entity = current;
        if (!entity) {
            entity = new StorefrontTheme({
                configVersion: THEME_VERSION,
                presetId: CLASSIC_PRESET_ID,
                light: {},
                dark: {},
                presetLibrary: {},
            });
            await this.channelService.assignToCurrentChannel(entity, ctx);
        }
        entity.configVersion = THEME_VERSION;
        entity.presetId = selection.presetId;
        entity.light = selection.light;
        entity.dark = selection.dark;
        entity.presetLibrary = selection.library;
        return this.connection.getRepository(ctx, StorefrontTheme).save(entity);
    }

    private select(
        current: StorefrontTheme | null,
        input: { nextPresetId: string; editedLight: ColorScheme; editedDark: ColorScheme },
    ) {
        try {
            return applyThemeSelection({
                currentPresetId: current?.presetId,
                currentLight: current?.light,
                currentDark: current?.dark,
                library: current?.presetLibrary,
                nextPresetId: input.nextPresetId,
                editedLight: input.editedLight,
                editedDark: input.editedDark,
            });
        } catch (error) {
            if (error instanceof ThemeColorError) {
                throw new UserInputError(error.message);
            }
            throw error;
        }
    }

    private toView(ctx: RequestContext, entity: StorefrontTheme | null): StorefrontThemeView {
        const resolved = resolveChannelTheme(entity);
        const base = resolved.presetKnown ? presetById(resolved.presetId)! : classicPreset();
        return {
            channelId: String(ctx.channelId),
            presetId: entity?.presetId || CLASSIC_PRESET_ID,
            presetKnown: resolved.presetKnown,
            customized: resolved.customized,
            version: entity?.configVersion ?? THEME_VERSION,
            revision: entity?.updatedAt ? new Date(entity.updatedAt).toISOString() : 'default',
            light: { ...resolved.light },
            dark: { ...resolved.dark },
            defaultsLight: { ...base.light },
            defaultsDark: { ...base.dark },
            presetLibrary: sanitizeLibrary(entity?.presetLibrary),
            previewUrl: previewUrl(),
        };
    }

    private presetId(value: unknown, fallback: string): string {
        if (value == null || value === '') {
            return presetById(fallback) ? fallback : CLASSIC_PRESET_ID;
        }
        if (typeof value !== 'string' || !presetById(value)) {
            throw new UserInputError('Unknown theme');
        }
        return value;
    }

    private parse(input: unknown, label: string) {
        try {
            return parseSchemeInput(input, label);
        } catch (error) {
            if (error instanceof ThemeColorError) {
                throw new UserInputError(error.message);
            }
            throw error;
        }
    }

    private async refreshStorefront(): Promise<void> {
        try {
            await postStorefrontRevalidation(['storefront-theme'], {
                url: process.env.STOREFRONT_REVALIDATE_URL,
                secret: process.env.STOREFRONT_REVALIDATION_SECRET,
            });
        } catch (error) {
            Logger.warn(
                `Storefront theme cache refresh failed: ${(error as Error).message}`,
                loggerCtx,
            );
        }
    }
}

function previewUrl(): string | null {
    const base = process.env.STOREFRONT_URL?.trim();
    if (!base) {
        return null;
    }
    return `${base.replace(/\/$/, '')}/en/theme-preview`;
}
