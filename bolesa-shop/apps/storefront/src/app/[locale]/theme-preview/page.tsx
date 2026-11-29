import type {Metadata} from 'next';

import {ThemePreview} from '@/site/theme/theme-preview';

export const metadata: Metadata = {
    title: 'Theme preview',
    robots: {index: false, follow: false},
};

export default function ThemePreviewPage() {
    return <ThemePreview />;
}
