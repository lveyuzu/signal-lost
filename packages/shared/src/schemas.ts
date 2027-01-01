// Runtime schemas for everything a client can send. The server checks every payload against
// these before it touches game state, and the Signal type is derived from its schema, so the
// type and the check can never disagree.
import { z } from "zod";
import { COLOR_PALETTE, EMOJI_PALETTE, MAX_GUESS_LENGTH, MAX_LINE_POINTS, MAX_SIGNAL_NUMBER } from "./constants";

const broken = "That drawing is broken.";
const unit = z.number({ error: broken }).min(0, { error: broken }).max(1, { error: broken });
const wholeNumber = `Numbers must be whole, from 0 to ${MAX_SIGNAL_NUMBER}.`;

export const SignalSchema = z.discriminatedUnion(
  "kind",
  [
    z.object({ kind: z.literal("emoji"), emoji: z.enum(EMOJI_PALETTE, { error: "Pick an emoji from the palette." }) }),
    z.object({ kind: z.literal("color"), color: z.enum(COLOR_PALETTE, { error: "Pick a color from the palette." }) }),
    z.object({
      kind: z.literal("number"),
      value: z
        .number({ error: wholeNumber })
        .int({ error: wholeNumber })
        .min(0, { error: wholeNumber })
        .max(MAX_SIGNAL_NUMBER, { error: wholeNumber }),
    }),
    z.object({
      kind: z.literal("line"),
      /** Points normalized to 0..1 on both axes, rounded to 3 decimals on the way in. */
      points: z
        .array(z.tuple([unit, unit], { error: broken }), { error: "Draw a line first." })
        .min(2, { error: "Draw a line first." })
        .max(MAX_LINE_POINTS, { error: "Draw a line first." })
        .transform((pts) => pts.map(([x, y]): [number, number] => [round3(x), round3(y)])),
    }),
  ],
  { error: "Unknown kind of signal." },
);

export type Signal = z.output<typeof SignalSchema>;

// Boundary checks only: shape and size. Game rules (name length, duplicate names, ...) are
// enforced by the server's room logic, which gives friendlier messages.
const shortText = (max: number) => z.string().max(max);

export const CreateRoomSchema = z.object({ name: shortText(64) });
export const JoinRoomSchema = z.object({ code: shortText(16), name: shortText(64) });
export const SessionSchema = z.object({ code: shortText(16), playerId: shortText(64), token: shortText(128) });
export const GuessSchema = shortText(MAX_GUESS_LENGTH * 4);
export const PlayerIdSchema = shortText(64);

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
