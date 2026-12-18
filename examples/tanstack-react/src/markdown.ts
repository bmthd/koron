import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { defineDirectives } from "koron";
import * as v from "valibot";
import { Abbr, Badge, Note, Video } from "./components.tsx";

export const directives = defineDirectives(
  {
    note: Note,
    abbr: Abbr,
    badge: Badge,
    video: {
      component: Video,
      // toStandardJsonSchema exposes the schema as JSON Schema, so koron can convert
      // `start=30` to a number and a bare `autoplay` to true before validating.
      attributes: toStandardJsonSchema(
        v.object({
          id: v.string(),
          start: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
          autoplay: v.optional(v.boolean()),
        }),
      ),
    },
  },
  { mapping: { attributes: { class: "className" } } },
);
