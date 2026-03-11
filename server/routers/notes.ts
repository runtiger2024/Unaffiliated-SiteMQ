import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import {
  listPublishedNotes, getNoteById, createNote, updateNote,
  toggleNoteLike, getUserNoteLikes, listComments, createComment, deleteComment,
} from "../db";

export const notesRouter = router({
  list: publicProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(50).default(10), category: z.string().optional() }))
    .query(({ input }) => listPublishedNotes(input)),

  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const note = await getNoteById(input.id);
      if (!note || !note.isPublished) throw new TRPCError({ code: "NOT_FOUND", message: "筆記不存在" });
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
      const note = await getNoteById(input.id);
      if (!note || note.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND" });
      const { id, ...data } = input;
      await updateNote(id, data);
      return { success: true };
    }),

  toggleLike: protectedProcedure
    .input(z.object({ noteId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const liked = await toggleNoteLike(input.noteId, ctx.user.id);
      return { liked };
    }),

  myLikes: protectedProcedure.query(({ ctx }) => getUserNoteLikes(ctx.user.id)),

  // Comments
  comments: router({
    list: publicProcedure
      .input(z.object({ noteId: z.number().optional(), newsId: z.number().optional() }))
      .query(({ input }) => listComments(input)),

    create: protectedProcedure
      .input(
        z.object({
          content: z.string().min(1).max(1000),
          noteId: z.number().optional(),
          newsId: z.number().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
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
        await deleteComment(input.id, ctx.user.id);
        return { success: true };
      }),
  }),
});
