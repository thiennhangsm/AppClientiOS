const test = require("node:test");
const assert = require("node:assert/strict");
const Scanner = require("../public/js/scanner");
const ApiClient = require("../public/js/api-client");

test("Scanner extracts Luhn-valid IMEI, IMEI2, and Serial from *#06# OCR text", () => {
  const ocrSample = `
    SETTINGS
    Device Info
    IMEI 35 432943 557402 0
    IMEI2: 353551774800341
    Serial Number: C02Z91ABCD12
    WARRANTY AVAILABLE
  `;
  const candidates = Scanner.extractCandidatesFromText(ocrSample, { preferKind: "imei", source: "OCR" });
  const values = candidates.map((c) => c.value);

  assert.ok(values.includes("354329435574020"), "Should extract spaced IMEI 1");
  assert.ok(values.includes("353551774800341"), "Should extract IMEI 2");
  assert.ok(values.includes("C02Z91ABCD12"), "Should extract tagged Serial");
  assert.equal(values.includes("SETTINGS"), false, "Should ignore UI words");
  assert.equal(values.includes("WARRANTY"), false, "Should ignore non-serial words");
  assert.equal(candidates[0].kind, "imei");
});

test("Scanner repairs common OCR character confusions strictly when Luhn checksum passes", () => {
  // '354329435574020' with OCR confusions O->0, S->5, I->1, B->8
  const recovered = Scanner.repairOcrImeiToken("3S432943SS74O20");
  assert.equal(recovered, "354329435574020");

  // Wrong Luhn check digit after OCR mapping must be rejected
  assert.equal(Scanner.repairOcrImeiToken("3S432943SS74O29"), "");
});

test("Scanner prioritizes Serial over IMEI when service prefers serial", () => {
  const sample = "IMEI: 354329435574020\nS/N: F2L99123ABCD";
  const cands = Scanner.extractCandidatesFromText(sample, { preferKind: "serial", source: "OCR" });
  assert.equal(cands[0].kind, "serial");
  assert.equal(cands[0].value, "F2L99123ABCD");
});

test("ApiClient.normalizeBase locks strictly to https://iunlockteam.com", () => {
  assert.equal(ApiClient.normalizeBase("http://localhost/mycode-base/iunlockteam"), "https://iunlockteam.com");
  assert.equal(ApiClient.normalizeBase("http://127.0.0.1/mycode-base/iunlockteam"), "https://iunlockteam.com");
  assert.equal(ApiClient.normalizeBase("https://evil.test"), "https://iunlockteam.com");
  assert.equal(ApiClient.normalizeBase("https://iunlockteam.com/api"), "https://iunlockteam.com");
});
