import { renderBall } from "./ball.ts";
import type { Week } from "./calendar.ts";
import { renderDisco } from "./disco.ts";
import type { Palette } from "./graph.ts";

export const STYLES: Record<string, (weeks: Week[], palette: Palette) => string> = {
  ball: renderBall,
  disco: renderDisco,
};
