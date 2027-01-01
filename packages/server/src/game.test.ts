import { describe, expect, it } from "vitest";
import { guesserPoints, isCorrectGuess, parseSignal } from "./game.js";

describe("isCorrectGuess", () => {
  it("ignores case, spaces, punctuation, accents and plurals", () => {
    expect(isCorrectGuess("PENGUIN", "penguin")).toBe(true);
    expect(isCorrectGuess("  ice-cream! ", "ice cream")).toBe(true);
    expect(isCorrectGuess("penguins", "penguin")).toBe(true);
    expect(isCorrectGuess("noodle", "noodles")).toBe(true);
    expect(isCorrectGuess("café", "cafe")).toBe(true);
  });

  it("rejects wrong or empty guesses", () => {
    expect(isCorrectGuess("pen", "penguin")).toBe(false);
    expect(isCorrectGuess("!!!", "penguin")).toBe(false);
    expect(isCorrectGuess("e", "es")).toBe(false);
  });
});

describe("parseSignal", () => {
  it("accepts palette emoji and colors, whole numbers and lines", () => {
    expect(parseSignal({ kind: "emoji", emoji: "🔥" })).toEqual({ kind: "emoji", emoji: "🔥" });
    expect(parseSignal({ kind: "color", color: "#3b82f6" })).toEqual({ kind: "color", color: "#3b82f6" });
    expect(parseSignal({ kind: "number", value: 42 })).toEqual({ kind: "number", value: 42 });
    expect(
      parseSignal({
        kind: "line",
        points: [
          [0, 0],
          [0.12345, 1],
        ],
        extra: 1,
      }),
    ).toEqual({
      kind: "line",
      points: [
        [0, 0],
        [0.123, 1],
      ],
    });
  });

  it("rejects anything outside the rules", () => {
    expect(() => parseSignal({ kind: "emoji", emoji: "🐧" })).toThrow(/palette/);
    expect(() => parseSignal({ kind: "color", color: "#123456" })).toThrow(/palette/);
    expect(() => parseSignal({ kind: "number", value: 1.5 })).toThrow(/whole/);
    expect(() => parseSignal({ kind: "number", value: 1000 })).toThrow(/whole/);
    expect(() => parseSignal({ kind: "line", points: [[0, 0]] })).toThrow(/Draw/);
    expect(() =>
      parseSignal({
        kind: "line",
        points: [
          [0, 0],
          [2, 0],
        ],
      }),
    ).toThrow(/broken/);
    expect(() => parseSignal({ kind: "text", text: "penguin" })).toThrow(/Unknown/);
    expect(() => parseSignal(null)).toThrow();
  });
});

describe("guesserPoints", () => {
  it("gives 3, 2, then 1 for everyone after", () => {
    expect([0, 1, 2, 3, 7].map(guesserPoints)).toEqual([3, 2, 1, 1, 1]);
  });
});
