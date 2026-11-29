import { Channel, ChannelAware, DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, JoinTable, ManyToMany } from 'typeorm';

import type { PresetLibrary } from '../color/presets';
import type { ColorOverrides } from '../color/tokens';

@Entity('storefront_theme')
export class StorefrontTheme extends VendureEntity implements ChannelAware {
    constructor(input?: DeepPartial<StorefrontTheme>) {
        super(input);
    }

    @ManyToMany(() => Channel)
    @JoinTable({
        name: 'storefront_theme_channels_channel',
        joinColumn: { name: 'storefrontThemeId', referencedColumnName: 'id' },
        inverseJoinColumn: { name: 'channelId', referencedColumnName: 'id' },
    })
    channels: Channel[];

    /** Schema version for the stored color document. */
    @Column({ type: 'int', default: 1 })
    configVersion: number;

    /**
     * Code-defined preset id. Existing rows are Classic, whose colors are the
     * stylesheet defaults, so Phase 1 overrides stay valid.
     */
    @Column({ type: 'varchar', default: 'classic' })
    presetId: string;

    /** Hex overrides relative to the selected preset. Missing keys keep the preset. */
    @Column({ type: 'simple-json', nullable: true })
    light: ColorOverrides | null;

    /** Hex overrides relative to the selected preset. Missing keys keep the preset. */
    @Column({ type: 'simple-json', nullable: true })
    dark: ColorOverrides | null;

    /**
     * Overrides saved for presets this channel used before. The active preset's
     * overrides live in light and dark, not in this map.
     */
    @Column({ type: 'simple-json', nullable: true })
    presetLibrary: PresetLibrary | null;
}
