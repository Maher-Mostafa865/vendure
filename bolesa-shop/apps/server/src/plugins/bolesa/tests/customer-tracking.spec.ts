import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
    customerEventTitle,
    customerStatusLabel,
    mapEventToStage,
    mapStatusToCustomerStage,
    resolveEventLocation,
} from '../util/customer-tracking';

describe('customer-tracking', () => {
    it('maps Partner statuses to timeline stages', () => {
        assert.equal(
            mapStatusToCustomerStage({
                statusCode: 'OUT FOR DELIVERY',
                syncStatus: 'created',
                trackingNumber: 'TN1',
                isDelivered: false,
            }),
            'out_for_delivery',
        );
        assert.equal(
            mapStatusToCustomerStage({
                statusCode: 'DELIVERED',
                syncStatus: 'created',
                trackingNumber: 'TN1',
                isDelivered: true,
            }),
            'delivered',
        );
        assert.equal(
            mapStatusToCustomerStage({
                statusCode: null,
                syncStatus: 'requested',
                trackingNumber: null,
                isDelivered: false,
            }),
            'placed',
        );
    });

    it('uses friendly labels and prefers non-numeric titles', () => {
        assert.equal(customerStatusLabel('IN TRANSIT'), 'In transit');
        assert.equal(
            customerEventTitle({statusCode: '123', carrierStatus: 'Arrived at hub', description: null}),
            'Arrived at hub',
        );
        assert.equal(
            customerEventTitle({
                statusCode: null,
                carrierStatus: '5',
                description: 'Collected: Shipment has been successfully delivered',
            }),
            'Delivered',
        );
        assert.equal(
            customerEventTitle({
                statusCode: null,
                carrierStatus: '4',
                description: 'Delivering: scanned for delivery',
            }),
            'Out for delivery',
        );
        assert.equal(mapEventToStage({statusCode: 'PICKED UP'}), 'in_transit');
        assert.equal(
            mapEventToStage({
                statusCode: null,
                carrierStatus: '4',
                description: 'Delivering: scanned for delivery',
            }),
            'out_for_delivery',
        );
        assert.equal(
            resolveEventLocation(
                null,
                'Delivering: 【OS******】in 【Kafr El-Sheikh-F】scanned for delivery',
            ),
            'Kafr El-Sheikh-F',
        );
    });
});
