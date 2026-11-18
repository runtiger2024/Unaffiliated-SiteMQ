import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSupplementDraftStore,
  SUPPLEMENT_DRAFT_TTL,
  type DraftStorage,
} from "../client/src/lib/packageSupplementDraft";
import {
  packageAttempt,
  packageForm,
  packageSearchError,
  supplementMissing,
  supplementMode,
  samePackageBase,
} from "../client/src/lib/v402WP/controller";
import {
  getWebSession,
  resetWebSession,
} from "../client/src/lib/v402W0/session";
const crypto = webcrypto as unknown as Crypto;
const deferred = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { resolve, promise };
};
const pkg = (patch: any = {}) => ({
  id: 71,
  userId: 11,
  status: "PENDING_INFO",
  shipmentId: null,
  claimInfoRevision: 3,
  updatedAt: "2026-11-17T12:00:00Z",
  productName: "桌",
  quantity: 1,
  productUrl: "https://example.invalid/product",
  productImages: [],
  ...patch,
});
function fixture() {
  const values = new Map<string, unknown>();
  const storage: DraftStorage = {
    get: async k => values.get(k),
    set: async (k, v) => {
      values.set(k, v);
    },
    delete: async k => {
      values.delete(k);
    },
    clearMember: async id => {
      for (const k of Array.from(values.keys()))
        if (k.startsWith(`${id}:`)) values.delete(k);
    },
  };
  const store = createSupplementDraftStore(storage, crypto);
  const scope = {
    memberId: 11,
    packageId: 71,
    mode: "claim" as const,
    session: getWebSession(),
  };
  return { values, storage, store, scope };
}
beforeEach(async () => {
  vi.stubGlobal("crypto", crypto);
  await resetWebSession(11);
});
describe("WP real encrypted drafts", () => {
  it("non-exportable AES-GCM persisted ciphertext excludes photo, note, token and restores safe fields", async () => {
    const f = fixture();
    const form = {
      ...packageForm(pkg()),
      productImages: ["https://example.invalid/private.jpg"],
      note: "not saved",
      token: "SECRET",
    };
    expect(await f.store.save(f.scope, form, "base", 1000)).toBe(true);
    const key = f.values.get("11:crypto") as CryptoKey;
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
    const stored = f.values.get("11:draft:71:claim") as any;
    expect(stored.encrypted).toBeInstanceOf(ArrayBuffer);
    expect(JSON.stringify(stored)).not.toContain("SECRET");
    const loaded = await f.store.load(f.scope, 1001);
    expect(loaded?.fields.productName).toBe("桌");
    expect(Object.keys(loaded!.fields)).not.toContain("productImages");
    expect(Object.keys(loaded!.fields)).not.toContain("note");
    expect(Object.keys(loaded!.fields)).not.toContain("token");
  });
  it("24h boundary expires and deletes; load does not renew timestamp", async () => {
    const f = fixture();
    await f.store.save(f.scope, packageForm(pkg()), "base", 1000);
    expect(
      (await f.store.load(f.scope, 1000 + SUPPLEMENT_DRAFT_TTL - 1))?.savedAt
    ).toBe(1000);
    expect(await f.store.load(f.scope, 1000 + SUPPLEMENT_DRAFT_TTL)).toBeNull();
    expect(f.values.has("11:draft:71:claim")).toBe(false);
  });
  it("per member, package and mode isolation; evidence drafts keep URL only", async () => {
    const f = fixture();
    await f.store.save(f.scope, packageForm(pkg()), "base");
    expect(await f.store.load({ ...f.scope, packageId: 72 })).toBeNull();
    expect(await f.store.load({ ...f.scope, mode: "edit" })).toBeNull();
    expect(await f.store.load({ ...f.scope, memberId: 22 })).toBeNull();
    const evidence = { ...f.scope, mode: "evidence" as const };
    await f.store.save(evidence, packageForm(pkg()), "base");
    expect(Object.keys((await f.store.load(evidence))!.fields)).toEqual([
      "productUrl",
    ]);
  });
  it("storage/encryption denial, oversized or credential URL never claims saved", async () => {
    const f = fixture();
    f.storage.set = async () => {
      throw new Error("denied");
    };
    expect(await f.store.save(f.scope, packageForm(pkg()), "base")).toBe(false);
    const g = fixture();
    expect(
      await g.store.save(g.scope, { productName: "x".repeat(1025) }, "base")
    ).toBe(false);
    expect(
      await g.store.save(
        g.scope,
        { productUrl: "https://example.invalid/product?token=secret" },
        "base"
      )
    ).toBe(false);
    expect(
      await g.store.save(
        g.scope,
        { productUrl: "https://user:password@example.invalid/product" },
        "base"
      )
    ).toBe(false);
  });
  it("corrupt ciphertext purged, no fake recovered draft", async () => {
    const f = fixture();
    await f.store.save(f.scope, packageForm(pkg()), "base");
    f.values.set("11:draft:71:claim", {
      iv: new Uint8Array(12),
      encrypted: new ArrayBuffer(3),
    });
    expect(await f.store.load(f.scope)).toBeNull();
    expect(f.values.has("11:draft:71:claim")).toBe(false);
  });
  it("in-flight save serialized before logout clear; late save cannot resurrect or affect another member", async () => {
    const f = fixture();
    const d = deferred<void>();
    const original = f.storage.set;
    f.storage.set = async (k, v) => {
      if (k.includes(":draft:")) await d.promise;
      await original(k, v);
    };
    const saving = f.store.save(f.scope, packageForm(pkg()), "base");
    for (let i = 0; i < 30; i++) await Promise.resolve();
    const clearing = f.store.clearMember(11);
    await resetWebSession(22);
    d.resolve();
    await saving;
    await clearing;
    expect(
      Array.from(f.values.keys()).filter(k => k.startsWith("11:"))
    ).toEqual([]);
    expect(await f.store.save(f.scope, packageForm(pkg()), "base")).toBe(false);
  });
});
describe("WP actual payload rules", () => {
  it("quantity fails rather than defaulting; claim photo OR link, received photo required", () => {
    expect(
      supplementMissing(pkg(), { ...packageForm(pkg()), quantity: "0" })
    ).toContain("數量（正整數）");
    expect(
      supplementMissing(pkg(), { ...packageForm(pkg()), quantity: "1.5" })
    ).toContain("數量（正整數）");
    expect(
      supplementMissing(
        pkg({ productUrl: "" }),
        packageForm(pkg({ productUrl: "" }))
      )
    ).toContain("商品照片或商品連結（擇一）");
    expect(
      supplementMissing(
        pkg({ status: "RECEIVED" }),
        packageForm(pkg({ status: "RECEIVED" }))
      )
    ).toContain("至少 1 張商品照片");
  });
  it("source/received evidence patch exact allowlist; shipment and absent CAS fail closed", () => {
    const p = pkg({
      status: "RECEIVED",
      sourceOrderId: 9,
      productImages: ["https://example.invalid/photo.jpg"],
    });
    const a = packageAttempt(p, packageForm(p), getWebSession(), "wp_12345678");
    expect(Object.keys(a.update).sort()).toEqual([
      "expectedUpdatedAt",
      "id",
      "operationKey",
      "productImages",
      "productUrl",
    ]);
    expect(supplementMode(pkg({ shipmentId: 0 }))).toBeNull();
    expect(() =>
      packageAttempt(
        pkg({ claimInfoRevision: undefined }),
        packageForm(pkg()),
        getWebSession(),
        "wp_12345678"
      )
    ).toThrow();
    expect(() =>
      packageAttempt(
        { ...p, updatedAt: null },
        packageForm(p),
        getWebSession(),
        "wp_12345678"
      )
    ).toThrow();
  });
  it("same base includes true owner/revision/mode; no source IDs exposed in payload", () => {
    expect(samePackageBase(pkg(), pkg({ claimInfoRevision: 4 }))).toBe(false);
    expect(samePackageBase(pkg(), pkg({ userId: 22 }))).toBe(false);
    const a = packageAttempt(
      pkg(),
      packageForm(pkg()),
      getWebSession(),
      "wp_12345678"
    );
    expect(a.claim.expectedRevision).toBe(3);
    expect(a.lookup).toEqual({
      kind: "package_claim_info",
      key: "wp_12345678",
      packageId: 71,
    });
    expect(Object.keys(a.claim)).not.toContain("sourceOrderId");
  });
  it("calendar/ordered date range max search strict", () => {
    expect(
      packageSearchError({ search: "", dateFrom: "2024-02-29", dateTo: "" })
    ).toBeNull();
    expect(
      packageSearchError({ search: "", dateFrom: "2026-02-29", dateTo: "" })
    ).toBeTruthy();
    expect(
      packageSearchError({
        search: "",
        dateFrom: "2026-03-01",
        dateTo: "2026-02-28",
      })
    ).toBeTruthy();
    expect(
      packageSearchError({ search: "x".repeat(257), dateFrom: "", dateTo: "" })
    ).toBeTruthy();
  });
});

import {
  loadWPQueue,
  saveWPQueueEntry,
  removeWPQueueEntry,
  WP_QUEUE_KEY,
} from "../client/src/lib/v402WP/queue";
describe("WP safe queue indexes", () => {
  function storage() {
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    return values;
  }
  it("multiple original keys retained, safe metadata only and confirmed removal targets one key", () => {
    const values = storage();
    const a = { kind: "package_create" as const, key: "wp_12345678" },
      b = { kind: "package_create" as const, key: "wp_87654321" };
    expect(saveWPQueueEntry(11, "row_1", a, 1000)).toBe(true);
    expect(saveWPQueueEntry(11, "row_2", b, 1000)).toBe(true);
    expect(loadWPQueue(11, 1001).map(row => row.lookup.key)).toEqual([
      a.key,
      b.key,
    ]);
    const raw = JSON.parse(values.get(WP_QUEUE_KEY)!);
    expect(Object.keys(raw.items[0]).sort()).toEqual([
      "expiresAt",
      "lookup",
      "rowKey",
    ]);
    expect(Object.keys(raw.items[0].lookup).sort()).toEqual(["key", "kind"]);
  });
  it("expired or wrong account index cannot imply not-sent or be replayed", async () => {
    storage();
    saveWPQueueEntry(
      11,
      "row_1",
      { kind: "package_create", key: "wp_12345678" },
      1000
    );
    expect(loadWPQueue(11, 1000 + SUPPLEMENT_DRAFT_TTL)).toEqual([]);
    expect(loadWPQueue(22, 1001)).toEqual([]);
    await resetWebSession(22);
    expect(loadWPQueue(11, 1001)).toEqual([]);
  });
  it("invalid keys never persisted and logout clears this owner namespace only", async () => {
    const values = storage();
    values.set("announcement", "keep");
    expect(
      saveWPQueueEntry(
        11,
        "row_1",
        { kind: "package_claim_info", key: "wp_12345678" },
        1000
      )
    ).toBe(false);
    saveWPQueueEntry(11, "row_1", {
      kind: "package_create",
      key: "wp_12345678",
    });
    removeWPQueueEntry(11, "wp_12345678");
    expect(loadWPQueue(11)).toEqual([]);
    saveWPQueueEntry(11, "row_2", {
      kind: "package_create",
      key: "wp_87654321",
    });
    await resetWebSession(null);
    expect(values.has(WP_QUEUE_KEY)).toBe(false);
    expect(values.get("announcement")).toBe("keep");
  });
});
