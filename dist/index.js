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

// src/graph.ts
var PITCH = 16;
var CELL = 12;
var MARGIN = 8;
var HEADROOM = 84;
var cellX = (week) => MARGIN + week * PITCH;
var cellY = (weekday) => HEADROOM + weekday * PITCH;
var graphWidth = (weeks) => 2 * MARGIN + weeks * PITCH - (PITCH - CELL);
var weekTotals = (weeks) => weeks.map((days) => days.reduce((sum, day) => sum + day.count, 0));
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

// src/path.ts
var BALL_RADIUS = 5;
var GRAVITY = 1050;
var START = 0.5;
var MAX_LIFT = 72;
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
  const totals = weekTotals(weeks);
  const active = totals.filter((total) => total > 0).sort((a, b) => a - b);
  const busy = active[Math.floor(active.length * 0.9)] ?? 1;
  return totals.map((total) => Math.min(1, Math.sqrt(total / busy)));
}

// src/ball.ts
var HOLD = 2.5;
var FADE = 0.6;
var FILL_STEP = 0.04;
var RISING = "cubic-bezier(.33,.67,.67,1)";
var FALLING = "cubic-bezier(.33,0,.67,.33)";
function renderBall(weeks, palette) {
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

// src/dancer.ts
var JOINTS = [
  "nearThigh",
  "nearShin",
  "nearFoot",
  "farThigh",
  "farShin",
  "farFoot",
  "nearArm",
  "nearForearm",
  "nearHand",
  "farArm",
  "farForearm",
  "farHand",
  "torso",
  "head"
];
var THIGH = 12.5;
var SHIN = 12.5;
var HIP_HEIGHT = 25;
var TOE = 6;
var SOLE = 3;
var LEG_REACH = THIGH + SHIN - 0.05;
var degrees = (radians) => radians * 180 / Math.PI;
function legAngles(foot, hips) {
  const dx = foot.ankleX - hips.x;
  const dy = HIP_HEIGHT - hips.y - foot.ankleHeight;
  const reach = Math.min(Math.hypot(dx, dy), LEG_REACH);
  const hipBend = Math.acos((THIGH ** 2 + reach ** 2 - SHIN ** 2) / (2 * THIGH * reach));
  const kneeBend = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - reach ** 2) / (2 * THIGH * SHIN));
  const thigh = degrees(-Math.atan2(dx, dy) - foot.knee * hipBend);
  const shin = degrees(foot.knee * kneeBend);
  return [thigh, shin, foot.pitch - thigh - shin];
}
function pose(parts) {
  const [nearThigh, nearShin, nearFoot] = legAngles(parts.near, parts.hips);
  const [farThigh, farShin, farFoot] = legAngles(parts.far, parts.hips);
  const [nearArm, nearForearm, nearHand] = parts.nearArm;
  const [farArm, farForearm, farHand] = parts.farArm;
  return {
    hips: parts.hips,
    finger: parts.finger ?? 1,
    angles: {
      nearThigh,
      nearShin,
      nearFoot,
      farThigh,
      farShin,
      farFoot,
      nearArm,
      nearForearm,
      nearHand,
      farArm,
      farForearm,
      farHand,
      torso: parts.torso ?? 0,
      head: parts.head ?? 0
    }
  };
}
var flat = (ankleX, knee) => ({ ankleX, ankleHeight: SOLE, pitch: 0, knee });
var HAND_ON_HIP = [48, -105, 0];
var POINT_UP = pose({
  hips: { x: -2.5, y: 0.2 },
  near: flat(9, 1),
  far: flat(-6, -1),
  nearArm: [-142, -6, 0],
  farArm: HAND_ON_HIP,
  torso: -7,
  head: -10
});
var POINT_DOWN = pose({
  hips: { x: 2.5, y: 0.2 },
  near: flat(7, 1),
  far: flat(-9, -1),
  nearArm: [28, 22, 0],
  farArm: HAND_ON_HIP,
  torso: 9,
  head: 8
});
var JUMP = pose({
  hips: { x: 0, y: -1.5 },
  near: { ankleX: 2, ankleHeight: SOLE, pitch: 30, knee: 1 },
  far: { ankleX: -2, ankleHeight: SOLE + 3, pitch: 35, knee: 1 },
  nearArm: [-30, -110, 0],
  farArm: [-20, -115, 0]
});
function ramp(value, start, end) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
function onToe(x, pitch) {
  const radians = pitch * Math.PI / 180;
  return {
    ankleX: x + TOE - (TOE * Math.cos(radians) - SOLE * Math.sin(radians)),
    ankleHeight: TOE * Math.sin(radians) + SOLE * Math.cos(radians),
    pitch,
    knee: 1
  };
}
var hipLimit = (foot) => foot.ankleHeight + Math.sqrt((LEG_REACH - 0.15) ** 2 - foot.ankleX ** 2);
var MOONWALK_HIP_LIMIT = 27.2;
var MOONWALK_LEAN = 5;
var STEPS_PER_WAVE = 3;
function moonwalk(step, stride) {
  const index = Math.floor(step + 1e-9);
  const progress = step - index;
  const front = 0.375 * stride;
  const plantedPitch = (28 + 18 * ramp(progress, 0, 0.25)) * (1 - ramp(progress, 0.7, 1));
  const planted = onToe(front - stride * (1 - progress), plantedPitch);
  const sliding = onToe(front - stride * progress, 28 * ramp(progress, 0.6, 1));
  const [near, far] = index % 2 ? [planted, sliding] : [sliding, planted];
  const wave = step * 2 * Math.PI / STEPS_PER_WAVE;
  return pose({
    hips: { x: 0, y: HIP_HEIGHT - Math.min(MOONWALK_HIP_LIMIT, hipLimit(planted), hipLimit(sliding)) },
    near,
    far,
    nearArm: wavingArm(-86, wave),
    farArm: wavingArm(-96, wave - 2.3),
    torso: MOONWALK_LEAN,
    head: -3 + 4 * Math.cos(2 * Math.PI * progress),
    finger: 0.2
  });
}
function wavingArm(base, phase) {
  const tilt = (distance, size) => size * Math.cos(distance * 0.12 - phase);
  const arm2 = tilt(5, 17);
  const forearm = tilt(14, 32);
  const hand = tilt(21, 44);
  return [base - MOONWALK_LEAN + arm2, forearm - arm2, hand - forearm];
}
function poseTransforms({ angles, hips, finger }) {
  const transforms = {
    hips: `translate(${hips.x.toFixed(1)}px,${hips.y.toFixed(2)}px)`,
    finger: `scaleY(${finger})`
  };
  for (const joint of JOINTS) transforms[joint] = `rotate(${Number(angles[joint].toFixed(1))}deg)`;
  return transforms;
}
var SUIT = "#f7f4ec";
var SUIT_SHADE = "#d6d0de";
var INK = "#332b4a";
var SKIN = "#f5bd86";
var HAIR = "#3a2316";
var OUTLINE = `stroke="${INK}" stroke-width=".9" stroke-linejoin="round"`;
var THIN_OUTLINE = `stroke="${INK}" stroke-width=".7"`;
var animated = (name, content, origin = "0 0") => `<g class="a" style="animation-name:${name};transform-origin:${origin}">${content}</g>`;
function segment(top, bottom, length, fill, closed) {
  const outline = closed ? `M${top} 0L${bottom} ${length}H${-bottom}L${-top} 0` : `M${-top} 0L${-bottom} ${length}M${top} 0L${bottom} ${length}`;
  return `<path d="M${-top} 0L${-bottom} ${length}H${bottom}L${top} 0Z" fill="${fill}"/><path d="${outline}" fill="none" ${OUTLINE}/>`;
}
function limb(options) {
  const { upper, lower, widths: [top, joint, cuff], lengths: [upperLength, lowerLength], fill, end } = options;
  const lowerPart = animated(lower, end + segment(joint, cuff, lowerLength, fill, true)) + `<circle r="${(joint - 0.42).toFixed(2)}" fill="${fill}"/>`;
  return animated(
    upper,
    `<circle r="${top}" fill="${fill}" ${OUTLINE}/><circle cy="${upperLength}" r="${joint}" fill="${fill}" ${OUTLINE}/>` + segment(top, joint, upperLength, fill, false) + `<g transform="translate(0 ${upperLength})">${lowerPart}</g>`
  );
}
function leg(side, x, fill) {
  const shoe = `<path d="M-2.2 0H1.5Q3.5 .8 6.2 1.4 7 3 6 3H-2.4Z" fill="${INK}"/>`;
  return `<g transform="translate(${x} 0)">${limb({
    upper: `${side}Thigh`,
    lower: `${side}Shin`,
    widths: [2.9, 2.6, 4.1],
    lengths: [THIGH, SHIN + 0.1],
    fill,
    end: `<g transform="translate(0 ${SHIN})">${animated(`${side}Foot`, shoe)}</g>`
  })}</g>`;
}
function arm(side, x, fill) {
  const finger = animated(
    "finger",
    `<path d="M0 11V17.5" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M0 10.5V17.3" stroke="${SKIN}" stroke-width="1.5" stroke-linecap="round"/>`,
    "0 10px"
  );
  const hand = `<ellipse cy="10.7" rx="1.9" ry="2.9" fill="${SKIN}" ${THIN_OUTLINE}/>`;
  return `<g transform="translate(${x} -15.5)">${limb({
    upper: `${side}Arm`,
    lower: `${side}Forearm`,
    widths: [2.3, 2.1, 2.4],
    lengths: [9, 8.8],
    fill,
    end: animated(`${side}Hand`, (side === "near" ? finger : "") + hand, "0 8.5px")
  })}</g>`;
}
var HEAD = `<path d="M-1.8-2H1.8V2H-1.8Z" fill="#dc9d63"/><ellipse cx=".4" cy="-7" rx="5.4" ry="6.2" fill="${SKIN}" ${THIN_OUTLINE}/><path d="M-5.3-4.5C-7.5-9-6.5-15 0-15.2 5-15.6 8-13 6.2-9.8 4-11.5 1-11-1.5-10.5-2-8-3-7.5-3.3-5Z" fill="${HAIR}"/><circle cx="2" cy="-7.7" r=".85" fill="${HAIR}"/><circle cx="4.6" cy="-7.7" r=".75" fill="${HAIR}"/><path d="M3-4.9C1.5-5.7-.3-4.9-1-3.3 .5-2.7 2.2-3.1 3.2-4 4.2-3.2 5.5-3 6.3-3.7 5.9-5 4.4-5.7 3-4.9Z" fill="${HAIR}"/>`;
var JACKET = `<path d="M-4.2 1.5Q-5.5-8-5.3-15.5 0-19 5.3-15.5 5-8 4.2 1.5Z" fill="${SUIT}" ${OUTLINE}/><path d="M-1.8-17.3L1.8-8 4.6-16.8Z" fill="#d6336c"/><path d="M-1.8-17.3L-4-12.5 .9-11ZM4.6-16.8L5.4-12.3 2-11Z" fill="${SUIT}" ${THIN_OUTLINE}/>`;
var DANCER = `<g transform="translate(0 ${-HIP_HEIGHT})">${animated(
  "hips",
  leg("far", -1.2, SUIT_SHADE) + animated("torso", arm("far", -2.5, SUIT_SHADE)) + leg("near", 1.2, SUIT) + animated("torso", `${JACKET}<g transform="translate(.5 -17)">${animated("head", HEAD)}</g>${arm("near", 3, SUIT)}`)
)}</g>`;

// src/disco.ts
var START2 = 0.3;
var HOLD2 = 2.6;
var FADE2 = 0.7;
var STRIDE = 24;
var STEP = 0.58;
var STEP_SAMPLES = [0, 0.06, 0.12, 0.18, 0.25, 0.37, 0.5, 0.6, 0.7, 0.77, 0.85, 0.92];
var BEAT = 0.42;
var POINTS = 3;
var MAX_STOPS = 5;
var STOP_SPACING = 7;
var FLOOR_REACH = 6;
var EASE = "ease-in-out";
var RISING2 = "cubic-bezier(.33,.67,.67,1)";
var FALLING2 = "cubic-bezier(.33,0,.67,.33)";
function pickStops(weeks) {
  const totals = weekTotals(weeks);
  const stops = [];
  const busiest = [...totals.keys()].sort((a, b) => totals[b] - totals[a]);
  for (const week of busiest) {
    if (stops.length === MAX_STOPS || totals[week] === 0) break;
    const nearEdge = week < 3 || week > weeks.length - 4;
    if (!nearEdge && stops.every((stop) => Math.abs(stop - week) >= STOP_SPACING)) stops.push(week);
  }
  return stops.sort((a, b) => a - b);
}
function planRoutine(weeks) {
  const center = (week2) => cellX(week2) + CELL / 2;
  let week = -2;
  let time = START2;
  let step = 0;
  const routine = {
    poses: [],
    x: [{ time: 0, value: center(week) }],
    facing: [{ time: 0, value: -1 }],
    jump: [{ time: 0, value: 0 }],
    arrivals: [],
    stops: [],
    end: 0
  };
  const { poses, x, facing, jump, arrivals } = routine;
  const moonwalkTo = (target) => {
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
      arrivals[passed] = time + (passed - week) / (target - week) * duration;
    }
    step += steps;
    time += duration;
    week = target;
    x.push({ time, value: center(week) });
  };
  const holdPose = (value, from, to) => poses.push({ time: from, value, easing: EASE }, { time: to, value, easing: EASE });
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
  const jumpSpin = (start) => {
    poses.push(
      { time: start + 0.1, value: POINT_DOWN, easing: EASE },
      { time: start + 0.22, value: JUMP },
      { time: start + 0.6, value: JUMP }
    );
    jump.push(
      { time: start + 0.1, value: 0, easing: RISING2 },
      { time: start + 0.37, value: -11, easing: FALLING2 },
      { time: start + 0.64, value: 0 }
    );
    facing.push(
      { time: start + 0.12, value: 1 },
      { time: start + 0.25, value: -1 },
      { time: start + 0.38, value: 1 },
      { time: start + 0.52, value: -1 }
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
function renderDisco(weeks, palette) {
  const { poses, x, facing, jump, arrivals, stops, end } = planRoutine(weeks);
  const duration = Number((end + HOLD2).toFixed(2));
  const at = (time) => `${Number((time / duration * 100).toFixed(2))}%`;
  const keyframes = [
    track("x", x, (value) => `translateX(${value}px)`, at),
    track("facing", facing, (value) => `scaleX(${value})`, at),
    track("jump", jump, (value) => `translateY(${value}px)`, at),
    ...poseTracks(poses, at)
  ];
  const cells = weeks.flatMap((days, week) => {
    const arrival = arrivals[week];
    if (days.some((day) => day.level > 0)) {
      keyframes.push(
        `@keyframes w${week}{0%,${at(arrival - 0.08)}{opacity:0}${at(arrival + 0.05)},${at(duration - FADE2)}{opacity:1}100%{opacity:0}}`
      );
    }
    return days.map(({ weekday, level }) => {
      const empty = cell(week, weekday, 0);
      return level === 0 ? empty : empty + cell(week, weekday, level, `w${week}`);
    });
  });
  const floor = stops.flatMap(
    ({ week, start, end: end2 }, index) => [0, 1].map((half) => {
      const beats = Array.from({ length: 2 * POINTS }, (_, beat) => {
        const from = start + beat * BEAT;
        return `${at(from + 0.04)},${at(from + BEAT - 0.04)}{opacity:${beat % 2 === half ? 1 : 0}}`;
      });
      const name = `p${index}-${half}`;
      keyframes.push(
        `@keyframes ${name}{0%,${at(start - 0.02)}{opacity:0}${beats.join("")}${at(end2 + 0.1)},100%{opacity:0}}`
      );
      const lit = weeks.flatMap(
        (days, column) => Math.abs(column - week) > FLOOR_REACH ? [] : days.filter((day) => (column + day.weekday) % 2 === half).map((day) => cell(column, day.weekday, brighter(day.level)))
      );
      return `<g class="a p" style="animation-name:${name}">${lit.join("")}</g>`;
    })
  );
  const width = graphWidth(weeks.length);
  const height = HEADROOM + 7 * PITCH + 4;
  const style = [
    ...Object.entries(palette.levels).map(([level, color]) => `.l${level}{fill:${color}}`),
    `.a{animation:${duration}s linear infinite both}`,
    ...keyframes,
    "@media(prefers-reduced-motion:reduce){.a{animation:none}.p,.d{display:none}}"
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    "<title>A disco dancer moonwalking across a year of GitHub contributions</title>",
    `<style>${style}</style>`,
    ...cells,
    ...floor,
    `<g class="d" transform="translate(0 ${HEADROOM})">${animated("x", animated("jump", animated("facing", DANCER)))}</g>`,
    "</svg>\n"
  ].join("");
}
var brighter = (level) => level === 0 ? 1 : Math.min(4, level + 2);
function cell(week, weekday, level, animation) {
  const box = `x="${cellX(week)}" y="${cellY(weekday)}" width="${CELL}" height="${CELL}" rx="2"`;
  return animation ? `<rect ${box} class="l${level} a" style="animation-name:${animation}"/>` : `<rect ${box} class="l${level}"/>`;
}
function poseTracks(poses, at) {
  const frames = poses.map(({ time, value, easing }) => ({ time, easing, value: poseTransforms(value) }));
  return Object.keys(frames[0].value).map(
    (part) => track(part, frames.map((frame) => ({ ...frame, value: frame.value[part] })), (value) => value, at)
  );
}
function track(name, keys, transform, at) {
  const steps = keys.map(({ time, value, easing }) => ({ at: at(time), easing, transform: transform(value) }));
  const first = steps[0].transform;
  const last = steps.at(-1).transform;
  const body = steps.filter((step, i) => {
    const held = steps[i - 1]?.transform === step.transform && steps[i + 1]?.transform === step.transform;
    return step.at !== "0%" && !held;
  }).map((step) => {
    const timing = step.easing ? `;animation-timing-function:${step.easing}` : "";
    return `${step.at}{transform:${step.transform}${timing}}`;
  });
  return `@keyframes ${name}{0%{transform:${first}}${body.join("")}100%{transform:${last}}}`;
}

// src/styles.ts
var STYLES = {
  ball: renderBall,
  disco: renderDisco
};

// src/index.ts
function input(name) {
  const value = process.env[`INPUT_${name.toUpperCase()}`]?.trim();
  if (!value) throw new Error(`Missing input "${name}"`);
  return value;
}
try {
  const style = input("style");
  const render = STYLES[style];
  if (!render) {
    throw new Error(`Unknown style "${style}". Use one of: ${Object.keys(STYLES).join(", ")}`);
  }
  const weeks = await fetchCalendar({
    username: input("username"),
    token: input("token"),
    url: process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql"
  });
  const output = input("output");
  await mkdir(output, { recursive: true });
  for (const [theme, palette] of Object.entries(PALETTES)) {
    const file = join(output, `hop-${theme}.svg`);
    await writeFile(file, render(weeks, palette));
    console.log(`Wrote ${file}`);
  }
} catch (error) {
  console.log(`::error::${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
