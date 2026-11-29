import {getAuthToken} from '@/platform/vendure/auth-token';
import type {BolesaCustomerShipment} from './bolesa-shipments-types';

export type {
    BolesaCustomerShipment,
    BolesaCustomerShipmentItem,
    BolesaCustomerTrackingEvent,
    CustomerShipmentStage,
} from './bolesa-shipments-types';
export {STAGE_RANK, TIMELINE_STAGES} from './bolesa-shipments-types';

/**
 * Fetch customer-safe Bolesa shipments for an order.
 * Server-only (uses next/headers via getAuthToken).
 */
export async function fetchBolesaOrderShipments(orderCode: string): Promise<BolesaCustomerShipment[]> {
    const apiUrl =
        process.env.VENDURE_SHOP_API_URL || process.env.NEXT_PUBLIC_VENDURE_SHOP_API_URL;
    if (!apiUrl) {
        throw new Error('VENDURE_SHOP_API_URL is not set');
    }
    const channelToken =
        process.env.VENDURE_CHANNEL_TOKEN ||
        process.env.NEXT_PUBLIC_VENDURE_CHANNEL_TOKEN ||
        '__default_channel__';
    const channelHeader =
        process.env.VENDURE_CHANNEL_TOKEN_HEADER || 'vendure-token';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        [channelHeader]: channelToken,
    };
    const auth = await getAuthToken();
    if (auth) {
        headers.Authorization = `Bearer ${auth}`;
    }

    const res = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            query: `query BolesaOrderShipments($orderCode: String!) {
                bolesaOrderShipments(orderCode: $orderCode) {
                    id
                    fulfillmentId
                    trackingNumber
                    carrierName
                    statusCode
                    statusLabel
                    stage
                    isDelivered
                    lastStatusAt
                    createdAt
                    trackingEvents {
                        statusCode
                        title
                        description
                        location
                        time
                        stage
                    }
                    items {
                        orderLineId
                        name
                        quantity
                    }
                }
            }`,
            variables: {orderCode},
        }),
        cache: 'no-store',
    });

    if (!res.ok) {
        throw new Error(`Shop API HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json.errors?.length) {
        throw new Error(json.errors.map((e: {message: string}) => e.message).join('; '));
    }
    return (json.data?.bolesaOrderShipments ?? []) as BolesaCustomerShipment[];
}
