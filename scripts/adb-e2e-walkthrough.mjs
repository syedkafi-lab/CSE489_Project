#!/usr/bin/env node
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const adb = "C:\\Users\\user\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe";
const shotDir = "d:\\489_project\\docs\\screenshots";
fs.mkdirSync(shotDir, { recursive: true });

function sh(args) {
  return execFileSync(adb, args, {
    encoding: "utf8",
    maxBuffer: 25 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function screencap(name) {
  const buf = execFileSync(adb, ["exec-out", "screencap", "-p"], {
    maxBuffer: 25 * 1024 * 1024,
  });
  const out = path.join(shotDir, name);
  fs.writeFileSync(out, buf);
  console.log("SHOT:", name, buf.length, "bytes");
}
function dumpUi() {
  sh(["shell", "uiautomator", "dump", "/sdcard/ui.xml"]);
  return sh(["shell", "cat", "/sdcard/ui.xml"]);
}
function findBounds(xml, matchStr) {
  const nodeRx = /<node\b[^>]*>/g;
  let tag;
  let partial = null;
  while ((tag = nodeRx.exec(xml)) !== null) {
    const raw = tag[0];
    const textMatch = /\btext="([^"]*)"/.exec(raw);
    const descMatch = /\bcontent-desc="([^"]*)"/.exec(raw);
    const boundsMatch = /\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(raw);
    if (!boundsMatch) continue;
    const text = textMatch ? textMatch[1] : "";
    const desc = descMatch ? descMatch[1] : "";
    const hit = {
      text: text || desc,
      cx: Math.round((Number(boundsMatch[1]) + Number(boundsMatch[3])) / 2),
      cy: Math.round((Number(boundsMatch[2]) + Number(boundsMatch[4])) / 2),
    };
    if (text === matchStr || desc === matchStr) {
      return hit;
    }
    if (!partial && (text.includes(matchStr) || desc.includes(matchStr))) {
      partial = hit;
    }
  }
  return partial;
}
function tapText(label, waitMs = 1300) {
  const xml = dumpUi();
  const hit = findBounds(xml, label);
  if (!hit) {
    console.log("MISS:", label);
    return false;
  }
  console.log("TAP:", label, "->", hit.cx, hit.cy, "(" + hit.text + ")");
  sh(["shell", "input", "tap", String(hit.cx), String(hit.cy)]);
  sleep(waitMs);
  return true;
}

try {
  // Clean cold start on portrait 1080x2400
  sh(["shell", "pm", "clear", "com.nexaops.saas"]);
  sh(["shell", "pm", "grant", "com.nexaops.saas", "android.permission.CAMERA"]);
  sh(["shell", "pm", "grant", "com.nexaops.saas", "android.permission.RECORD_AUDIO"]);
  sh(["shell", "wm", "size", "1080x2400"]);
  sh(["shell", "wm", "density", "420"]);
  sh(["shell", "am", "start", "-W", "-n", "com.nexaops.saas/.MainActivity"]);
  sleep(3000);

  // 1. Public Company Overview (Unauthenticated Root)
  screencap("01_company_overview_portrait.png");

  // Navigate to Dual-Tier Auth Screen
  tapText("Sign In", 1500);
  screencap("02_auth_dual_tier_portal.png");

  // 2. Demo Account #1: Admin (alex@admin.nexaops.ai)
  sh(["shell", "input", "swipe", "540", "1900", "540", "450", "300"]);
  sleep(800);
  tapText("alex@admin.nexaops.ai", 1200);
  sh(["shell", "input", "swipe", "540", "550", "540", "1850", "300"]);
  sleep(800);
  tapText("Verify OTP", 2200);
  screencap("03_admin_executive_dashboard.png");

  // Open Admin Multi-Scope Broadcast Composer
  tapText("Broadcast", 1300);
  screencap("04_admin_broadcast_composer.png");
  sh(["shell", "input", "keyevent", "4"]);
  sleep(900);

  // Adaptive Tablet Expanded Sweep (2560x1600 @ 320dpi -> Permanent NavigationDrawer)
  sh(["shell", "wm", "size", "2560x1600"]);
  sh(["shell", "wm", "density", "320"]);
  sleep(1600);
  screencap("05_admin_tablet_expanded.png");
  sh(["shell", "wm", "size", "1080x2400"]);
  sh(["shell", "wm", "density", "420"]);
  sleep(1400);

  // Sign out Admin
  tapText("Profile", 1200);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  tapText("Sign Out", 1500);

  // 3. Demo Account #2: HR Employee (marcus@nexaops.ai)
  tapText("Sign In", 1200);
  sh(["shell", "input", "swipe", "540", "1900", "540", "450", "300"]);
  sleep(700);
  tapText("marcus@nexaops.ai", 1000);
  sh(["shell", "input", "swipe", "540", "550", "540", "1850", "300"]);
  sleep(700);
  tapText("Sign In to Workspace", 2000);
  tapText("Hiring", 1400);
  screencap("06_hr_hiring_pipeline.png");

  // Sign out HR
  tapText("Profile", 1200);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  tapText("Sign Out", 1500);

  // 4. Demo Account #3: AI Research Employee (elena@nexaops.ai)
  tapText("Sign In", 1200);
  sh(["shell", "input", "swipe", "540", "1900", "540", "450", "300"]);
  sleep(700);
  tapText("elena@nexaops.ai", 1000);
  sh(["shell", "input", "swipe", "540", "550", "540", "1850", "300"]);
  sleep(700);
  tapText("Sign In to Workspace", 2000);
  screencap("07_ai_research_dashboard.png");

  // Sign out Elena
  tapText("Profile", 1200);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  sh(["shell", "input", "swipe", "540", "1950", "540", "350", "300"]);
  sleep(600);
  tapText("Sign Out", 1500);

  // 5. Demo Account #4: Selected Candidate (priya.nair@example.dev)
  tapText("Sign In", 1200);
  sh(["shell", "input", "swipe", "540", "1900", "540", "450", "300"]);
  sleep(700);
  tapText("priya.nair@example.dev", 1000);
  sh(["shell", "input", "swipe", "540", "550", "540", "1850", "300"]);
  sleep(700);
  tapText("Sign In to Workspace", 2000);
  screencap("08_priya_onboarding_profile.png");

  // 6. Fail-Closed Deep Link Test via ADB
  sh([
    "shell",
    "am",
    "start",
    "-W",
    "-a",
    "android.intent.action.VIEW",
    "-d",
    "nexaops://interview/room/room-forged99?token=invalid_forged_token_123456",
    "com.nexaops.saas",
  ]);
  sleep(1600);
  screencap("09_deeplink_fail_closed.png");
  console.log("ALL_ADB_JOURNEYS_COMPLETED");
} finally {
  sh(["shell", "wm", "size", "reset"]);
  sh(["shell", "wm", "density", "reset"]);
}
