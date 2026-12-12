import { readFileSync } from 'node:fs';

/**
 * The Unicode Character Database, for a test to compare with: the `@unicode/unicode-*` packages that
 * `package.json` pins, one for each version, and Unicode's own file of combining classes.
 */
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  readonly devDependencies: Readonly<Record<string, string>>;
};

/** The versions whose data is pinned, the oldest first. */
export const VERSIONS = Object.keys(manifest.devDependencies)
  .flatMap((name) => /^@unicode\/unicode-(\d+\.\d+)\.0$/u.exec(name)?.[1] ?? [])
  .sort((a, b) => Number(a) - Number(b));

export const NEWEST = VERSIONS.at(-1) ?? '';

/** This runtime's version, and whether its data is here. */
export const HOST = process.versions.unicode ?? '';
export const HOST_IS_KNOWN = VERSIONS.includes(HOST);

/** The default export of a module of `version`'s package. */
export async function load(version: string, path: string): Promise<unknown> {
  const module = (await import(`@unicode/unicode-${version}.0/${path}`)) as { default: unknown };
  return module.default;
}

/** The code points a property's file of `version` lists, as a question. */
export async function pointsOf(
  version: string,
  path: string,
): Promise<(codePoint: number) => boolean> {
  const points = new Uint8Array(0x110000);
  for (const codePoint of (await load(version, `${path}/code-points.mjs`)) as number[]) {
    points[codePoint] = 1;
  }
  return (codePoint) => points[codePoint] === 1;
}

/** Each code point's canonical combining class, which no later version changes once it is given. */
export function combiningClasses(): Uint8Array {
  const classes = new Uint8Array(0x110000);
  const file = new URL(`./data/DerivedCombiningClass-${NEWEST}.0.txt`, import.meta.url);
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*(\d+)/u.exec(line);
    if (match === null) continue;
    const from = Number.parseInt(match[1] ?? '', 16);
    const to = match[2] === undefined ? from : Number.parseInt(match[2], 16);
    classes.fill(Number(match[3]), from, to + 1);
  }
  return classes;
}

export const hex = (codePoint: number): string => `U+${codePoint.toString(16).toUpperCase()}`;

/** The code points `holds` is false of, at most twenty, each with what `saying` adds. */
export function failures(
  holds: (codePoint: number) => boolean,
  saying: (codePoint: number) => string = () => '',
): string[] {
  const found: string[] = [];
  for (let codePoint = 0; codePoint <= 0x10ffff && found.length < 20; codePoint++) {
    if (!holds(codePoint)) found.push(`${hex(codePoint)}${saying(codePoint)}`);
  }
  return found;
}
