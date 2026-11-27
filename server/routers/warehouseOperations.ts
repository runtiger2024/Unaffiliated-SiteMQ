import { getClientFeatureFlags } from "../services/clientFeatureFlags";
import { TRPCError } from "@trpc/server";
const requireSeaQuote = async ({next}: {next: () => Promise<any>}) => { if (!(await getClientFeatureFlags()).seaExpressQuoteEnabled) throw new TRPCError({code:"FORBIDDEN",message:"此服務目前未開放"}); return next(); };
import { router, protectedProcedure } from "../_core/trpc";
import * as D from "../../shared/warehouseOperations";
import { createWarehouseOperationsService, type WarehouseOperationsService, type WarehouseActor } from "../services/warehouseOperations";
import { createPostgresWarehouseOperationsStore } from "../services/warehouseOperationsStore";
import {createWarehousePhotoService,warehousePhotoUploadSchema,warehousePhotoReadSchema} from "../services/warehouseOperationsPhotos";
import {createWarehouseCloudinaryObjects} from "../services/warehouseOperationsObjects";
import {createWarehousePhotoIntent} from "../services/warehouseOperationsPhotoIntent";
import {z} from 'zod';
function actor(user: { id: number; role: string }, staff = false): WarehouseActor { return { id: user.id, role: user.role === "admin" ? "ADMIN" : staff ? "STAFF" : "MEMBER" }; }
/** Role/active/module/warehouse scope re-read inside the transaction; body cannot name an actor. */
export function createWarehouseOperationsRouter(service: WarehouseOperationsService, photos?: ReturnType<typeof createWarehousePhotoService>) {
 return router({
  adminUploadPhoto: protectedProcedure.input(warehousePhotoUploadSchema).mutation(({ctx,input}) => { if(!photos) throw new Error("倉庫照片store/provider未接線"); return photos.upload(actor(ctx.user,true),input); }),
  adminGetPhoto: protectedProcedure.input(warehousePhotoReadSchema).query(({ctx,input}) => { if(!photos) throw new Error("倉庫照片store/provider未接線");return photos.read(actor(ctx.user,true),input); }),
  getMyPhoto: protectedProcedure.input(warehousePhotoReadSchema).query(({ctx,input}) => { if(!photos) throw new Error("倉庫照片store/provider未接線");return photos.read({id:ctx.user.id,role:"MEMBER"},input); }),
  adminGetPhotoUploadReceipt:protectedProcedure.input(z.object({shipmentId:z.number().int().positive(),operationKey:z.string().regex(/^[A-Za-z0-9_-]{16,120}$/)}).strict()).query(({ctx,input})=>{if(!photos)throw new Error('照片收據未接線');return photos.receipt(actor(ctx.user,true),input);}),
  getConfig: protectedProcedure.query(({ctx}) => service.getConfig(actor(ctx.user))),
  getMyDetail: protectedProcedure.input(D.warehouseSubjectSchema).query(({ctx,input}) => service.getDetail({id:ctx.user.id,role:"MEMBER"}, input)),
  adminSearch: protectedProcedure.input(D.warehouseSearchSchema).query(({ctx,input}) => service.adminSearch(actor(ctx.user,true), input)),
  adminGetDetail: protectedProcedure.input(D.warehouseSubjectSchema).query(({ctx,input}) => service.getDetail(actor(ctx.user,true), input)),
  previewInspection: protectedProcedure.input(D.inspectionAttachSchema).query(({ctx,input}) => service.previewInspection({id:ctx.user.id,role:"MEMBER"}, input)),
  authorizeInspection: protectedProcedure.input(D.inspectionAttachSchema).mutation(({ctx,input}) => service.authorizeInspection({id:ctx.user.id,role:"MEMBER"}, input)),
  adminUpdateTask: protectedProcedure.input(D.inspectionTaskUpdateSchema).mutation(({ctx,input}) => service.updateTask(actor(ctx.user,true), input)),
  adminPublishQuote: protectedProcedure.input(D.publishSeaQuoteSchema).use(requireSeaQuote).mutation(({ctx,input}) => service.publishQuote(actor(ctx.user,true), input)),
  acceptQuote: protectedProcedure.input(D.acceptSeaQuoteSchema).use(requireSeaQuote).mutation(({ctx,input}) => service.acceptQuote({id:ctx.user.id,role:"MEMBER"}, input)),
  adminSaveConfig: protectedProcedure.input(D.warehouseSaveConfigSchema).mutation(({ctx,input}) => service.adminSaveConfig(actor(ctx.user,true), input)),
  getOperationReceipt: protectedProcedure.input(D.warehouseReceiptSchema).query(({ctx,input}) => service.getOperationReceipt({id:ctx.user.id,role:"MEMBER"}, input)),
  adminGetOperationReceipt: protectedProcedure.input(D.warehouseReceiptSchema).query(({ctx,input}) => service.getOperationReceipt(actor(ctx.user,true), input)),
 });
}
export function createDefaultWarehouseOperationsRouter(objects?: Parameters<typeof createWarehousePhotoService>[1],cleanup?:Parameters<typeof createWarehousePhotoService>[2]) { const database=async()=>{const {getDb}=await import("../db");return getDb();};const store=createPostgresWarehouseOperationsStore(database);return createWarehouseOperationsRouter(createWarehouseOperationsService(store),createWarehousePhotoService(store,objects??createWarehouseCloudinaryObjects(),cleanup??createWarehousePhotoIntent(database))); }
export const warehouseOperationsRouter = createDefaultWarehouseOperationsRouter();

const warehouseOperationsContractRouter = router({warehouseOperations: warehouseOperationsRouter});
export type WarehouseOperationsContractRouter = typeof warehouseOperationsContractRouter;
