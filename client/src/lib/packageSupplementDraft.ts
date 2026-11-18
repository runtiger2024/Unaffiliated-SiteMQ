import {
  getWebSession,
  isCurrentWebSession,
  registerWebSessionCleaner,
  type WebSession,
} from "@/lib/v402W0/session";
import type { SupplementForm } from "@/lib/v402WP/controller";
export const SUPPLEMENT_DRAFT_TTL = 24 * 60 * 60 * 1000;
export const SUPPLEMENT_DRAFT_DB = "runpiggy_v402_wp_drafts";
export type DraftMode = "claim" | "edit" | "evidence";
export interface DraftScope {
  memberId: number;
  packageId: number;
  mode: DraftMode;
  session: WebSession;
}
export interface SafeDraft {
  fields: Partial<
    Pick<
      SupplementForm,
      | "trackingNumber"
      | "productName"
      | "quantity"
      | "productUrl"
      | "modelNumber"
      | "spec"
      | "billingCategory"
    >
  >;
  base: string;
  savedAt: number;
}
export interface DraftStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  clearMember(memberId: number): Promise<void>;
}
const keyFor = (scope: DraftScope) =>
  `${scope.memberId}:draft:${scope.packageId}:${scope.mode}`;
const keyForMember = (id: number) => `${id}:crypto`;
const safeFields = (
  form: Partial<SupplementForm>,
  mode: DraftMode
): SafeDraft["fields"] => {
  const result: SafeDraft["fields"] = {};
  const fields =
    mode === "evidence"
      ? (["productUrl"] as const)
      : ([
          "trackingNumber",
          "productName",
          "quantity",
          "productUrl",
          "modelNumber",
          "spec",
          "billingCategory",
        ] as const);
  for (const field of fields)
    if (typeof form[field] === "string") {
      const value = form[field]!;
      if (value.length > 1024 || /[\u0000-\u001f]/.test(value))
        throw new Error("草稿內容無法安全保存。");
      if (field === "productUrl" && value) {
        const url = new URL(value);
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password ||
          /token|secret|credential|signature|authorization/i.test(url.search)
        )
          throw new Error("此商品連結不適合保存草稿。");
      }
      result[field] = value as never;
    }
  return result;
};
export function createSupplementDraftStore(
  storage: DraftStorage,
  cryptography: Crypto = globalThis.crypto
) {
  let generation = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const current = (scope: DraftScope, turn: number) =>
    turn === generation &&
    isCurrentWebSession(scope.session) &&
    scope.session.accountId === scope.memberId;
  function serial<T>(action: () => Promise<T>): Promise<T> {
    const next = queue.then(action, action);
    queue = next.catch(() => {});
    return next;
  }
  async function encryptionKey(scope: DraftScope): Promise<CryptoKey> {
    const stored = await storage.get(keyForMember(scope.memberId));
    if (stored) return stored as CryptoKey;
    const key = await cryptography.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    await storage.set(keyForMember(scope.memberId), key);
    return key;
  }
  return {
    invalidateSession() {
      ++generation;
    },
    async save(
      scope: DraftScope,
      form: Partial<SupplementForm>,
      base: string,
      now = Date.now()
    ): Promise<boolean> {
      const turn = generation;
      return serial(async () => {
        if (!current(scope, turn)) return false;
        try {
          const content = JSON.stringify({
            fields: safeFields(form, scope.mode),
            base,
            savedAt: now,
          });
          if (
            content.length > 8192 ||
            !Number.isFinite(now) ||
            base.length > 1024
          )
            return false;
          const key = await encryptionKey(scope),
            iv = cryptography.getRandomValues(new Uint8Array(12));
          const encrypted = await cryptography.subtle.encrypt(
            {
              name: "AES-GCM",
              iv,
              additionalData: new TextEncoder().encode(keyFor(scope)),
            },
            key,
            new TextEncoder().encode(content)
          );
          if (!current(scope, turn)) return false;
          await storage.set(keyFor(scope), { iv, encrypted });
          return current(scope, turn);
        } catch {
          return false;
        }
      });
    },
    async load(scope: DraftScope, now = Date.now()): Promise<SafeDraft | null> {
      const turn = generation;
      return serial(async () => {
        if (!current(scope, turn)) return null;
        try {
          const row = (await storage.get(keyFor(scope))) as
            | { iv: Uint8Array; encrypted: ArrayBuffer }
            | undefined;
          if (!row) return null;
          const key = (await storage.get(
            keyForMember(scope.memberId)
          )) as CryptoKey;
          const content = await cryptography.subtle.decrypt(
            {
              name: "AES-GCM",
              iv: row.iv as Uint8Array<ArrayBuffer>,
              additionalData: new TextEncoder().encode(keyFor(scope)),
            },
            key,
            row.encrypted
          );
          const decoded = JSON.parse(
            new TextDecoder().decode(content)
          ) as SafeDraft;
          if (!current(scope, turn)) return null;
          if (
            !Number.isFinite(decoded.savedAt) ||
            decoded.savedAt + SUPPLEMENT_DRAFT_TTL <= now ||
            decoded.savedAt > now ||
            typeof decoded.base !== "string"
          ) {
            await storage.delete(keyFor(scope));
            return null;
          }
          return { ...decoded, fields: safeFields(decoded.fields, scope.mode) };
        } catch {
          if (current(scope, turn))
            try {
              await storage.delete(keyFor(scope));
            } catch {}
          return null;
        }
      });
    },
    remove(scope: DraftScope) {
      const turn = generation;
      return serial(async () => {
        if (current(scope, turn)) await storage.delete(keyFor(scope));
      });
    },
    clearMember(memberId: number) {
      ++generation;
      return serial(() => storage.clearMember(memberId));
    },
  };
}
let dbPromise: Promise<IDBDatabase> | undefined;
function database() {
  if (!dbPromise)
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(SUPPLEMENT_DRAFT_DB, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = undefined;
        reject(request.error);
      };
      request.onblocked = () => {
        dbPromise = undefined;
        reject(new Error("草稿儲存不可用。"));
      };
    });
  return dbPromise;
}
async function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void) => void
): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    work(tx.objectStore("drafts"), next => {
      value = next;
    });
  });
}
const storage: DraftStorage = {
  get: key =>
    transaction("readonly", (store, done) => {
      const request = store.get(key);
      request.onsuccess = () => done(request.result);
    }),
  set: (key, value) =>
    transaction("readwrite", store => {
      store.put(value, key);
    }),
  delete: key =>
    transaction("readwrite", store => {
      store.delete(key);
    }),
  clearMember: id =>
    transaction("readwrite", store => {
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (String(row.key).startsWith(`${id}:`)) row.delete();
        row.continue();
      };
    }),
};
export const supplementDrafts = createSupplementDraftStore(storage);
registerWebSessionCleaner(previous => {
  supplementDrafts.invalidateSession();
  return previous.accountId === null
    ? undefined
    : supplementDrafts.clearMember(previous.accountId);
});
// W0 owns cross-tab session reset and logout dispatch; this owner only registers scoped cleanup.
export const draftSession = getWebSession;
