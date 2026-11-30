import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { TEXT, translate } from "./i18n.jsx";

test("hindi and kannada have every english text", () => {
  const keys = Object.keys(TEXT.en);
  expect(keys.filter((k) => !TEXT.hi[k])).toEqual([]);
  expect(keys.filter((k) => !TEXT.kn[k])).toEqual([]);
});

test('every t("key") used in the app exists', () => {
  const dir = new URL(".", import.meta.url);
  const files = [...readdirSync(dir).map((f) => f), ...readdirSync(new URL("pages", dir)).map((f) => `pages/${f}`)];
  const used = new Set();
  for (const file of files.filter((f) => f.endsWith(".jsx"))) {
    for (const match of readFileSync(new URL(file, dir), "utf8").matchAll(/\bt\("(\w+)"/g)) used.add(match[1]);
  }
  expect([...used].filter((k) => !(k in TEXT.en))).toEqual([]);
});

test("fills in names", () => {
  expect(translate("en", "todayFor", { name: "Ajji" })).toBe("Ajji's day");
  expect(translate("kn", "left", { n: "2" })).toBe("2 ಉಳಿದಿದೆ");
});
