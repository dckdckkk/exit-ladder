import { describe, expect, it } from "vitest";
import { fromRawAmount, toRawAmount } from "../../units";

describe("raw units", () => {
  it("converts and rounds down", () => {
    expect(toRawAmount(1.5, 6)).toBe("1500000");
    expect(toRawAmount(0.1234569, 6)).toBe("123456");
    expect(toRawAmount(1_000_000_000, 9)).toBe("1000000000000000000");
    expect(toRawAmount(0, 6)).toBe("0");
    expect(toRawAmount(12, 0)).toBe("12");
  });
  it("converts back", () => {
    expect(fromRawAmount("1500000", 6)).toBe(1.5);
    expect(fromRawAmount("5", 6)).toBe(0.000005);
    expect(fromRawAmount("12", 0)).toBe(12);
  });
});
