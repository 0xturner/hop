import type { Level, Week } from "./calendar.ts";
import { BALL_RADIUS, CELL, HEADROOM, PITCH, cellX, cellY, graphWidth, planPath } from "./path.ts";
import type { Hop, Landing } from "./path.ts";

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

const HOLD = 2.5;
const FADE = 0.6;
const FILL_STEP = 0.04;

// CSS timing curves that trace a parabola exactly, so each arc needs two keyframes.
const RISING = "cubic-bezier(.33,.67,.67,1)";
const FALLING = "cubic-bezier(.33,0,.67,.33)";

export function renderSvg(weeks: Week[], palette: Palette): string {
  const { hops, landings, end } = planPath(weeks);
  const duration = round(end + HOLD + FADE, 1);
  const at = (time: number) => `${round((time / duration) * 100, 2)}%`;

  const width = graphWidth(weeks.length);
  const height = HEADROOM + 7 * PITCH + 4;
  const landingByWeek = new Map(landings.map((landing) => [landing.week, landing]));

  const keyframes = [ballKeyframes(hops, at)];
  const columns = weeks.map((days, week) => {
    const landing = landingByWeek.get(week);
    const cells = days.map(({ weekday, level }) => {
      const box = `x="${cellX(week)}" y="${cellY(weekday)}" width="${CELL}" height="${CELL}" rx="2"`;
      const empty = `<rect ${box} class="l0"/>`;
      if (!landing || level === 0) return empty;
      const name = `f${week}-${weekday}`;
      const filled = landing.time + (weekday - landing.weekday) * FILL_STEP;
      keyframes.push(
        `@keyframes ${name}{0%,${at(filled)}{opacity:0}${at(filled + 0.06)},${at(duration - FADE)}{opacity:1}100%{opacity:0}}`,
      );
      return `${empty}<rect ${box} class="l${level} f" style="animation-name:${name}"/>`;
    });

    const dips = dipKeyframes(week, landings, at);
    if (!dips) return `<g>${cells.join("")}</g>`;
    keyframes.push(`@keyframes d${week}{${dips}}`);
    return `<g class="d" style="animation-name:d${week}">${cells.join("")}</g>`;
  });

  const fills = Object.entries(palette.levels).map(([level, color]) => `.l${level}{fill:${color}}`);
  const style = [
    ...fills,
    `.f,.d,.x,.y{animation:${duration}s linear infinite both}`,
    ".x{animation-name:x}.y{animation-name:y}",
    ...keyframes,
    "@media(prefers-reduced-motion:reduce){.f,.d{animation:none}.x{display:none}}",
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    "<title>A ball hopping across a year of GitHub contributions</title>",
    `<style>${style}</style>`,
    ...columns,
    `<g class="x"><circle class="y" r="${BALL_RADIUS}" fill="${palette.ball}"/></g>`,
    "</svg>\n",
  ].join("");
}

type At = (time: number) => string;

function ballKeyframes(hops: Hop[], at: At): string {
  const first = hops[0]!;
  const last = hops.at(-1)!;
  const x = [`0%,${at(first.start)}{transform:translateX(${first.from.x}px)}`];
  const y = [`0%{transform:translateY(${first.from.y}px)}`];
  for (const hop of hops) {
    const top = hop.start + hop.rise;
    x.push(`${at(top + hop.fall)}{transform:translateX(${hop.to.x}px)}`);
    y.push(
      `${at(hop.start)}{transform:translateY(${hop.from.y}px);animation-timing-function:${RISING}}`,
      `${at(top)}{transform:translateY(${round(hop.apex, 1)}px);animation-timing-function:${FALLING}}`,
    );
  }
  x.push(`100%{transform:translateX(${last.to.x}px)}`);
  y.push(`${at(last.start + last.rise + last.fall)},100%{transform:translateY(${last.to.y}px)}`);
  return `@keyframes x{${x.join("")}}@keyframes y{${y.join("")}}`;
}

/** Seconds after impact, and how far down the column is as a share of its depth. */
const DIP: [number, number][] = [[0, 0], [0.06, 1], [0.2, -0.25], [0.34, 0]];
/** Share of the landing column's depth that reaches columns 0, 1 and 2 away. */
const SPREAD = [1, 0.45, 0.18];
const SPREAD_DELAY = 0.05;

/** A landing pushes its column down, and busier weeks push the neighbors too. */
function dipKeyframes(week: number, landings: Landing[], at: At): string {
  const dips = landings.flatMap((landing) => {
    const distance = Math.abs(landing.week - week);
    const share = SPREAD[distance];
    if (share === undefined) return [];
    const reach = distance === 0 ? 1 : landing.strength;
    return [{
      start: landing.time + distance * SPREAD_DELAY,
      depth: (1 + 5 * landing.strength) * share * reach,
    }];
  });
  if (!dips.length) return "";

  // Each dip is linear between its points, so their sum is exact when sampled at every point.
  const times = [...new Set(dips.flatMap((dip) => DIP.map(([offset]) => dip.start + offset)))];
  const offsetAt = (time: number) =>
    dips.reduce((sum, dip) => sum + dip.depth * dipShape(time - dip.start), 0);
  const steps = times
    .sort((a, b) => a - b)
    .map((time) => `${at(time)}{transform:translateY(${round(offsetAt(time), 1)}px)}`);
  return `0%{transform:none}${steps.join("")}100%{transform:none}`;
}

function dipShape(elapsed: number): number {
  const next = DIP.findIndex(([offset]) => offset > elapsed);
  if (next <= 0) return 0;
  const [t0, v0] = DIP[next - 1]!;
  const [t1, v1] = DIP[next]!;
  return v0 + ((elapsed - t0) / (t1 - t0)) * (v1 - v0);
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));
