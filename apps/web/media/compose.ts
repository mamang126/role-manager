// Turns screenshots into the pictures of the README: device frames laid out in a page that
// is screenshotted again, and GIFs made with ffmpeg (which has to be on the PATH).
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "@playwright/test";

export const OUT = fileURLToPath(
  new URL("../../../docs/media/", import.meta.url),
);
const RAW = fileURLToPath(
  new URL("../test-results/media-raw/", import.meta.url),
);

export const url = (image: Buffer) =>
  `data:image/png;base64,${image.toString("base64")}`;

const STYLE = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{font:600 22px/1.3 system-ui,Segoe UI,Roboto,sans-serif;color:#edf3ef}
  #shot{position:relative;overflow:hidden}
  .felt{background:radial-gradient(120% 130% at 50% 0%,#24493b 0%,#14251f 55%,#0d1613 100%)}
  img{display:block;width:100%}
  .tv{position:absolute;border:12px solid #050807;border-radius:14px;background:#050807;box-shadow:0 24px 60px rgba(0,0,0,.55)}
  .foot{position:absolute;height:16px;background:#050807;border-radius:0 0 12px 12px}
  .phone{position:absolute;border:9px solid #050807;border-radius:34px;overflow:hidden;background:#050807;box-shadow:0 18px 44px rgba(0,0,0,.65)}
  .phone img{border-radius:25px}
  .label{position:absolute;text-align:center;color:#a3b8ae}
  .brass{color:#ecb653}
`;

/** Renders `body` at this size and returns it as a PNG. */
export async function compose(
  browser: Browser,
  width: number,
  height: number,
  body: string,
): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page: Page = await context.newPage();
  await page.setContent(
    `<style>${STYLE}</style><div id="shot" class="felt" style="width:${width}px;height:${height}px">${body}</div>`,
  );
  await page.evaluate(() =>
    Promise.all([...document.images].map((image) => image.decode())),
  );
  const image = await page.locator("#shot").screenshot();
  await context.close();
  return image;
}

export function save(name: string, image: Buffer) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, name), image);
}

/** A GIF from still frames, each shown for its own number of seconds. */
export function gif(
  name: string,
  width: number,
  frames: { image: Buffer; seconds: number }[],
) {
  const folder = join(RAW, name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const list = frames.map((frame, index) => {
    const file = `${String(index).padStart(3, "0")}.png`;
    writeFileSync(join(folder, file), frame.image);
    return `file '${file}'\nduration ${frame.seconds.toFixed(3)}`;
  });
  // The concat demuxer ignores the last duration unless the frame is repeated.
  list.push(`file '${String(frames.length - 1).padStart(3, "0")}.png'`);
  writeFileSync(join(folder, "frames.txt"), `${list.join("\n")}\n`);
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    join(folder, "frames.txt"),
    "-vf",
    `scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`,
    "-fps_mode",
    "vfr",
    join(OUT, name),
  ]);
}
