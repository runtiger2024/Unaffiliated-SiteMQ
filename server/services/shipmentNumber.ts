export const SHIPMENT_NUMBER_PREFIX = "LH";
export const FIRST_DAILY_SEQUENCE = 11;
export const MAX_DAILY_SEQUENCE = 999;

export type ShipmentBoxSnapshotDraft = {
  packageId: number;
  sourceBoxNumber: number;
  displaySequence: number;
  shipmentBoxNo: string;
  length: number | null;
  width: number | null;
  height: number | null;
  weight: number | null;
  cbm: number | null;
  type: string | null;
  remark: string | null;
};

type SourcePackage = {
  id: number;
  arrivedBoxesJson?: unknown;
};

function numberOrNull(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseBoxes(value: unknown): Array<Record<string, unknown>> {
  if (typeof value === "string") {
    try {
      return parseBoxes(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value)
    ? value.filter((box): box is Record<string, unknown> => !!box && typeof box === "object")
    : [];
}

/** Uses Asia/Taipei rather than server or device locale for a business-day boundary. */
export function taipeiBusinessDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function formatShipmentNo(businessDate: string, sequence: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new Error("台北營業日格式無效");
  if (!Number.isInteger(sequence) || sequence < FIRST_DAILY_SEQUENCE || sequence > MAX_DAILY_SEQUENCE) {
    throw new Error("當日集運單流水號已達上限");
  }
  return `${SHIPMENT_NUMBER_PREFIX}${businessDate.replaceAll("-", "")}${String(sequence).padStart(3, "0")}`;
}

/**
 * Freezes the physical-box order for a newly created shipment. Package-local boxNumber
 * remains only its warehouse source number; shipmentBoxNo is the logistics number used
 * by customers, PDFs, and warehouse documentation.
 */
export function buildShipmentBoxManifest(shipmentNo: string, packages: SourcePackage[]): ShipmentBoxSnapshotDraft[] {
  const flattened = packages.flatMap((pkg) => {
    const boxes = parseBoxes(pkg.arrivedBoxesJson);
    const source = boxes.length > 0 ? boxes : [{}];
    return source.map((box, index) => {
      const length = numberOrNull(box.length);
      const width = numberOrNull(box.width);
      const height = numberOrNull(box.height);
      const calculatedCbm = length != null && width != null && height != null
        ? Number(((length * width * height) / 1_000_000).toFixed(6))
        : null;
      return {
        packageId: pkg.id,
        sourceBoxNumber: Math.max(1, Math.floor(numberOrNull(box.boxNumber ?? box.boxNo) ?? index + 1)),
        length,
        width,
        height,
        weight: numberOrNull(box.weight),
        cbm: numberOrNull(box.cbm) ?? calculatedCbm,
        type: typeof box.type === "string" && box.type.trim() ? box.type.trim().slice(0, 32) : null,
        remark: typeof box.remark === "string" && box.remark.trim() ? box.remark.trim().slice(0, 1000) : null,
      };
    });
  });
  const hasMultipleBoxes = flattened.length > 1;
  return flattened.map((box, index) => ({
    ...box,
    displaySequence: index + 1,
    shipmentBoxNo: hasMultipleBoxes ? `${shipmentNo}-${index + 1}` : shipmentNo,
  }));
}

export function shipmentBoxLabel(shipmentBoxNo: string | null | undefined, fallbackSequence: number) {
  return shipmentBoxNo?.trim() || `第 ${fallbackSequence} 箱`;
}
