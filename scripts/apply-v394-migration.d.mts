export interface V394MigrationAuthorization { target: "isolated" | "production"; database: string; importWarehouse: boolean; code?: string; name?: string; makeDefault: boolean; effectiveFallback: boolean }
export interface LegacyWarehouseInfo { recipient: string; phone: string; postalCode: string; address: string }
export interface V394MigrationClient {
  connect(): Promise<unknown> | unknown;
  query(sql: string, params?: readonly unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<unknown> | unknown;
}
export function validateV394MigrationAuthorization(args: readonly string[], env: Record<string, string | undefined>): V394MigrationAuthorization;
export function parseLegacyWarehouseInfo(value: unknown): LegacyWarehouseInfo;
export function applyV394Migration(args: readonly string[], env: Record<string, string | undefined>, clientFactory?: () => Promise<V394MigrationClient>): Promise<{ applied: true; target: "isolated" | "production"; importedWarehouse: boolean }>;
