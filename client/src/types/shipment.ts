/**
 * Frontend-side type extensions for tRPC responses.
 * These extend the base Drizzle schema types with joined/computed fields.
 */
import type { Shipment, Package } from "@shared/types";

/** EcPay payment info returned by shipments.getById */
export interface EcpayInfo {
  bankCode?: string | null;
  vAccount?: string | null;
  paymentNo?: string | null;
  expireDate?: Date | null;
  barcode1?: string | null;
  barcode2?: string | null;
  barcode3?: string | null;
  merchantTradeNo?: string | null;
  paymentMethod?: string | null;
  status?: string | null;
}

/** Full shipment detail returned by shipments.getById (includes joined packages and ecpayInfo) */
export interface ShipmentDetail extends Shipment {
  packages?: Package[];
  shipmentBoxes?: Array<{
    packageId: number;
    sourceBoxNumber: number;
    displaySequence: number;
    shipmentBoxNo: string;
    length?: number | null;
    width?: number | null;
    height?: number | null;
    weight?: number | null;
    cbm?: number | null;
    type?: string | null;
  }>;
  ecpayInfo?: EcpayInfo | null;
}

/** Paginated list item (from shipments.list) */
export type ShipmentListItem = Shipment;

/** Paginated response wrapper */
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

/** Recipient type */
export interface Recipient {
  id: number;
  name: string;
  phone: string;
  address: string;
  idNumber?: string | null;
  taxId?: string | null;
  invoiceTitle?: string | null;
}
