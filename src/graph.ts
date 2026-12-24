import type { Level, Week } from "./calendar.ts";

export const PITCH = 16;
export const CELL = 12;
const MARGIN = 8;
/** Clear space above the graph for the ball or the dancer. */
export const HEADROOM = 84;

export const cellX = (week: number) => MARGIN + week * PITCH;
export const cellY = (weekday: number) => HEADROOM + weekday * PITCH;
export const graphWidth = (weeks: number) => 2 * MARGIN + weeks * PITCH - (PITCH - CELL);

export const weekTotals = (weeks: Week[]) =>
  weeks.map((days) => days.reduce((sum, day) => sum + day.count, 0));

export type Palette = { levels: Record<Level, string>; ball: string };

export const PALETTES = {
  light: {
    levels: { 0: "#ebedf0", 1: "#9be9a8", 2: "#40c463", 3: "#30a14e", 4: "#216e39" },
    ball: "#8250df",
  },
  dark: {
    levels: { 0: "#161b22", 1: "#0e4429", 2: "#006d32", 3: "#26a641", 4: "#39d353" },
    ball: "#bc8cff",
  },
} satisfies Record<string, Palette>;
