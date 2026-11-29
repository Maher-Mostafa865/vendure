export type CustomerShipmentStage =
    | 'placed'
    | 'created'
    | 'in_transit'
    | 'out_for_delivery'
    | 'delivered'
    | 'returned'
    | 'cancelled'
    | 'exception';

export interface BolesaCustomerTrackingEvent {
    statusCode: string | null;
    title: string;
    description: string | null;
    location: string | null;
    time: string | null;
    stage: CustomerShipmentStage;
}

export interface BolesaCustomerShipmentItem {
    orderLineId: string;
    name: string;
    quantity: number;
}

export interface BolesaCustomerShipment {
    id: string;
    fulfillmentId: string;
    trackingNumber: string | null;
    carrierName: string | null;
    statusCode: string | null;
    statusLabel: string;
    stage: CustomerShipmentStage;
    isDelivered: boolean;
    lastStatusAt: string | null;
    createdAt: string;
    trackingEvents: BolesaCustomerTrackingEvent[];
    items: BolesaCustomerShipmentItem[];
}

export const TIMELINE_STAGES: CustomerShipmentStage[] = [
    'placed',
    'created',
    'in_transit',
    'out_for_delivery',
    'delivered',
];

export const STAGE_RANK: Record<CustomerShipmentStage, number> = {
    placed: 0,
    created: 1,
    in_transit: 2,
    out_for_delivery: 3,
    delivered: 4,
    exception: 2,
    returned: 4,
    cancelled: 4,
};
