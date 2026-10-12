export interface WordCard {
  word: string;
  category: string;
}

const LISTS: Record<string, string[]> = {
  Animal: [
    "penguin", "shark", "giraffe", "octopus", "owl", "snail", "kangaroo", "bee",
    "camel", "bat", "frog", "spider", "elephant", "parrot", "turtle", "wolf",
  ],
  Food: [
    "pizza", "sushi", "popcorn", "pancake", "banana", "soup", "chocolate", "taco",
    "ice cream", "egg", "lemon", "burger", "watermelon", "cheese", "cookie", "noodles",
  ],
  Place: [
    "beach", "library", "volcano", "airport", "desert", "hospital", "castle", "jungle",
    "school", "prison", "stadium", "island", "cave", "museum", "farm", "space",
  ],
  Object: [
    "umbrella", "clock", "ladder", "mirror", "candle", "guitar", "key", "rocket",
    "balloon", "anchor", "crown", "toothbrush", "bicycle", "camera", "magnet", "pillow",
  ],
  Activity: [
    "swimming", "sleeping", "cooking", "fishing", "dancing", "skiing", "shopping", "camping",
    "painting", "running", "singing", "gardening", "surfing", "reading", "boxing", "flying",
  ],
  Nature: [
    "rainbow", "lightning", "snowman", "tornado", "sunset", "waterfall", "mountain", "forest",
    "moon", "fire", "ocean", "earthquake", "storm", "flower", "river", "glacier",
  ],
};

export const WORDS: WordCard[] = Object.entries(LISTS).flatMap(([category, words]) =>
  words.map((word) => ({ word, category })),
);
