import { defineDirectives, directive } from "koron";
import * as z from "zod";
import { Abbr, Badge, Note, Video } from "./components.tsx";

export default defineDirectives(
  {
    note: Note,
    abbr: Abbr,
    badge: Badge,
    video: directive(Video, {
      attributes: z.object({
        id: z.string(),
        start: z.number().int().nonnegative().optional(),
        autoplay: z.boolean().optional(),
      }),
    }),
  },
  { mapping: { attributes: { class: "className" } } },
);
