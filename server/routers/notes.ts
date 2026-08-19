import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import {
  getNoteById, createNote, updateNote,
  toggleNoteLike, getUserNoteLikes, listComments, createComment, deleteComment,
} from "../db";
import { blockUser, createContentReport, getCommentById, listBlockedUserIds, listPublishedNotes, unblockUser } from "../db/content";
import { isClientFeatureEnabled } from "../services/clientFeatureFlags";

async function ensureCommunityEnabled() {
  if (!(await isClientFeatureEnabled("communityEnabled"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "筆記與社群功能目前暫停使用，請稍後再試" });
  }
}

export const notesRouter = router({
  list: publicProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(50).default(10), category: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      return listPublishedNotes({ ...input, excludedUserIds: ctx.user ? await listBlockedUserIds(ctx.user.id) : undefined });
    }),

  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      const note = await getNoteById(input.id);
      if (!note || !note.isPublished) throw new TRPCError({ code: "NOT_FOUND", message: "筆記不存在" });
      if (ctx.user && note.userId && (await listBlockedUserIds(ctx.user.id)).includes(note.userId)) throw new TRPCError({ code: "NOT_FOUND", message: "筆記不存在" });
      const noteComments = await listComments({ noteId: input.id });
      return { ...note, comments: noteComments };
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1).max(256),
        content: z.string().min(1),
        category: z.string().max(64).optional(),
        coverImage: z.string().url().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      const id = await createNote({
        ...input,
        userId: ctx.user.id,
        authorName: ctx.user.name ?? "匿名",
        authorAvatar: ctx.user.avatar,
        isPublished: true,
      });
      return { id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).max(256).optional(),
        content: z.string().min(1).optional(),
        category: z.string().max(64).optional(),
        coverImage: z.string().url().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      const note = await getNoteById(input.id);
      if (!note || note.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
      const { id, ...data } = input;
      await updateNote(id, data);
      return { success: true };
    }),

  toggleLike: protectedProcedure
    .input(z.object({ noteId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      const liked = await toggleNoteLike(input.noteId, ctx.user.id);
      return { liked };
    }),

  myLikes: protectedProcedure.query(async ({ ctx }) => {
    await ensureCommunityEnabled();
    return getUserNoteLikes(ctx.user.id);
  }),

  report: protectedProcedure
    .input(z.object({ targetType: z.enum(["note", "comment"]), targetId: z.number().int().positive(), reason: z.enum(["inappropriate", "harassment", "spam", "privacy", "other"]), details: z.string().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      await ensureCommunityEnabled();
      const target = input.targetType === "note" ? await getNoteById(input.targetId) : await getCommentById(input.targetId);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "內容不存在" });
      if (target.userId === ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "不能檢舉自己的內容" });
      const id = await createContentReport({ ...input, reporterId: ctx.user.id });
      return { id };
    }),

  blockUser: protectedProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    await ensureCommunityEnabled();
    await blockUser(ctx.user.id, input.userId);
    return { success: true };
  }),
  unblockUser: protectedProcedure.input(z.object({ userId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    await ensureCommunityEnabled();
    await unblockUser(ctx.user.id, input.userId);
    return { success: true };
  }),
  blockedUsers: protectedProcedure.query(async ({ ctx }) => {
    await ensureCommunityEnabled();
    return listBlockedUserIds(ctx.user.id);
  }),

  // Comments
  comments: router({
    list: publicProcedure
      .input(z.object({ noteId: z.number().optional(), newsId: z.number().optional() }))
      .query(async ({ ctx, input }) => {
        if (input.noteId) await ensureCommunityEnabled();
        return listComments({ ...input, excludedUserIds: ctx.user ? await listBlockedUserIds(ctx.user.id) : undefined } as any);
      }),

    create: protectedProcedure
      .input(
        z.object({
          content: z.string().min(1).max(1000),
          noteId: z.number().optional(),
          newsId: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (input.noteId) await ensureCommunityEnabled();
        const id = await createComment({
          ...input,
          userId: ctx.user.id,
          authorName: ctx.user.name ?? "匿名",
          authorAvatar: ctx.user.avatar,
        });
        return { id };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await ensureCommunityEnabled();
        await deleteComment(input.id, ctx.user.id);
        return { success: true };
      }),
  }),
});
