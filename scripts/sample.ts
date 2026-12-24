// Draws the README's example from made-up activity: node scripts/sample.ts
import { writeFile } from "node:fs/promises";
import type { Level, Week } from "../src/calendar.ts";
import { PALETTES, renderSvg } from "../src/svg.ts";

let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const onBreak = (week: number) => (week > 17 && week < 24) || week === 38 || week === 39;
const weeks: Week[] = Array.from({ length: 53 }, (_, week) => {
  const pace = onBreak(week) ? 0 : 0.5 + 0.45 * Math.sin(week / 3.5);
  return Array.from({ length: week === 52 ? 4 : 7 }, (_, weekday) => {
    const chance = pace * (weekday === 0 || weekday === 6 ? 0.35 : 1.1);
    const count = random() < chance ? Math.ceil(random() * 14 * pace) : 0;
    return { weekday, count, level: Math.min(4, Math.ceil(count / 3)) as Level };
  });
});

for (const [theme, palette] of Object.entries(PALETTES)) {
  await writeFile(`assets/hop-${theme}.svg`, renderSvg(weeks, palette));
}
