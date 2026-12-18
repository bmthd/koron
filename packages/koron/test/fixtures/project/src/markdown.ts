import { defineDirectives } from "koron";
import * as z from "zod";

function Note(_: { type: "info" | "warn"; label?: unknown; children?: unknown }) {
  return null;
}
function Abbr(_: { title: string; children: unknown }) {
  return null;
}
function Video(_: { id: string; start?: number; autoplay?: boolean }) {
  return null;
}

export const directives = defineDirectives({
  note: Note,
  abbr: Abbr,
  video: {
    component: Video,
    attributes: z.object({
      id: z.string(),
      start: z.number().int().optional(),
      autoplay: z.boolean().optional(),
    }),
  },
});
