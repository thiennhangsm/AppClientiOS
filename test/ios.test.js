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
  const scheme = fs.readFileSync(
    path.join(ROOT, "ios", "App", "App.xcodeproj", "xcshareddata", "xcschemes", "App.xcscheme"),
    "utf8"
  );
  const workflow = fs.readFileSync(path.join(ROOT, ".github", "workflows", "build-ios-ipa.yml"), "utf8");

  assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = com\.iunlockteam\.service;/);
  assert.match(pbx, /BiometricPlugin\.swift in Sources/);
  assert.match(pbx, /AppViewController\.swift in Sources/);
  assert.match(pbx, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(mainStoryboard, /customClass="AppViewController"/);
  assert.match(appVc, /bridge\?\.registerPluginInstance\(IUnlockBiometricPlugin\(\)\)/);
  assert.match(biometricSwift, /public let jsName = "IUnlockBiometric"/);
  assert.match(scheme, /BlueprintName = "App"/);
  assert.match(workflow, /xcodebuild/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
});
