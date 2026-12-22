import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { defaultLabels } from "../../src/ui/labels";
import { expect, test } from "./helpers";

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, "../..");

/** What an integrator would write. Each @ts-expect-error fails when the types are lost. */
const CONSUMER = `
import { connectFrame, init, type InitOptions, type WrongclickPayload } from "wrongclick";
const options: InitOptions = {
  endpoint: "/api/feedback",
  fields: [{ id: "a", label: "A", type: "text" }],
  beforeSend: (payload) => ({ ...payload, message: payload.message.trim() }),
};
init(options).openFor(document.body);
connectFrame({ parentOrigin: "https://a.test" }).destroy();
// @ts-expect-error
init({ endpoint: 5 });
// @ts-expect-error
export const payload: WrongclickPayload = 1;
`;

for (const [resolution, module] of [
  ["bundler", "esnext"],
  ["nodenext", "nodenext"],
] as const) {
  test(`section 9: the published types work with ${resolution} resolution`, async () => {
    // Inside the project, so that "wrongclick" resolves to this package itself.
    await mkdir(join(ROOT, "test-results"), { recursive: true });
    const folder = await mkdtemp(join(ROOT, "test-results/types-"));
    await writeFile(join(folder, "consumer.ts"), CONSUMER);
    const args = ["--noEmit", "--strict", "--skipLibCheck", "--ignoreConfig", "--target", "es2022"];
    args.push("--types", "", "--lib", "es2022,dom,dom.iterable", "--module", module);
    args.push("--moduleResolution", resolution, join(folder, "consumer.ts"));
    const result = await run(join(ROOT, "node_modules/.bin/tsc"), args).catch((error) => error);
    await rm(folder, { recursive: true });
    expect(result.stdout).toBe("");
  });
}

test("section 9 and 11: the package has the builds, source maps, schema and documents", async () => {
  const { stdout } = await run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: ROOT,
  });
  const result = JSON.parse(stdout);
  const [pack] = Array.isArray(result) ? result : Object.values(result);
  const files = (pack as { files: { path: string }[] }).files.map((file) => file.path);
  expect(files).toEqual(
    expect.arrayContaining([
      "LICENSE",
      "README.md",
      "dist/index.d.ts",
      "dist/wrongclick.js",
      "dist/wrongclick.js.map",
      "dist/wrongclick.min.js",
      "dist/wrongclick.min.js.map",
      "schema/payload.schema.json",
    ]),
  );
  expect(files.filter((file) => /^(src|test|demo|node_modules)\//.test(file))).toEqual([]);
  const { dependencies } = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
  expect(dependencies).toBeUndefined();
});

test("section 11: the README names every option, label, custom property and part", async () => {
  const readme = await readFile(join(ROOT, "README.md"), "utf8");
  const source = async (path: string) => readFile(join(ROOT, "src", path), "utf8");
  const optionNames = (text: string, interfaceName: string) => {
    const body = text.match(new RegExp(`interface ${interfaceName} \\{\\n(.*?)\\n\\}`, "s"))?.[1];
    return [...(body ?? "").matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1] as string);
  };
  const config = await source("config.ts");
  const options = [
    ...optionNames(config, "InitOptions"),
    ...optionNames(config, "TriggerOptions"),
    ...optionNames(config, "FrameOptions"),
    ...optionNames(await source("capture/options.ts"), "CaptureOptions"),
    ...optionNames(await source("connect-frame.ts"), "ConnectFrameOptions"),
    ...optionNames(await source("report-fields.ts"), "ReportField"),
  ];
  expect(options.length).toBeGreaterThan(35);
  const properties = [...(await source("ui/styles.ts")).matchAll(/var\((--wrongclick-[\w-]+)/g)];
  const ui = await Promise.all(
    ["form", "fields", "menu", "surface", "highlight", "dom"].map((name) =>
      source(`ui/${name}.ts`),
    ),
  );
  const parts = [...ui.join("\n").matchAll(/part: "([\w -]+)"/g)].flatMap((match) =>
    (match[1] as string).split(" "),
  );
  expect(properties.length).toBeGreaterThan(5);
  expect(parts.length).toBeGreaterThan(5);
  const names = [...options, ...Object.keys(defaultLabels), ...parts];
  names.push(...properties.map((match) => match[1] as string));
  expect(names.filter((name) => !readme.includes(`\`${name}\``))).toEqual([]);
});
