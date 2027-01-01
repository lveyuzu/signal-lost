import type { CSSProperties } from "react";
import meta from "../../public/art/title.json";

const SCALE = 3;

/** The animated pixel-art logo, played from a one-row sprite sheet with CSS steps(). */
export function TitleArt() {
  const w = meta.frameWidth * SCALE;
  const style = {
    "--w": `${w}px`,
    "--ar": `${meta.frameWidth} / ${meta.frameHeight}`,
    "--sheet-w": `${w * meta.frames}px`,
    "--frames": meta.frames,
    "--duration": `${meta.frames * meta.delayMs}ms`,
    backgroundImage: `url(${import.meta.env.BASE_URL}art/title.png)`,
  } as CSSProperties;

  return (
    <h1 className="title-art" style={style}>
      <span className="visually-hidden">Signal Lost</span>
    </h1>
  );
}
