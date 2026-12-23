import { describe, expectTypeOf, it } from "vitest";
import type { Tx } from "./unit-of-work";

describe("Tx", () => {
  it("can't be faked with a plain object", () => {
    expectTypeOf<object>().not.toExtend<Tx>();
    expectTypeOf<{ query: () => void }>().not.toExtend<Tx>();
  });
});
