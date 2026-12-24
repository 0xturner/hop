import type { Week } from "./calendar.ts";

export const PITCH = 16;
export const CELL = 12;
export const BALL_RADIUS = 5;
export const MARGIN = 8;
/** Clear space above the graph. Must fit the ball at MAX_LIFT over the top row. */
export const HEADROOM = 84;

const GRAVITY = 1050;
const START = 0.5;
const MAX_LIFT = 72;

/** One arc of the ball, up from `from` to `apex` and down to `to`. */
export type Hop = {
  start: number;
  rise: number;
  fall: number;
  apex: number;
  from: Point;
  to: Point;
};
type Point = { x: number; y: number };

/** `strength` is how busy the week was, from 0 to 1. */
export type Landing = { week: number; weekday: number; time: number; strength: number };

export type Path = { hops: Hop[]; landings: Landing[]; end: number };

export const cellX = (week: number) => MARGIN + week * PITCH;
export const cellY = (weekday: number) => HEADROOM + weekday * PITCH;
export const graphWidth = (weeks: number) => 2 * MARGIN + weeks * PITCH - (PITCH - CELL);

/**
 * The ball lands once per active week, on its first active day. A busier week
 * launches it higher, and every idle week it has to clear adds more lift.
 */
export function planPath(weeks: Week[]): Path {
  const strengths = weekStrengths(weeks);
  const width = graphWidth(weeks.length);
  const offscreen = 2 * BALL_RADIUS;
  const edgeY = cellY(0) - BALL_RADIUS;

  const hops: Hop[] = [];
  const landings: Landing[] = [];
  let time = START;
  let from: Point = { x: -offscreen, y: edgeY };
  let fromWeek = -1;
  let strength = 0;

  const hopTo = (to: Point, toWeek: number) => {
    const idleWeeks = toWeek - fromWeek - 1;
    const lift = Math.min(MAX_LIFT, 7 + 30 * strength + 18 * Math.sqrt(idleWeeks));
    const apex = Math.min(from.y, to.y) - lift;
    const rise = Math.sqrt((2 * (from.y - apex)) / GRAVITY);
    const fall = Math.sqrt((2 * (to.y - apex)) / GRAVITY);
    hops.push({ start: time, rise, fall, apex, from, to });
    time += rise + fall;
    from = to;
    fromWeek = toWeek;
  };

  weeks.forEach((days, week) => {
    const first = days.find((day) => day.level > 0);
    if (!first) return;
    hopTo({ x: cellX(week) + CELL / 2, y: cellY(first.weekday) - BALL_RADIUS }, week);
    strength = strengths[week]!;
    landings.push({ week, weekday: first.weekday, time, strength });
  });
  hopTo({ x: width + offscreen, y: edgeY }, weeks.length);

  return { hops, landings, end: time };
}

/** Scaled against a busy week, not the busiest, so one huge week can't flatten the rest. */
function weekStrengths(weeks: Week[]): number[] {
  const totals = weeks.map((days) => days.reduce((sum, day) => sum + day.count, 0));
  const active = totals.filter((total) => total > 0).sort((a, b) => a - b);
  const busy = active[Math.floor(active.length * 0.9)] ?? 1;
  return totals.map((total) => Math.min(1, Math.sqrt(total / busy)));
}
