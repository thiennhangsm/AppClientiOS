const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

test("Capacitor iOS project includes custom Face ID plugin, controller, privacy manifest, scheme, and bundle ID", () => {
  const pbx = fs.readFileSync(path.join(ROOT, "ios", "App", "App.xcodeproj", "project.pbxproj"), "utf8");
  const mainStoryboard = fs.readFileSync(path.join(ROOT, "ios", "App", "App", "Base.lproj", "Main.storyboard"), "utf8");
  const appVc = fs.readFileSync(path.join(ROOT, "ios", "App", "App", "AppViewController.swift"), "utf8");
  const biometricSwift = fs.readFileSync(path.join(ROOT, "ios", "App", "App", "BiometricPlugin.swift"), "utf8");
  const ocrSwift = fs.readFileSync(path.join(ROOT, "ios", "App", "App", "ImeiOcrPlugin.swift"), "utf8");
  const scheme = fs.readFileSync(
    path.join(ROOT, "ios", "App", "App.xcodeproj", "xcshareddata", "xcschemes", "App.xcscheme"),
    "utf8"
  );
  const workflow = fs.readFileSync(path.join(ROOT, ".github", "workflows", "build-ios-ipa.yml"), "utf8");

  assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = com\.iunlockteam\.service;/);
  assert.match(pbx, /BiometricPlugin\.swift in Sources/);
  assert.match(pbx, /AppViewController\.swift in Sources/);
  assert.match(pbx, /ImeiOcrPlugin\.swift in Sources/);
  assert.match(pbx, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(mainStoryboard, /customClass="AppViewController"/);
  assert.match(appVc, /bridge\?\.registerPluginInstance\(IUnlockBiometricPlugin\(\)\)/);
  assert.match(appVc, /bridge\?\.registerPluginInstance\(IUnlockImeiOcrPlugin\(\)\)/);
  assert.match(biometricSwift, /public let jsName = "IUnlockBiometric"/);
  assert.match(ocrSwift, /public let jsName = "IUnlockImeiOcr"/);
  assert.match(scheme, /BlueprintName = "App"/);
  assert.match(workflow, /xcodebuild/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
});

test("Result pill containment, Checking studio card, Settings scroll, and App Store compliance hardening", () => {
  const html = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "public", "css", "app.css"), "utf8");
  const appJs = fs.readFileSync(path.join(ROOT, "public", "js", "app.js"), "utf8");

  // Long service title wraps safely inside result pill without clipping across frame
  assert.match(html, /class="chip result-svc-chip" id="resultServicePill"/);
  assert.match(css, /\.chip\.result-svc-chip\s+\.chip-text/);
  assert.match(css, /-webkit-line-clamp:\s*2/);

  // Upgraded waiting/checking screen structure
  assert.match(html, /id="checkServiceName"/);
  assert.match(html, /id="checkElapsed"/);
  assert.match(html, /class="check-card"/);
  assert.match(css, /\.checking-stack/);

  // Settings pinned topbar + scroll container, sticky catalog tabs, full-bleed native iOS/iPad shell
  assert.match(html, /class="settings-scroll"/);
  assert.match(css, /html\.native-app #frame/);
  assert.match(css, /#histList,\s*\.settings-scroll/);

  // Guideline 5.1.1(v) in-app deletion without mailto, native export share sheet, and hidden PWA install inside .ipa
  assert.equal(html.includes("mailto:"), false);
  assert.equal(appJs.includes("mailto:"), false);
  assert.match(html, /id="confirmDeleteAccountBtn"/);
  assert.match(appJs, /async function shareOrDownloadBlob/);
  assert.match(appJs, /isNativeAppRuntime\(\)/);
});
