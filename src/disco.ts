import type { Level, Week } from "./calendar.ts";
import { DANCER, JUMP, POINT_DOWN, POINT_UP, animated, moonwalk, poseTransforms } from "./dancer.ts";
import type { Pose } from "./dancer.ts";
import { CELL, HEADROOM, PITCH, cellX, cellY, graphWidth, weekTotals } from "./graph.ts";
import type { Palette } from "./graph.ts";

const START = 0.3;
const HOLD = 2.6;
const FADE = 0.7;

const STRIDE = 24;
const STEP = 0.58;
/** Points within a step to sample the moonwalk at, closest together while the heels move. */
const STEP_SAMPLES = [0, 0.06, 0.12, 0.18, 0.25, 0.37, 0.5, 0.6, 0.7, 0.77, 0.85, 0.92];

const BEAT = 0.42;
const POINTS = 3;
const MAX_STOPS = 5;
const STOP_SPACING = 7;
/** Weeks to each side of the dancer that light up. */
const FLOOR_REACH = 6;

const EASE = "ease-in-out";
const RISING = "cubic-bezier(.33,.67,.67,1)";
const FALLING = "cubic-bezier(.33,0,.67,.33)";

type Key<T> = { time: number; value: T; easing?: string };

export type Routine = {
  poses: Key<Pose>[];
  x: Key<number>[];
  /** 1 faces right and -1 faces left. Values in between are partway through a turn. */
  facing: Key<number>[];
  jump: Key<number>[];
  /** When the dancer reaches each week. */
  arrivals: number[];
  stops: { week: number; start: number; end: number }[];
  end: number;
};

/** The busiest weeks, spread out so that the dancer covers some ground between them. */
export function pickStops(weeks: Week[]): number[] {
  const totals = weekTotals(weeks);
  const stops: number[] = [];
  const busiest = [...totals.keys()].sort((a, b) => totals[b]! - totals[a]!);
  for (const week of busiest) {
    if (stops.length === MAX_STOPS || totals[week] === 0) break;
    const nearEdge = week < 3 || week > weeks.length - 4;
    if (!nearEdge && stops.every((stop) => Math.abs(stop - week) >= STOP_SPACING)) stops.push(week);
  }
  return stops.sort((a, b) => a - b);
}

/** The dancer moonwalks across the year and stops to point at the busiest weeks. */
export function planRoutine(weeks: Week[]): Routine {
  const center = (week: number) => cellX(week) + CELL / 2;
  let week = -2;
  let time = START;
  let step = 0;
  const routine: Routine = {
    poses: [],
    x: [{ time: 0, value: center(week) }],
    facing: [{ time: 0, value: -1 }],
    jump: [{ time: 0, value: 0 }],
    arrivals: [],
    stops: [],
    end: 0,
  };
  const { poses, x, facing, jump, arrivals } = routine;

  const moonwalkTo = (target: number) => {
    const distance = (target - week) * PITCH;
    const steps = Math.max(1, Math.round(distance / STRIDE));
    const duration = steps * STEP;
    x.push({ time, value: center(week) });
    for (let index = 0; index < steps; index++) {
      for (const sample of STEP_SAMPLES) {
        const value = moonwalk(step + index + sample, distance / steps);
        poses.push({ time: time + (index + sample) * STEP, value });
      }
    }
    for (let passed = Math.max(0, week + 1); passed <= Math.min(target, weeks.length - 1); passed++) {
      arrivals[passed] = time + ((passed - week) / (target - week)) * duration;
    }
    step += steps;
    time += duration;
    week = target;
    x.push({ time, value: center(week) });
  };

  const holdPose = (value: Pose, from: number, to: number) =>
    poses.push({ time: from, value, easing: EASE }, { time: to, value, easing: EASE });

  const point = () => {
    const start = time + 0.22;
    facing.push({ time, value: -1 }, { time: start, value: 1 });
    let beat = start;
    poses.push({ time: beat, value: POINT_DOWN, easing: EASE });
    for (let count = 0; count < POINTS; count++) {
      holdPose(POINT_UP, beat + 0.16, beat + BEAT - 0.02);
      holdPose(POINT_DOWN, beat + BEAT + 0.16, beat + 2 * BEAT - 0.02);
      beat += 2 * BEAT;
    }
    routine.stops.push({ week, start, end: beat });
    return beat;
  };

  const jumpSpin = (start: number) => {
    poses.push(
      { time: start + 0.1, value: POINT_DOWN, easing: EASE },
      { time: start + 0.22, value: JUMP },
      { time: start + 0.6, value: JUMP },
    );
    jump.push(
      { time: start + 0.1, value: 0, easing: RISING },
      { time: start + 0.37, value: -11, easing: FALLING },
      { time: start + 0.64, value: 0 },
    );
    facing.push(
      { time: start + 0.12, value: 1 },
      { time: start + 0.25, value: -1 },
      { time: start + 0.38, value: 1 },
      { time: start + 0.52, value: -1 },
    );
    time = start + 0.72;
  };

  for (const stop of pickStops(weeks)) {
    moonwalkTo(stop);
    jumpSpin(point());
  }
  moonwalkTo(weeks.length + 1);
  routine.end = time;
  return routine;
}

export function renderDisco(weeks: Week[], palette: Palette): string {
  const { poses, x, facing, jump, arrivals, stops, end } = planRoutine(weeks);
  const duration = Number((end + HOLD).toFixed(2));
  const at = (time: number) => `${Number(((time / duration) * 100).toFixed(2))}%`;

  const keyframes = [
    track("x", x, (value) => `translateX(${value}px)`, at),
    track("facing", facing, (value) => `scaleX(${value})`, at),
    track("jump", jump, (value) => `translateY(${value}px)`, at),
    ...poseTracks(poses, at),
  ];

  const cells = weeks.flatMap((days, week) => {
    const arrival = arrivals[week]!;
    if (days.some((day) => day.level > 0)) {
      keyframes.push(
        `@keyframes w${week}{0%,${at(arrival - 0.08)}{opacity:0}${at(arrival + 0.05)},${at(duration - FADE)}{opacity:1}100%{opacity:0}}`,
      );
    }
    return days.map(({ weekday, level }) => {
      const empty = cell(week, weekday, 0);
      return level === 0 ? empty : empty + cell(week, weekday, level, `w${week}`);
    });
  });

  // Two halves of a checkerboard take turns on the beat.
  const floor = stops.flatMap(({ week, start, end }, index) =>
    [0, 1].map((half) => {
      const beats = Array.from({ length: 2 * POINTS }, (_, beat) => {
        const from = start + beat * BEAT;
        return `${at(from + 0.04)},${at(from + BEAT - 0.04)}{opacity:${beat % 2 === half ? 1 : 0}}`;
      });
      const name = `p${index}-${half}`;
      keyframes.push(
        `@keyframes ${name}{0%,${at(start - 0.02)}{opacity:0}${beats.join("")}${at(end + 0.1)},100%{opacity:0}}`,
      );
      const lit = weeks.flatMap((days, column) =>
        Math.abs(column - week) > FLOOR_REACH
          ? []
          : days
              .filter((day) => (column + day.weekday) % 2 === half)
              .map((day) => cell(column, day.weekday, brighter(day.level))),
      );
      return `<g class="a p" style="animation-name:${name}">${lit.join("")}</g>`;
    }),
  );

  const width = graphWidth(weeks.length);
  const height = HEADROOM + 7 * PITCH + 4;
  const style = [
    ...Object.entries(palette.levels).map(([level, color]) => `.l${level}{fill:${color}}`),
    `.a{animation:${duration}s linear infinite both}`,
    ...keyframes,
    "@media(prefers-reduced-motion:reduce){.a{animation:none}.p,.d{display:none}}",
  ].join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    "<title>A disco dancer moonwalking across a year of GitHub contributions</title>",
    `<style>${style}</style>`,
    ...cells,
    ...floor,
    `<g class="d" transform="translate(0 ${HEADROOM})">${animated("x", animated("jump", animated("facing", DANCER)))}</g>`,
    "</svg>\n",
  ].join("");
}

const brighter = (level: Level) => (level === 0 ? 1 : Math.min(4, level + 2)) as Level;

function cell(week: number, weekday: number, level: Level, animation?: string): string {
  const box = `x="${cellX(week)}" y="${cellY(weekday)}" width="${CELL}" height="${CELL}" rx="2"`;
  return animation
    ? `<rect ${box} class="l${level} a" style="animation-name:${animation}"/>`
    : `<rect ${box} class="l${level}"/>`;
}

type At = (time: number) => string;

function poseTracks(poses: Key<Pose>[], at: At): string[] {
  const frames = poses.map(({ time, value, easing }) => ({ time, easing, value: poseTransforms(value) }));
  return Object.keys(frames[0]!.value).map((part) =>
    track(part, frames.map((frame) => ({ ...frame, value: frame.value[part]! })), (value) => value, at),
  );
}

function track<T>(name: string, keys: Key<T>[], transform: (value: T) => string, at: At): string {
  const steps = keys.map(({ time, value, easing }) => ({ at: at(time), easing, transform: transform(value) }));
  const first = steps[0]!.transform;
  const last = steps.at(-1)!.transform;
  const body = steps
    // Drop frames in the middle of a hold, and anything at 0%, which the first frame covers.
    .filter((step, i) => {
      const held = steps[i - 1]?.transform === step.transform && steps[i + 1]?.transform === step.transform;
      return step.at !== "0%" && !held;
    })
    .map((step) => {
      const timing = step.easing ? `;animation-timing-function:${step.easing}` : "";
      return `${step.at}{transform:${step.transform}${timing}}`;
    });
  return `@keyframes ${name}{0%{transform:${first}}${body.join("")}100%{transform:${last}}}`;
}
