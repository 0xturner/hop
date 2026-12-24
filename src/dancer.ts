/** Joint angles are in degrees, relative to the parent joint. Limbs hang down at 0; negative swings forward. */
const JOINTS = [
  "nearThigh", "nearShin", "nearFoot",
  "farThigh", "farShin", "farFoot",
  "nearArm", "nearForearm", "nearHand",
  "farArm", "farForearm", "farHand",
  "torso", "head",
] as const;
type Joint = (typeof JOINTS)[number];

export type Pose = {
  angles: Record<Joint, number>;
  /** Offset of the hips from their resting place, HIP_HEIGHT above the floor. */
  hips: { x: number; y: number };
  /** Length of the pointing finger, from 0 to 1. */
  finger: number;
};

const THIGH = 12.5;
const SHIN = 12.5;
const HIP_HEIGHT = 25;
/** From the ankle, the toe is TOE ahead and the sole is SOLE below. */
const TOE = 6;
const SOLE = 3;
/** Just short of fully straight, where the knee angle stops being defined. */
const LEG_REACH = THIGH + SHIN - 0.05;

type Triple = [number, number, number];
type Foot = { ankleX: number; ankleHeight: number; pitch: number; knee: 1 | -1 };

const degrees = (radians: number) => (radians * 180) / Math.PI;

/** Bends the knee so the ankle lands on the target. `knee` is 1 for forward, -1 for back. */
function legAngles(foot: Foot, hips: Pose["hips"]): Triple {
  const dx = foot.ankleX - hips.x;
  const dy = HIP_HEIGHT - hips.y - foot.ankleHeight;
  const reach = Math.min(Math.hypot(dx, dy), LEG_REACH);
  const hipBend = Math.acos((THIGH ** 2 + reach ** 2 - SHIN ** 2) / (2 * THIGH * reach));
  const kneeBend = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - reach ** 2) / (2 * THIGH * SHIN));
  const thigh = degrees(-Math.atan2(dx, dy) - foot.knee * hipBend);
  const shin = degrees(foot.knee * kneeBend);
  return [thigh, shin, foot.pitch - thigh - shin];
}

function pose(parts: {
  hips: Pose["hips"];
  near: Foot;
  far: Foot;
  nearArm: Triple;
  farArm: Triple;
  torso?: number;
  head?: number;
  finger?: number;
}): Pose {
  const [nearThigh, nearShin, nearFoot] = legAngles(parts.near, parts.hips);
  const [farThigh, farShin, farFoot] = legAngles(parts.far, parts.hips);
  const [nearArm, nearForearm, nearHand] = parts.nearArm;
  const [farArm, farForearm, farHand] = parts.farArm;
  return {
    hips: parts.hips,
    finger: parts.finger ?? 1,
    angles: {
      nearThigh, nearShin, nearFoot, farThigh, farShin, farFoot,
      nearArm, nearForearm, nearHand, farArm, farForearm, farHand,
      torso: parts.torso ?? 0,
      head: parts.head ?? 0,
    },
  };
}

const flat = (ankleX: number, knee: Foot["knee"]): Foot => ({ ankleX, ankleHeight: SOLE, pitch: 0, knee });
const HAND_ON_HIP: Triple = [48, -105, 0];

export const POINT_UP = pose({
  hips: { x: -2.5, y: 0.2 },
  near: flat(9, 1),
  far: flat(-6, -1),
  nearArm: [-142, -6, 0],
  farArm: HAND_ON_HIP,
  torso: -7,
  head: -10,
});

export const POINT_DOWN = pose({
  hips: { x: 2.5, y: 0.2 },
  near: flat(7, 1),
  far: flat(-9, -1),
  nearArm: [28, 22, 0],
  farArm: HAND_ON_HIP,
  torso: 9,
  head: 8,
});

export const JUMP = pose({
  hips: { x: 0, y: -1.5 },
  near: { ankleX: 2, ankleHeight: SOLE, pitch: 30, knee: 1 },
  far: { ankleX: -2, ankleHeight: SOLE + 3, pitch: 35, knee: 1 },
  nearArm: [-30, -110, 0],
  farArm: [-20, -115, 0],
});

/** Eases from 0 to 1 as `value` goes from `start` to `end`. */
function ramp(value: number, start: number, end: number): number {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** Raises the heel by `pitch` while the toe stays on the floor, `x` ahead of the body's center. */
function onToe(x: number, pitch: number): Foot {
  const radians = (pitch * Math.PI) / 180;
  return {
    ankleX: x + TOE - (TOE * Math.cos(radians) - SOLE * Math.sin(radians)),
    ankleHeight: TOE * Math.sin(radians) + SOLE * Math.cos(radians),
    pitch,
    knee: 1,
  };
}

/** How high the hips can sit before this leg would lift its foot off the floor. */
const hipLimit = (foot: Foot) => foot.ankleHeight + Math.sqrt((LEG_REACH - 0.15) ** 2 - foot.ankleX ** 2);
const MOONWALK_HIP_LIMIT = 27.2;
const MOONWALK_LEAN = 5;
const STEPS_PER_WAVE = 3;

/**
 * One foot is planted on its toe with the knee bent while the other slides back on a straight
 * leg, then they swap. Neither toe leaves the floor. `step` counts slides and can be fractional.
 */
export function moonwalk(step: number, stride: number): Pose {
  const index = Math.floor(step + 1e-9);
  const progress = step - index;
  const front = 0.375 * stride;

  const plantedPitch = (28 + 18 * ramp(progress, 0, 0.25)) * (1 - ramp(progress, 0.7, 1));
  const planted = onToe(front - stride * (1 - progress), plantedPitch);
  const sliding = onToe(front - stride * progress, 28 * ramp(progress, 0.6, 1));
  const [near, far] = index % 2 ? [planted, sliding] : [sliding, planted];

  const wave = (step * 2 * Math.PI) / STEPS_PER_WAVE;
  return pose({
    hips: { x: 0, y: HIP_HEIGHT - Math.min(MOONWALK_HIP_LIMIT, hipLimit(planted), hipLimit(sliding)) },
    near,
    far,
    nearArm: wavingArm(-86, wave),
    farArm: wavingArm(-96, wave - 2.3),
    torso: MOONWALK_LEAN,
    head: -3 + 4 * Math.cos(2 * Math.PI * progress),
    finger: 0.2,
  });
}

/** An arm held out at `base` degrees, each part tilted by a wave that rolls out to the fingertips. */
function wavingArm(base: number, phase: number): Triple {
  const tilt = (distance: number, size: number) => size * Math.cos(distance * 0.12 - phase);
  const arm = tilt(5, 17);
  const forearm = tilt(14, 32);
  const hand = tilt(21, 44);
  return [base - MOONWALK_LEAN + arm, forearm - arm, hand - forearm];
}

/** The CSS transform for each animated part of the drawing, keyed by keyframes name. */
export function poseTransforms({ angles, hips, finger }: Pose): Record<string, string> {
  const transforms: Record<string, string> = {
    hips: `translate(${hips.x.toFixed(1)}px,${hips.y.toFixed(2)}px)`,
    finger: `scaleY(${finger})`,
  };
  for (const joint of JOINTS) transforms[joint] = `rotate(${Number(angles[joint].toFixed(1))}deg)`;
  return transforms;
}

const SUIT = "#f7f4ec";
const SUIT_SHADE = "#d6d0de";
const INK = "#332b4a";
const SKIN = "#f5bd86";
const HAIR = "#3a2316";
const OUTLINE = `stroke="${INK}" stroke-width=".9" stroke-linejoin="round"`;
const THIN_OUTLINE = `stroke="${INK}" stroke-width=".7"`;

/** Wraps `content` in a group that the keyframes called `name` move around `origin`. */
export const animated = (name: string, content: string, origin = "0 0") =>
  `<g class="a" style="animation-name:${name};transform-origin:${origin}">${content}</g>`;

/** Outlined along the sides, and across the bottom if `closed`, so no line crosses a joint. */
function segment(top: number, bottom: number, length: number, fill: string, closed: boolean): string {
  const outline = closed
    ? `M${top} 0L${bottom} ${length}H${-bottom}L${-top} 0`
    : `M${-top} 0L${-bottom} ${length}M${top} 0L${bottom} ${length}`;
  return (
    `<path d="M${-top} 0L${-bottom} ${length}H${bottom}L${top} 0Z" fill="${fill}"/>` +
    `<path d="${outline}" fill="none" ${OUTLINE}/>`
  );
}

function limb(options: {
  upper: Joint;
  lower: Joint;
  /** Half the width at the top, at the joint and at the cuff. */
  widths: Triple;
  lengths: [number, number];
  fill: string;
  end: string;
}): string {
  const { upper, lower, widths: [top, joint, cuff], lengths: [upperLength, lowerLength], fill, end } = options;
  const lowerPart =
    animated(lower, end + segment(joint, cuff, lowerLength, fill, true)) +
    `<circle r="${(joint - 0.42).toFixed(2)}" fill="${fill}"/>`;
  return animated(
    upper,
    `<circle r="${top}" fill="${fill}" ${OUTLINE}/>` +
      `<circle cy="${upperLength}" r="${joint}" fill="${fill}" ${OUTLINE}/>` +
      segment(top, joint, upperLength, fill, false) +
      `<g transform="translate(0 ${upperLength})">${lowerPart}</g>`,
  );
}

function leg(side: "near" | "far", x: number, fill: string): string {
  const shoe = `<path d="M-2.2 0H1.5Q3.5 .8 6.2 1.4 7 3 6 3H-2.4Z" fill="${INK}"/>`;
  return `<g transform="translate(${x} 0)">${limb({
    upper: `${side}Thigh`,
    lower: `${side}Shin`,
    widths: [2.9, 2.6, 4.1],
    lengths: [THIGH, SHIN + 0.1],
    fill,
    end: `<g transform="translate(0 ${SHIN})">${animated(`${side}Foot`, shoe)}</g>`,
  })}</g>`;
}

function arm(side: "near" | "far", x: number, fill: string): string {
  const finger = animated(
    "finger",
    `<path d="M0 11V17.5" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>` +
      `<path d="M0 10.5V17.3" stroke="${SKIN}" stroke-width="1.5" stroke-linecap="round"/>`,
    "0 10px",
  );
  const hand = `<ellipse cy="10.7" rx="1.9" ry="2.9" fill="${SKIN}" ${THIN_OUTLINE}/>`;
  return `<g transform="translate(${x} -15.5)">${limb({
    upper: `${side}Arm`,
    lower: `${side}Forearm`,
    widths: [2.3, 2.1, 2.4],
    lengths: [9, 8.8],
    fill,
    end: animated(`${side}Hand`, (side === "near" ? finger : "") + hand, "0 8.5px"),
  })}</g>`;
}

const HEAD =
  '<path d="M-1.8-2H1.8V2H-1.8Z" fill="#dc9d63"/>' +
  `<ellipse cx=".4" cy="-7" rx="5.4" ry="6.2" fill="${SKIN}" ${THIN_OUTLINE}/>` +
  `<path d="M-5.3-4.5C-7.5-9-6.5-15 0-15.2 5-15.6 8-13 6.2-9.8 4-11.5 1-11-1.5-10.5-2-8-3-7.5-3.3-5Z" fill="${HAIR}"/>` +
  `<circle cx="2" cy="-7.7" r=".85" fill="${HAIR}"/><circle cx="4.6" cy="-7.7" r=".75" fill="${HAIR}"/>` +
  `<path d="M3-4.9C1.5-5.7-.3-4.9-1-3.3 .5-2.7 2.2-3.1 3.2-4 4.2-3.2 5.5-3 6.3-3.7 5.9-5 4.4-5.7 3-4.9Z" fill="${HAIR}"/>`;

const JACKET =
  `<path d="M-4.2 1.5Q-5.5-8-5.3-15.5 0-19 5.3-15.5 5-8 4.2 1.5Z" fill="${SUIT}" ${OUTLINE}/>` +
  '<path d="M-1.8-17.3L1.8-8 4.6-16.8Z" fill="#d6336c"/>' +
  `<path d="M-1.8-17.3L-4-12.5 .9-11ZM4.6-16.8L5.4-12.3 2-11Z" fill="${SUIT}" ${THIN_OUTLINE}/>`;

/** The dancer facing right, with the floor at y = 0. */
export const DANCER = `<g transform="translate(0 ${-HIP_HEIGHT})">${animated(
  "hips",
  leg("far", -1.2, SUIT_SHADE) +
    animated("torso", arm("far", -2.5, SUIT_SHADE)) +
    leg("near", 1.2, SUIT) +
    animated("torso", `${JACKET}<g transform="translate(.5 -17)">${animated("head", HEAD)}</g>${arm("near", 3, SUIT)}`),
)}</g>`;
