import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import type { Level, Week } from "../src/calendar.ts";
import { moonwalk } from "../src/dancer.ts";
import { pickStops, planRoutine } from "../src/disco.ts";
import { PALETTES } from "../src/graph.ts";
import { BALL_RADIUS, planPath } from "../src/path.ts";
import { STYLES } from "../src/styles.ts";

const week = (count: number, weekday = 1): Week =>
  Array.from({ length: 7 }, (_, day) => {
    const active = day === weekday && count > 0;
    return { weekday: day, count: active ? count : 0, level: (active ? 2 : 0) as Level };
  });
const year = (...counts: number[]) => counts.map((count) => week(count));
const height = (hop: { from: { y: number }; apex: number }) => hop.from.y - hop.apex;

test("lands once in each active week, in order", () => {
  const { landings } = planPath(year(3, 0, 5, 1, 0, 0, 2));
  assert.deepEqual(landings.map((l) => l.week), [0, 2, 3, 6]);
  assert.ok(landings.every((l, i) => i === 0 || l.time > landings[i - 1]!.time));
});

test("a busier week launches the ball higher", () => {
  const { hops } = planPath(year(1, 20, 1));
  assert.ok(height(hops[2]!) > height(hops[1]!));
});

test("a longer break makes a higher, longer leap", () => {
  const short = planPath(year(5, 0, 5)).hops[1]!;
  const long = planPath(year(5, 0, 0, 0, 5)).hops[1]!;
  assert.ok(height(long) > height(short));
  assert.ok(long.rise + long.fall > short.rise + short.fall);
});

test("the ball never leaves the top of the image", () => {
  const top = [week(50, 0), ...Array.from({ length: 51 }, () => week(0)), week(50, 0)];
  for (const hop of planPath(top).hops) assert.ok(hop.apex >= BALL_RADIUS);
});

test("one huge week does not flatten the others", () => {
  const typical = [8, 9, 10, 8, 9, 10, 8, 9, 10, 8, 9, 10];
  const { landings } = planPath(year(...typical, 5000));
  assert.ok(landings[0]!.strength > 0.8);
});

test("an empty year is one leap for the ball", () => {
  const empty = Array.from({ length: 53 }, () => week(0));
  assert.equal(planPath(empty).hops.length, 1);
});

test("the dancer stops at the busiest weeks, spread out and in order", () => {
  const counts = Array.from({ length: 53 }, () => 1);
  for (const busy of [10, 11, 30, 45]) counts[busy] = 50 + busy;
  const stops = pickStops(year(...counts));
  for (const busy of [11, 30, 45]) assert.ok(stops.includes(busy));
  assert.ok(stops.every((stop, i) => i === 0 || stop - stops[i - 1]! >= 7));
});

test("the dancer reaches every week in order, and finishes after the last", () => {
  const { arrivals, end } = planRoutine(year(...Array.from({ length: 53 }, (_, i) => i % 9)));
  assert.equal(arrivals.length, 53);
  assert.ok(arrivals.every((time, i) => i === 0 || time > arrivals[i - 1]!));
  assert.ok(end > arrivals.at(-1)!);
});

test("feet stay on the floor through the moonwalk, one leg straight and one bent", () => {
  const drop = (length: number, degrees: number) => length * Math.cos((degrees * Math.PI) / 180);
  for (let step = 0; step < 4; step += 0.05) {
    const { angles, hips } = moonwalk(step, 24);
    for (const side of ["near", "far"] as const) {
      const thigh = angles[`${side}Thigh`];
      const shin = thigh + angles[`${side}Shin`];
      const pitch = ((shin + angles[`${side}Foot`]) * Math.PI) / 180;
      const ankle = -25 + hips.y + drop(12.5, thigh) + drop(12.5, shin);
      const sole = ankle + 6 * Math.sin(pitch) + 3 * Math.cos(pitch);
      assert.ok(Math.abs(sole) < 0.1, `sole at ${sole} on step ${step}`);
    }
  }
  const { angles } = moonwalk(0.4, 24);
  assert.ok(Math.min(angles.nearShin, angles.farShin) < 30);
  assert.ok(Math.max(angles.nearShin, angles.farShin) > 40);
});

for (const [style, render] of Object.entries(STYLES)) {
  test(`${style} renders empty, short and full years`, () => {
    for (const weeks of [0, 1, 5, 53, 54]) {
      for (const count of [0, 7]) {
        const svg = render(Array.from({ length: weeks }, () => week(count)), PALETTES.light);
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
      }
    }
  });

  test(`${style} draws only the days that exist in a partial week`, () => {
    const svg = render([week(3), week(3).slice(0, 2)], PALETTES.light);
    assert.equal(svg.match(/class="l0"/g)?.length, 9);
  });
}

async function runAction(body: unknown, { status = 200, style = "ball" } = {}) {
  const server = createServer((_, response) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const output = await mkdtemp(join(tmpdir(), "hop-"));
  const { port } = server.address() as AddressInfo;
  try {
    const run = await promisify(execFile)("node", ["dist/index.js"], {
      env: {
        PATH: process.env.PATH,
        GITHUB_GRAPHQL_URL: `http://127.0.0.1:${port}`,
        INPUT_USERNAME: "octocat",
        INPUT_STYLE: style,
        INPUT_TOKEN: "test",
        INPUT_OUTPUT: output,
      },
    }).then(
      ({ stdout }) => ({ code: 0, stdout }),
      (error) => ({ code: error.code as number, stdout: error.stdout as string }),
    );
    return { ...run, output };
  } finally {
    server.close();
  }
}

test("the built action writes a light and a dark SVG in the chosen style", async () => {
  const contributionDays = [
    { weekday: 0, contributionCount: 0, contributionLevel: "NONE" },
    { weekday: 1, contributionCount: 4, contributionLevel: "FOURTH_QUARTILE" },
  ];
  const calendar = {
    data: { user: { contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays }] } } } },
  };
  for (const [style, title] of [["ball", /A ball hopping/], ["disco", /A disco dancer/]] as const) {
    const { code, output } = await runAction(calendar, { style });
    assert.equal(code, 0);
    const light = await readFile(join(output, "hop-light.svg"), "utf8");
    assert.match(light, /#216e39/);
    assert.match(light, title);
    assert.match(await readFile(join(output, "hop-dark.svg"), "utf8"), /#39d353/);
  }
});

test("the built action fails with a clear message", async () => {
  const missing = await runAction({ data: { user: null } });
  assert.equal(missing.code, 1);
  assert.match(missing.stdout, /::error::GitHub user "octocat" was not found/);
  const denied = await runAction({}, { status: 401 });
  assert.equal(denied.code, 1);
  assert.match(denied.stdout, /::error::GitHub API answered 401/);
  const unknown = await runAction({}, { style: "polka" });
  assert.equal(unknown.code, 1);
  assert.match(unknown.stdout, /::error::Unknown style "polka". Use one of: ball, disco/);
});
