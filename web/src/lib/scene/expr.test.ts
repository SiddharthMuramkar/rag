// The rules of the formula language, for formulas no published lesson happens to use. parity.test.ts covers the ones they do.

import { describe, expect, it } from "vitest";
import { evaluateFormula, FormulaError, type Scope } from "./expr";

const value = (formula: string, scope: Scope = {}) => evaluateFormula(formula, scope);

describe("a formula", () => {
  it.each([
    ["1+2*3", 7], ["(1+2)*3", 9], ["10-4-3", 3], ["16/4/2", 2], ["-2^2", -4], ["2^3^2", 512], ["2^-1", 0.5], ["25%", 0.25], ["200*5%", 10], [".5*10", 5], ["1.5e2", 150],
    ["1<2 and not 3<2", 1], ["0 or 2>1 and 0", 0], ["not 0 and 1", 1], ['"a"=="a"', 1], ['"a"!="b"', 1], ["1/0", 0], ["(-8)^0.5", 0],
    ["if(2>1,10,20)", 10], ['pick("b","a",1,"b",2)', 2], ['pick("z","a",1,9)', 9], ["sum(each(i,1,4,i*i))", 30], ["sum(each(i,1,2,sum(each(j,1,i,j))))", 4],
    ["max([1,7,3])", 7], ["min(4,2,8)", 2], ["at([5,6,7],1)", 6], ["round(2.5)", 3], ["pv(110,10%,1)", 100], ["ncdf(0)", 0.5],
  ])("%s gives %d", (formula, expected) => expect(value(formula)).toBeCloseTo(expected, 6));

  it("reads names from the picture and works out only the branch it needs", () => {
    expect(value("years*2", { years: 4 })).toBe(8);
    expect(value("if(years>3,years,missing)", { years: 4 })).toBe(4);
    expect(value("years<3 and missing", { years: 4 })).toBe(0);
  });

  it.each(["1+", "nothing+1", "2 2", "(1", "a.b", "", "each(i,1,100000,i)", 'pick("z","a",1)', "open(1)", '"a"+1'])("%s is refused", (formula) => {
    expect(() => value(formula)).toThrow(FormulaError);
  });
});
