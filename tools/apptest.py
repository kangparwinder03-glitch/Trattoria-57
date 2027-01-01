# Tests the Trattoria 57 Android app on an emulator (run by .github/workflows/app-apk.yml).
# It never signs in, so it can't read or change any restaurant data: it only looks at the sign-in screen.
# Checks: the till opens full screen, screen kept awake, keyboard doesn't cover the sign-in, PIN lock, wrong PIN,
# tablet menu, opens by itself after a restart, a report download is saved, and the "full lock".
import json, re, subprocess, sys, time, urllib.request
import websocket
PKG = "uk.trattoria57.app"; HOME = "https://kangparwinder03-glitch.github.io/Trattoria-57/"
ok = True; shots = 0
def check(name, cond, extra=""):
    global ok
    print(time.strftime("%H:%M:%S"), "PASS" if cond else "FAIL", name, extra, flush=True); ok = ok and bool(cond)
def adb(*a, t=180): r = subprocess.run(["adb", *a], capture_output=True, text=True, timeout=t); return r.stdout + r.stderr
def sh(c): return adb("shell", c)
def alive():
    if "emulator-5554\tdevice" not in adb("devices"): print("THE EMULATOR ITSELF CRASHED"); sys.exit(3)
def shot(n):
    alive()
    global shots; shots += 1
    open(f"shot-{shots:02}-{n}.png", "wb").write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout)
def ui():
    for _ in range(4):
        sh("uiautomator dump /sdcard/u.xml"); x = sh("cat /sdcard/u.xml")
        if "<hierarchy" in x: return x
        time.sleep(1)
    return ""
def find(rx, pkg=""):
    for n in re.findall(r"<node [^>]*>", ui()):
        if pkg not in n: continue
        t = " ".join(re.findall(r'(?:text|content-desc)="([^"]*)"', n)).strip()
        if re.search(rx, t, re.I): return [int(v) for v in re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups()]
def tap(rx, secs=12, pkg=""):
    t0 = time.time()
    while time.time() - t0 < secs:
        b = find(rx, pkg)
        if b: sh(f"input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}"); time.sleep(1.5); return True
        time.sleep(1)
    return False
def state():
    m = re.search(r"mLockTaskModeState=(\w+)", sh("dumpsys activity activities")) or re.search(r"mLockTaskModeState=(\w+)", sh("dumpsys activity"))
    return m.group(1) if m else "?"
def top(): return sh("dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'").strip()
def wait(f, secs):
    t0 = time.time()
    while time.time() - t0 < secs:
        try:
            if f(): return True
        except Exception: pass
        time.sleep(2)
    return False
def js(code):
    s = re.findall(r"webview_devtools_remote_\d+", sh("cat /proc/net/unix"))[0]
    adb("forward", "tcp:9222", "localabstract:" + s)
    pg = [p for p in json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=8)) if p["type"] == "page"][0]
    ws = websocket.create_connection(pg["webSocketDebuggerUrl"], suppress_origin=True, timeout=12)
    ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": code, "returnByValue": True, "awaitPromise": True}}))
    while True:
        m = json.loads(ws.recv())
        if m.get("id") == 1: ws.close(); return m["result"]["result"].get("value")
LOGIN = "location.href.startsWith('%s') && !!document.getElementById('lgEmail') && document.getElementById('loginOv').classList.contains('show')" % HOME
def hold(): sh("input swipe 20 20 21 21 5600"); time.sleep(1.5)
def pin(p): sh(f"input text {p}"); time.sleep(.5); tap("^OK$")
def reboot():
    adb("reboot"); time.sleep(20); adb("wait-for-device")
    wait(lambda: sh("getprop sys.boot_completed").strip() == "1", 240); time.sleep(15)
def confirm_pinning():   # Android's own "App is pinned" message: the test can't read it, so tap where "Got it" is
    time.sleep(3)
    if state() == "NONE": shot("android-pin-message"); sh("input tap 778 764"); time.sleep(3)
def close_old():
    if OLD: tap("^Close$")

print(adb("install", "-r", "-g", sys.argv[1])); sh("settings put system screen_off_timeout 15000")
sh(f"dumpsys deviceidle whitelist +{PKG}"); sh(f"appops set {PKG} REQUEST_INSTALL_PACKAGES allow")
# the emulator's pretend graphics card crashes on the till page, so draw it without one (test tablets only)
open("wv", "w").write("_ --disable-gpu-rasterization --disable-accelerated-2d-canvas --disable-webgl --disable-webgl2\n"); adb("push", "wv", "/data/local/tmp/webview-command-line"); sh("chmod 644 /data/local/tmp/webview-command-line")
time.sleep(45)   # let the new tablet finish its own first-start updates
sh(f"am start -W -n {PKG}/.MainActivity"); time.sleep(6)
OLD = int(re.search(r"versionName=(\d+)", sh("dumpsys package com.google.android.webview")).group(1)) < 100
if OLD:   # an old web engine can't reach the sign-in, so only look for the till itself
    LOGIN = "location.href.startsWith('%s') && !!document.getElementById('floor')" % HOME
    check("says when the tablet's web engine is too old", find("needs an update first")); shot("old-engine"); close_old()
# --- first start: Home question, then PIN ---
shot("home-question"); print("home question:", re.findall(r'text="([^"]+)"', ui()))
PC = 'permissioncontroller"'; tap("^Trattoria 57$", pkg=PC); check("asked to be the Home screen", tap("set as default", pkg=PC)); time.sleep(2)
check("is the Home screen now", PKG in sh("cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME"))
check("asks for a lock PIN", wait(lambda: find("Choose a lock PIN"), 20)); shot("choose-pin")
check("only one copy of the till is running", sh("cat /proc/net/unix").count("webview_devtools_remote") >= 1 and len(set(re.findall(r"ActivityRecord\{(\w+) u0 uk.trattoria57.app/.MainActivity", sh("dumpsys activity activities")))) == 1)
sh("input text 5757"); tap("Lock the tablet"); time.sleep(2); confirm_pinning()
check("tablet is locked to the till", state() in ("PINNED", "LOCKED"), state())
check("the till opens", wait(lambda: js(LOGIN), 90)); shot("till")
time.sleep(25); p = sh("dumpsys power")
check("screen stays awake", "mWakefulness=Awake" in p and "KEEP_SCREEN_ON" in sh("dumpsys window windows"))
sh("input keyevent 3"); time.sleep(2); check("Home button stays on the till", PKG in top() and state() != "NONE", state())
for _ in range(3): sh("input keyevent 4")
time.sleep(1); check("Back button stays on the till", PKG in top())
# --- keyboard ---  (needs the sign-in box, which an old web engine never shows)
if not OLD:
    FIELD = "document.getElementById('lgPass')"
    h0 = js("innerHeight")
    xy = js(f"(()=>{{const r={FIELD}.getBoundingClientRect(),d=devicePixelRatio;return [Math.round((r.x+r.width/2)*d),Math.round((r.y+r.height/2)*d)]}})()")
    sh("settings put secure show_ime_with_hard_keyboard 1")
    sh(f"input tap {xy[0]} {xy[1]}"); time.sleep(4)
    h1 = js("innerHeight"); shot("keyboard"); kb = "mInputShown=true" in sh("dumpsys input_method")
    seen = js(f"{FIELD}.getBoundingClientRect().bottom <= innerHeight")
    check("the keyboard opens and doesn't cover the till", kb and h1 < h0 and seen, f"keyboard {kb}, height {h0} -> {h1}, box in view {seen}")
    if kb: sh("input keyevent 4"); time.sleep(2)
    check("the till goes back to full height after typing", js("innerHeight") == h0)
# --- a report download ---
js("(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['hello'],{type:'application/pdf'}));a.download='T57 test.pdf';document.body.appendChild(a);a.click();a.remove();return 1})()")
check("a report is saved on the tablet", wait(lambda: find("Saved in this tablet"), 10) and "T57 test.pdf" in sh("ls /sdcard/Download")); shot("saved"); tap("^Close$")
# --- freezes and crashes: each time the till must come back by itself ---
def breaks(how):   # breaks the page without waiting for an answer
    s = re.findall(r"webview_devtools_remote_\d+", sh("cat /proc/net/unix"))[0]; adb("forward", "tcp:9222", "localabstract:" + s)
    pg = [p for p in json.load(urllib.request.urlopen("http://127.0.0.1:9222/json", timeout=8)) if p["type"] == "page"][0]
    ws = websocket.create_connection(pg["webSocketDebuggerUrl"], suppress_origin=True, timeout=8); ws.send(json.dumps({"id": 1, **how})); time.sleep(1.5)
    try: ws.close(timeout=1)
    except Exception: pass
FRESH = "(%s) && !window.__old" % LOGIN
js("window.__old=1"); t0 = time.time(); breaks({"method": "Runtime.evaluate", "params": {"expression": "setTimeout(()=>{for(;;){}},300)"}})
time.sleep(5); stuck = False
try: js("1")
except Exception: stuck = True
check("the page is really frozen", stuck)
check("a frozen till reloads by itself", wait(lambda: js(FRESH), 100), f"after about {round(time.time()-t0)}s"); shot("after-freeze")
js("window.__old=1"); time.sleep(50); check("a healthy till is never reloaded", js("window.__old") == 1)
breaks({"method": "Page.crash"}); check("a crashed page reloads by itself", wait(lambda: js(FRESH), 60)); shot("after-page-crash")
def app_pid(): return sh("pidof " + PKG).strip()
def back(p0): return PKG in top() and app_pid() not in ("", p0) and js(LOGIN)
def why(p0): return f"process {p0} -> {app_pid()}, lock {state()}, front: {re.sub(r'\s+', ' ', top())[-120:]}, windows: {re.findall(r'(?:text)=.([^=]{3,40}?). resource', ui())[:6]}"
adb("root"); time.sleep(4); adb("wait-for-device")
# the whole app dies at once (what happens when a tablet runs out of memory)
p0 = app_pid(); print("kill:", sh(f"kill -9 {p0}")); t0 = time.time()
check("an app that's killed opens again by itself", wait(lambda: back(p0), 60), f"{round(time.time()-t0)}s, " + why(p0))
if OLD: close_old()
confirm_pinning()
# a fault in the app's own code
p0 = app_pid(); print("crash:", sh(f"am crash {p0}")); time.sleep(5); print("just after:", why(p0)); print(adb("logcat", "-d", "-b", "crash", "-t", "8")[:900])
t0 = time.time(); check("a crashed app opens again by itself", wait(lambda: back(p0), 45), f"{round(time.time()-t0)}s, " + why(p0)); adb("logcat", "-b", "crash", "-c")
if OLD: close_old()
confirm_pinning(); check("locked again after the crash", state() != "NONE", state())
# --- PIN and menu ---
hold(); check("holding the corner asks for the PIN", find("Enter the tablet")); shot("ask-pin")
pin("1111"); check("a wrong PIN is refused", find("Wrong PIN") and state() != "NONE"); pin("5757")
check("the right PIN opens the menu", find("Tablet menu")); shot("menu")
tap("Tablet settings"); time.sleep(3); check("menu opens the tablet settings", "settings" in top(), top())
sh("input keyevent 3"); time.sleep(3); confirm_pinning(); check("Home comes back to the till and locks it", PKG in top() and state() != "NONE", state())
hold(); pin("5757"); tap("Leave the till"); time.sleep(2); check("the menu can leave the till", PKG not in top(), top())
# --- restart ---
reboot(); adb("root"); time.sleep(3); shot("after-restart"); close_old()
check("the till opens by itself after a restart", wait(lambda: PKG in top(), 60), top()); confirm_pinning()
check("locked again after the restart", wait(lambda: state() != "NONE", 15), state()); check("till page loads after the restart", wait(lambda: js(LOGIN), 90))
p0 = app_pid(); sh(f"kill -9 {p0}"); t0 = time.time()
check("killed after a restart: opens again by itself", wait(lambda: back(p0), 60), f"{round(time.time()-t0)}s, " + why(p0))
if OLD: close_old()
confirm_pinning()
# --- full lock (device owner) ---
print(sh(f"dpm set-device-owner {PKG}/.AdminReceiver")); reboot(); close_old(); check("full lock is on after a restart", wait(lambda: PKG in top() and state() == "LOCKED", 60), state()); shot("full-lock-restart")
hold(); pin("5757"); 
for _ in range(2): 
    if not find("Remove the full lock"): sh("input swipe 600 600 600 300 300"); time.sleep(1)
tap("Remove the full lock"); time.sleep(2)
check("the menu can remove the full lock", state() == "NONE" and "Device Owner" not in sh("dumpsys device_policy"), state())
fc = adb("logcat", "-d", "-b", "crash"); check("no crashes", PKG not in fc, fc[-1500:] if PKG in fc else "")
print("ALL PASSED" if ok else "SOMETHING FAILED"); sys.exit(0 if ok else 1)
