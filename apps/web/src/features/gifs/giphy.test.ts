import { describe, expect, test } from "bun:test";
import { readGifs } from "./giphy";

const gif = (id: string) => ({
  id,
  title: "Fuego",
  images: {
    fixed_width: { url: `https://media.giphy.com/${id}/200w.gif` },
    original: {
      mp4: `https://media.giphy.com/${id}/giphy.mp4`,
      width: "480",
      height: "270",
    },
  },
});

describe("answers of GIPHY", () => {
  test("keeps the addresses as they come and reads the sizes", () => {
    expect(readGifs({ data: [gif("abc")] })).toEqual([
      {
        id: "abc",
        title: "Fuego",
        preview: "https://media.giphy.com/abc/200w.gif",
        video: "https://media.giphy.com/abc/giphy.mp4",
        width: 480,
        height: 270,
      },
    ]);
  });

  test("leaves out what cannot be shown, and survives nonsense", () => {
    expect(
      readGifs({ data: [{ id: "x", images: {} }, gif("y")] }),
    ).toHaveLength(1);
    expect(readGifs(null)).toEqual([]);
    expect(readGifs({ meta: {} })).toEqual([]);
  });
});
