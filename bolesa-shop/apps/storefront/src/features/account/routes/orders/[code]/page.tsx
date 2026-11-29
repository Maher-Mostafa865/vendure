import type {Metadata} from 'next';
import {Suspense} from 'react';
import {query} from '@/platform/vendure/api';
import {GetOrderDetailQuery} from '@/features/account/graphql';
import {fetchBolesaOrderShipments} from '@/features/account/bolesa-shipments';
import {getTranslations} from 'next-intl/server';
import {getRouteLocale} from '@/platform/i18n/server';
import {OrderDetail} from './order-detail';

type OrderDetailPageProps = PageProps<'/[locale]/account/orders/[code]'>;

export async function generateMetadata({params}: OrderDetailPageProps): Promise<Metadata> {
    const {code} = await params;
    const locale = await getRouteLocale();
    const t = await getTranslations({locale, namespace: 'Account'});
    return {
        title: t('order', {code}),
    };
}

export default async function OrderDetailPage(props: OrderDetailPageProps) {
    const locale = await getRouteLocale();
    const t = await getTranslations({locale, namespace: 'Common'});

    // Start the fetch in the page (dynamic parent) and pass promise into Suspense.
    const orderPromise = props.params.then(async ({code}) => {
        try {
            return await query(GetOrderDetailQuery, {code}, {useAuthToken: true, fetch: {}});
        } catch {
            // Unauthorized / missing order — render the empty state instead of crashing.
            return {data: {orderByCode: null}};
        }
    });
    const shipmentsPromise = props.params.then(({code}) =>
        fetchBolesaOrderShipments(code).catch(() => [] as Awaited<ReturnType<typeof fetchBolesaOrderShipments>>)
    );

    return (
        <Suspense fallback={<div className="p-8 text-center">{t('loading')}</div>}>
            <OrderDetail orderPromise={orderPromise} shipmentsPromise={shipmentsPromise} />
        </Suspense>
    );
}
