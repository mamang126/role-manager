import { pick, type Rng } from "./random";

// Syllables of made-up place names, written for this project.
const START =
  "Al Ar Bel Bre Cal Cas Dor El Es Fal Gal Gri Hel Lan Lor Mar Mon Mor Nav Or Pel Ron Sal Tar Tor Val Ver Zar".split(
    " ",
  );
const MIDDLE = "a e i o an en ar al ed".split(" ");
const END =
  "da dor dria mar na ra lor mira ven dal ga ros lia bar nia vera dín bel".split(
    " ",
  );

/** Names that never repeat within a map, whatever stream of chance asks for them. */
export function createNamer() {
  const used = new Set<string>();
  return (rng: Rng): string => {
    for (;;) {
      const start = pick(rng, START);
      const middle = rng() < 0.4 ? pick(rng, MIDDLE) : "";
      const word = (start + middle + pick(rng, END)).replace(
        /([aeiou])[aeiou]+/g,
        "$1",
      );
      if (!used.has(word) && word.length >= 4 && word.length <= 10) {
        used.add(word);
        return word;
      }
    }
  };
}
