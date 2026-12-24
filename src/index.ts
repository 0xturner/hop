import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchCalendar } from "./calendar.ts";
import { PALETTES, renderSvg } from "./svg.ts";

function input(name: string): string {
  const value = process.env[`INPUT_${name.toUpperCase()}`]?.trim();
  if (!value) throw new Error(`Missing input "${name}"`);
  return value;
}

try {
  const weeks = await fetchCalendar({
    username: input("username"),
    token: input("token"),
    url: process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql",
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
