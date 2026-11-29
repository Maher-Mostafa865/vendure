import { Channel, ChannelAware, DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, JoinTable, ManyToMany } from 'typeorm';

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

    /** Schema version for the stored color document. Phase 2 themes can migrate from this. */
    @Column({ type: 'int', default: 1 })
    configVersion: number;

    /** Hex overrides for the light scheme. Missing keys keep the stylesheet default. */
    @Column({ type: 'simple-json', nullable: true })
    light: ColorOverrides | null;

    /** Hex overrides for the dark scheme. Missing keys keep the stylesheet default. */
    @Column({ type: 'simple-json', nullable: true })
    dark: ColorOverrides | null;
}
