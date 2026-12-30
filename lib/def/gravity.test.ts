import test from "node:test";
import assert from "node:assert/strict";
import { apiTextToSgText, isDefProduct, sgTextToApiText, sgToApi } from "./gravity.ts";

test("the BOL's 1.1 and the usual 1.09 convert to API", () => {
  assert.equal(sgToApi(1.1), -2.86);
  assert.equal(sgToApi(1.09), -1.68);
  assert.equal(sgToApi(1.0), 10);
});
test("typed gravity becomes the stored API text; junk stays empty", () => {
  assert.equal(sgTextToApiText("1.09"), "-1.68");
  assert.equal(sgTextToApiText("1."), "10");
  assert.equal(sgTextToApiText(""), null);
  assert.equal(sgTextToApiText("."), null);
  assert.equal(sgTextToApiText("9"), null);
});
test("stored API shows as a gravity", () => {
  assert.equal(apiTextToSgText("-1.7"), "1.090");
  assert.equal(apiTextToSgText(""), "");
});
test("only DEF is DEF", () => {
  assert.equal(isDefProduct({ product_name: "Diesel Exhaust Fluid (DEF)", button_code: "DEF" }), true);
  assert.equal(isDefProduct({ product_name: "Urea Solution 40%", button_code: "U40" }), true);
  assert.equal(isDefProduct({ product_name: "ULSD Diesel #2", button_code: "D2" }), false);
  assert.equal(isDefProduct({ product_name: "Undefined blend" }), false);
});
