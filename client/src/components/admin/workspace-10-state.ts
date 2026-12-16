import type { InspectionTask } from "@shared/warehouseOperations";

export type WarehouseWorkState = {
  dirty: boolean;
  blocked: boolean;
  message?: string;
};
export const clearWarehouseWorkState: WarehouseWorkState = {
  dirty: false,
  blocked: false,
};

export function summarizeWarehouseWork(
  states: readonly WarehouseWorkState[],
): WarehouseWorkState {
  return {
    dirty: states.some((state) => state.dirty),
    blocked: states.some((state) => state.blocked),
    message: states
      .map((state) => state.message)
      .filter(Boolean)
      .join("；"),
  };
}

export function inspectionDraft(task: InspectionTask) {
  return {
    photos: {
      before: task.beforePhotoRefs,
      items: task.itemPhotoRefs,
      after: task.afterPhotoRefs,
    },
    findings: task.findings,
    resealed: !!task.resealedAt,
  };
}

export function isWarehouseDraftDirty(saved: unknown, draft: unknown): boolean {
  return JSON.stringify(saved) !== JSON.stringify(draft);
}

export function canSelectWarehouseCase(
  currentId: number,
  nextId: number,
  state: WarehouseWorkState,
  confirmLeave: () => boolean,
): boolean {
  if (state.blocked) return false;
  return currentId === nextId || !state.dirty || confirmLeave();
}
