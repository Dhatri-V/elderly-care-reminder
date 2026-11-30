import { expect, test } from "vitest";
import { parsePattern } from "./pattern.js";

test("valid patterns", () => {
  expect(parsePattern("1-0-1").amounts).toEqual([1, 0, 1]);
  expect(parsePattern("½-0-1").amounts).toEqual([0.5, 0, 1]);
  expect(parsePattern("0.5-0-1").amounts).toEqual([0.5, 0, 1]);
  expect(parsePattern("1½-1-0").amounts).toEqual([1.5, 1, 0]);
  expect(parsePattern("1 - 1 - 1").amounts).toEqual([1, 1, 1]);
});

test("invalid patterns", () => {
  for (const text of ["", "1-0", "1-0-1-1", "a-0-1", "0.3-0-1", "11-0-1", "1,0,1"]) {
    expect(parsePattern(text).error).toBeTruthy();
  }
  expect(parsePattern("0-0-0").error).toBe("patternZero");
});
