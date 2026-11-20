import { beforeEach, describe, expect, it, vi } from "vitest";
const io = vi.hoisted(() => ({ shipment: vi.fn(), history: vi.fn(), gate: vi.fn(), upload: vi.fn(), attempt: vi.fn(), submit: vi.fn() }));
vi.mock("./db", () => ({ getShipmentById: io.shipment }));
vi.mock("./storage", () => ({ storagePut: io.upload, toCloudinaryPublicId: (v: string) => v.replace(/\.[^.]+$/, "") }));
vi.mock("./services/mallCore", () => ({ database: async () => ({ synthetic: true }) }));
vi.mock("./services/paymentProofHistory", async importOriginal => ({ ...await importOriginal<any>(), readProofHistory: io.history, checkProofAttempt: io.attempt }));
vi.mock("./services/shipmentPaymentProof", () => ({ shipmentProofReview: io.gate }));
import { submitV402CentralProof, type CentralProofBody } from "./services/v402CentralProof";
import { V414OperationRejectedBeforeWrite } from "./services/v414OperationRejection";
let sequence = 0;
const body = (): CentralProofBody => ({ mimeType: "image/png", base64: Buffer.from("synthetic-image-bytes").toString("base64"), submissionKey: `central_synthetic_${++sequence}`, expectedRevision: 1, expectedProofEventId: null });
beforeEach(() => {
  vi.clearAllMocks();
  io.shipment.mockResolvedValue({ id: 5001, userId: 5002, status: "PENDING_PAYMENT", paymentMethod: "TRANSFER", revision: 1, totalCost: 400, breakdownJson: null });
  io.history.mockResolvedValue([]); io.gate.mockResolvedValue({ canSubmitProof: true, proofEventId: null }); io.attempt.mockReturnValue({ prior: null }); io.upload.mockResolvedValue({ url: "https://synthetic.invalid/proof.png" }); io.submit.mockResolvedValue({ success: true });
});
describe("V414 actual central upload preflight memory", () => {
  it("fresh denied financial eligibility stops before upload without pretending unlocked reads exclude concurrent prior commit", async () => { const input = body(); io.gate.mockResolvedValue({ canSubmitProof: false, proofEventId: null }); try { await submitV402CentralProof(5001, 5002, input, io.submit); throw new Error("EXPECTED_REJECTION"); } catch (e) { expect(e).not.toBeInstanceOf(V414OperationRejectedBeforeWrite); expect(e).toMatchObject({ code: "CONFLICT" }); } expect(io.upload).not.toHaveBeenCalled(); expect(io.submit).not.toHaveBeenCalled(); });
  it("fresh allowed upload then canonical writer once, never approval", async () => { const input = body(); await submitV402CentralProof(5001, 5002, input, io.submit); expect(io.upload).toHaveBeenCalledTimes(1); expect(io.submit).toHaveBeenCalledWith({ id: 5001, proofUrl: "https://synthetic.invalid/proof.png", submissionKey: input.submissionKey, expectedRevision: 1, expectedProofEventId: null }); });
  it("gate DB read failure remains opaque and produces no upload", async () => { io.gate.mockRejectedValue(new Error("SYNTHETIC_READ_FAILURE")); await expect(submitV402CentralProof(5001, 5002, body(), io.submit)).rejects.toThrow("SYNTHETIC_READ_FAILURE"); expect(io.upload).not.toHaveBeenCalled(); });
  it("after opaque upload, changed gate cannot produce zero sideEffects certificate or reupload", async () => { const input = body(); io.upload.mockRejectedValue(new Error("SYNTHETIC_UPLOAD_TIMEOUT")); await expect(submitV402CentralProof(5001, 5002, input, io.submit)).rejects.toThrow(); io.gate.mockResolvedValue({ canSubmitProof: false, proofEventId: null }); try { await submitV402CentralProof(5001, 5002, input, io.submit); throw new Error("EXPECTED_CONFLICT"); } catch (e) { expect(e).not.toBeInstanceOf(V414OperationRejectedBeforeWrite); expect(e).toMatchObject({ code: "CONFLICT" }); } expect(io.upload).toHaveBeenCalledTimes(1); expect(io.submit).not.toHaveBeenCalled(); });
  it("prior key mismatch is never certified rejected-before-write", async () => { const input = body(); io.history.mockResolvedValue([{ id: 5010, eventType: "APPROVED", operationKey: input.submissionKey, actorUserId: 5002, proofUrl: null }]); try { await submitV402CentralProof(5001, 5002, input, io.submit); throw new Error("EXPECTED_CONFLICT"); } catch (e) { expect(e).not.toBeInstanceOf(V414OperationRejectedBeforeWrite); expect(e).toMatchObject({ code: "CONFLICT" }); } expect(io.upload).not.toHaveBeenCalled(); expect(io.submit).not.toHaveBeenCalled(); });
  it("missing/oversize screenshot invalid before upload", async () => { await expect(submitV402CentralProof(5001, 5002, { ...body(), base64: "" }, io.submit)).rejects.toThrow("付款憑證檔案格式或大小無效"); expect(io.upload).not.toHaveBeenCalled(); expect(io.submit).not.toHaveBeenCalled(); });
});
