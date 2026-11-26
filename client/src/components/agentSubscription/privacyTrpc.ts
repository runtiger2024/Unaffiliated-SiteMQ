import type { createTRPCReact } from "@trpc/react-query";
import type { router } from "../../../../server/_core/trpc";
import type { privateVerificationRouter } from "../../../../server/routers/privateVerification";
import type {createPrivateIdentitySourceRouter} from "../../../../server/routers/privateIdentitySource";
import { trpc } from "@/lib/trpc";
type PrivacyClientRouter = ReturnType<typeof router<{ privateVerification: typeof privateVerificationRouter;privateIdentitySource:ReturnType<typeof createPrivateIdentitySourceRouter> }>>;
export const privacyTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<PrivacyClientRouter>>;
