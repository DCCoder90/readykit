import { pointInspections } from '#lib/server/api-handlers.ts';

/** Collection-bound keys only; account-wide keys use /api/v1/collections/{cid}/… (D-107). */
export const POST = pointInspections.POST;
