/**
 * server/db/index.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Barrel file: re-exports everything from the domain sub-modules so that
 * existing import paths (import { ... } from "../db") continue to work
 * without modification.
 *
 * Sub-module layout:
 *   core.ts      – DB connection / getDb / withTransaction
 *   users.ts     – User CRUD, LINE linking, referral network, export/delete
 *   packages.ts  – Package CRUD, package boxes, unclaimed packages
 *   shipments.ts – Shipment CRUD, service items, calculation quotes
 *   finance.ts   – Wallet, transactions, payments, bank transfers, invoices, referral rewards
 *   content.ts   – News, FAQs, static content, notes, comments, furniture orders, recipients, notifications
 *   system.ts    – Settings, member levels, admin roles, LINE push logs/templates, dashboard stats
 */

export * from "./core";
export * from "./users";
export * from "./packages";
export * from "./shipments";
export * from "./finance";
export * from "./content";
export * from "./system";
