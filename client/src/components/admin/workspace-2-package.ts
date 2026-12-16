export type PackageWorkspaceSafety = { dirty: boolean; blocked: boolean };

export function packageDraftChanged(
  row: Record<string, unknown> | null,
  draft: Record<string, unknown>,
  images: readonly string[]
) {
  if (!row) return false;
  return (
    Object.entries(draft).some(
      ([key, value]) =>
        String(value) !== String(row[key] ?? (key === "quantity" ? 1 : ""))
    ) || JSON.stringify(images) !== JSON.stringify(row.warehouseImages ?? [])
  );
}

export function packageIntakeDirty(
  form: Record<string, string>,
  boxes: readonly Record<string, string>[],
  images: readonly string[],
  memberSearch: string
) {
  const defaults: Record<string, string> = {
    quantity: "1",
    status: "RECEIVED",
    billingCategory: "general",
  };
  return (
    !!memberSearch ||
    images.length > 0 ||
    Object.entries(form).some(
      ([key, value]) => value !== (defaults[key] ?? "")
    ) ||
    boxes.length !== 1 ||
    boxes.some(box =>
      Object.entries(box).some(
        ([key, value]) =>
          value !== (key === "qty" ? "1" : key === "type" ? "general" : "")
      )
    )
  );
}

export function packageWorkspaceSafety(
  states: readonly PackageWorkspaceSafety[]
): PackageWorkspaceSafety {
  return {
    dirty: states.some(state => state.dirty),
    blocked: states.some(state => state.blocked),
  };
}

export function packageAttemptBlocksLeave(state: string | undefined) {
  return state === "submitting" || state === "checking" || state === "unknown";
}
