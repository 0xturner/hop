// src/index.ts
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

// src/calendar.ts
var LEVELS = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4
};
var QUERY = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        weeks { contributionDays { weekday contributionCount contributionLevel } }
      }
    }
  }
}`;
async function fetchCalendar(options) {
  const response = await fetch(options.url, {
    method: "POST",
    headers: {
      authorization: `bearer ${options.token}`,
      "content-type": "application/json",
      "user-agent": "hop"
    },
    body: JSON.stringify({ query: QUERY, variables: { login: options.username } })
  });
  if (!response.ok) {
    throw new Error(`GitHub API answered ${response.status} ${response.statusText}`);
  }
  const { data, errors } = await response.json();
  if (errors?.length) {
    throw new Error(`GitHub API error: ${errors.map((e) => e.message).join("; ")}`);
  }
  if (!data?.user) throw new Error(`GitHub user "${options.username}" was not found`);
  return data.user.contributionsCollection.contributionCalendar.weeks.map(
    (week) => week.contributionDays.map((day) => {
      const level = LEVELS[day.contributionLevel];
      if (level === void 0) {
        throw new Error(`Unknown contribution level "${day.contributionLevel}"`);
      }
      return { weekday: day.weekday, count: day.contributionCount, level };
    })
  );
}

// src/path.ts
var PITCH = 16;
var CELL = 12;
var BALL_RADIUS = 5;
var MARGIN = 8;
var HEADROOM = 84;
var GRAVITY = 1050;
var START = 0.5;
var MAX_LIFT = 72;
var cellX = (week) => MARGIN + week * PITCH;
var cellY = (weekday) => HEADROOM + weekday * PITCH;
var graphWidth = (weeks) => 2 * MARGIN + weeks * PITCH - (PITCH - CELL);
function planPath(weeks) {
  const strengths = weekStrengths(weeks);
  const width = graphWidth(weeks.length);
  const offscreen = 2 * BALL_RADIUS;
  const edgeY = cellY(0) - BALL_RADIUS;
  const hops = [];
  const landings = [];
  let time = START;
  let from = { x: -offscreen, y: edgeY };
  let fromWeek = -1;
  let strength = 0;
  const hopTo = (to, toWeek) => {
    const idleWeeks = toWeek - fromWeek - 1;
    const lift = Math.min(MAX_LIFT, 7 + 30 * strength + 18 * Math.sqrt(idleWeeks));
    const apex = Math.min(from.y, to.y) - lift;
    const rise = Math.sqrt(2 * (from.y - apex) / GRAVITY);
    const fall = Math.sqrt(2 * (to.y - apex) / GRAVITY);
    hops.push({ start: time, rise, fall, apex, from, to });
    time += rise + fall;
    from = to;
    fromWeek = toWeek;
  };
  weeks.forEach((days, week) => {
    const first = days.find((day) => day.level > 0);
    if (!first) return;
    hopTo({ x: cellX(week) + CELL / 2, y: cellY(first.weekday) - BALL_RADIUS }, week);
    strength = strengths[week];
    landings.push({ week, weekday: first.weekday, time, strength });
  });
  hopTo({ x: width + offscreen, y: edgeY }, weeks.length);
  return { hops, landings, end: time };
}
function weekStrengths(weeks) {
  const totals = weeks.map((days) => days.reduce((sum, day) => sum + day.count, 0));
  const active = totals.filter((total) => total > 0).sort((a, b) => a - b);
  const busy = active[Math.floor(active.length * 0.9)] ?? 1;
  return totals.map((total) => Math.min(1, Math.sqrt(total / busy)));
}

// src/svg.ts
var PALETTES = {
  light: {
    levels: { 0: "#ebedf0", 1: "#9be9a8", 2: "#40c463", 3: "#30a14e", 4: "#216e39" },
    ball: "#8250df"
  },
  dark: {
    levels: { 0: "#161b22", 1: "#0e4429", 2: "#006d32", 3: "#26a641", 4: "#39d353" },
    ball: "#bc8cff"
  }
};
var HOLD = 2.5;
var FADE = 0.6;
var FILL_STEP = 0.04;
var RISING = "cubic-bezier(.33,.67,.67,1)";
var FALLING = "cubic-bezier(.33,0,.67,.33)";
function renderSvg(weeks, palette) {
  const { hops, landings, end } = planPath(weeks);
  const duration = round(end + HOLD + FADE, 1);
  const at = (time) => `${round(time / duration * 100, 2)}%`;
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
        `@keyframes ${name}{0%,${at(filled)}{opacity:0}${at(filled + 0.06)},${at(duration - FADE)}{opacity:1}100%{opacity:0}}`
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
    "@media(prefers-reduced-motion:reduce){.f,.d{animation:none}.x{display:none}}"
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    "<title>A ball hopping across a year of GitHub contributions</title>",
    `<style>${style}</style>`,
    ...columns,
    `<g class="x"><circle class="y" r="${BALL_RADIUS}" fill="${palette.ball}"/></g>`,
    "</svg>\n"
  ].join("");
}
function ballKeyframes(hops, at) {
  const first = hops[0];
  const last = hops.at(-1);
  const x = [`0%,${at(first.start)}{transform:translateX(${first.from.x}px)}`];
  const y = [`0%{transform:translateY(${first.from.y}px)}`];
  for (const hop of hops) {
    const top = hop.start + hop.rise;
    x.push(`${at(top + hop.fall)}{transform:translateX(${hop.to.x}px)}`);
    y.push(
      `${at(hop.start)}{transform:translateY(${hop.from.y}px);animation-timing-function:${RISING}}`,
      `${at(top)}{transform:translateY(${round(hop.apex, 1)}px);animation-timing-function:${FALLING}}`
    );
  }
  x.push(`100%{transform:translateX(${last.to.x}px)}`);
  y.push(`${at(last.start + last.rise + last.fall)},100%{transform:translateY(${last.to.y}px)}`);
  return `@keyframes x{${x.join("")}}@keyframes y{${y.join("")}}`;
}
var DIP = [[0, 0], [0.06, 1], [0.2, -0.25], [0.34, 0]];
var SPREAD = [1, 0.45, 0.18];
var SPREAD_DELAY = 0.05;
function dipKeyframes(week, landings, at) {
  const dips = landings.flatMap((landing) => {
    const distance = Math.abs(landing.week - week);
    const share = SPREAD[distance];
    if (share === void 0) return [];
    const reach = distance === 0 ? 1 : landing.strength;
    return [{
      start: landing.time + distance * SPREAD_DELAY,
      depth: (1 + 5 * landing.strength) * share * reach
    }];
  });
  if (!dips.length) return "";
  const times = [...new Set(dips.flatMap((dip) => DIP.map(([offset]) => dip.start + offset)))];
  const offsetAt = (time) => dips.reduce((sum, dip) => sum + dip.depth * dipShape(time - dip.start), 0);
  const steps = times.sort((a, b) => a - b).map((time) => `${at(time)}{transform:translateY(${round(offsetAt(time), 1)}px)}`);
  return `0%{transform:none}${steps.join("")}100%{transform:none}`;
}
function dipShape(elapsed) {
  const next = DIP.findIndex(([offset]) => offset > elapsed);
  if (next <= 0) return 0;
  const [t0, v0] = DIP[next - 1];
  const [t1, v1] = DIP[next];
  return v0 + (elapsed - t0) / (t1 - t0) * (v1 - v0);
}
var round = (value, digits) => Number(value.toFixed(digits));

// src/index.ts
function input(name) {
  const value = process.env[`INPUT_${name.toUpperCase()}`]?.trim();
  if (!value) throw new Error(`Missing input "${name}"`);
  return value;
}
try {
  const weeks = await fetchCalendar({
    username: input("username"),
    token: input("token"),
    url: process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql"
  });
  const output = input("output");
  await mkdir(output, { recursive: true });
  for (const [theme, palette] of Object.entries(PALETTES)) {
    const file = join(output, `hop-${theme}.svg`);
    await writeFile(file, renderSvg(weeks, palette));
    console.log(`Wrote ${file}`);
  }
} catch (error) {
  console.log(`::error::${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
