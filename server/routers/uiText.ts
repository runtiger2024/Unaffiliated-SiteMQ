import { adminProcedure, publicProcedure, router } from "../_core/trpc";
import {
  listAdminUiText,
  parseUiTextSaveInput,
  readPublicUiText,
  requireUiTextNoInput,
  saveUiTextContent,
} from "../services/uiTextContent";

export const uiTextAdminRouter = router({
  list: adminProcedure.input(requireUiTextNoInput).query(() => listAdminUiText()),
  save: adminProcedure.input(parseUiTextSaveInput).mutation(({ ctx, input }) =>
    saveUiTextContent({ id: ctx.user.id }, input),
  ),
});

export const uiTextPublicProcedure = publicProcedure
  .input(requireUiTextNoInput)
  .query(() => readPublicUiText());
