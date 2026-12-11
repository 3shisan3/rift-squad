"""Usage: python docs/qa/acceptance.py [base_url] [--release] [--screenshots DIR]"""
import argparse
import json
import math
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

QA_DIR = Path(__file__).resolve().parent
SQUAD = ("vanguard", "marksman", "demolisher")
DEPLOY = ((1, 4), (3, 5), (4, 4))
# 手动部署，逐一走格、点技能，第三回合清场。
FIXTURE = json.loads((QA_DIR / "fixture.json").read_text(encoding="utf-8"))
ROUTE = FIXTURE["route"]


def point(page, cell):
    # 从实际可见棋盘的内容边界换算，旋转/滚动后重新计算。
    return page.locator("#gameCanvas").evaluate("""(c, [x, y]) => {
      const r = c.getBoundingClientRect(), size = c.clientWidth;
      const pad = Math.max(12, Math.floor(parseFloat(c.style.width) * .036));
      const fraction = pad / parseFloat(c.style.width);
      return [r.left + c.clientLeft + size * (fraction + (x+.5)*(1-2*fraction)/6),
              r.top + c.clientTop + size * (fraction + (y+.5)*(1-2*fraction)/6)];
    }""", cell)


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    for selector in ("#gameCanvas", ".side-panel", ".modal-card", "#btnEndTurn"):
        for el in page.locator(selector + ":visible").all():
            box = el.bounding_box()
            assert box["x"] >= -1 and box["x"] + box["width"] <= page.viewport_size["width"] + 1, selector


def play(page, mobile, screenshots, tag=""):
    def button(selector):
        el = page.locator(selector)
        el.tap() if mobile else el.click()

    def board(cell):
        page.locator("#gameCanvas").scroll_into_view_if_needed()
        xy = point(page, cell)
        page.touchscreen.tap(*xy) if mobile else page.mouse.click(*xy)
        page.wait_for_function("!window.__riftSquad.pendingTap")

    expect(page.locator("#overlayGuide")).to_be_visible(timeout=15_000)
    no_overflow(page)
    button("#btnGuideClose")
    button("#btnStartPlay")
    for unit, pos in zip(SQUAD, DEPLOY):
        button(f'[data-unit="{unit}"]')
        board(pos)
    expect(page.locator("#hudAp")).to_have_text("6/6")
    no_overflow(page)
    for turn, actions in enumerate(ROUTE, 1):
        for n, move, target in actions:
            if turn == 1 and n == 2:
                board(DEPLOY[n])
            else:
                button(f'[data-unit="{SQUAD[n]}"]')
            if move:
                board(move)
            button("#btnSkill0")
            if screenshots and turn == 1 and n == 2:
                page.screenshot(path=screenshots / f"battle{tag}.png")
            board(target)
        if turn < len(ROUTE):
            button("#btnEndTurn")
            expect(page.locator("#hudTurn")).to_have_text(f"{turn + 1}/5")
    expect(page.locator("#resTitle")).to_contain_text("行动胜利")
    expect(page.locator("#hudEnemies")).to_have_text("0")
    no_overflow(page)
    if screenshots:
        page.wait_for_timeout(500)
        page.screenshot(path=screenshots / f"victory{tag}.png")
    return page.locator("#resScore").inner_text()


def boundaries(page):
    page.locator("#btnResRetry").tap()
    page.locator("#btnQuickDeploy").tap()
    page.locator('[data-unit="demolisher"]').tap()
    page.locator("#btnSkill0").tap()
    xy = point(page, (4, 2))
    page.touchscreen.tap(*xy)
    page.touchscreen.tap(*xy)
    page.wait_for_timeout(300)
    expect(page.locator("#hudAp")).to_have_text("6/6")
    assert page.evaluate("__riftSquad.uiCtx.mode === 'INSPECT'")
    page.keyboard.press("3")
    page.keyboard.press("q")
    cdp = page.context.new_cdp_session(page)
    def touch(kind, pts):
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": pts})
    def pt(x, y):
        return [{"x": x, "y": y}]
    touch("touchStart", pt(*xy))
    touch("touchMove", pt(xy[0]+30, xy[1]))
    touch("touchEnd", [])
    assert page.evaluate("__riftSquad.uiCtx.mode === 'INSPECT'")
    page.keyboard.press("q")
    touch("touchStart", pt(*xy))
    page.set_viewport_size({"width": 844, "height": 390})
    page.wait_for_function("innerWidth === 844 && __riftSquad.gesture === null")
    touch("touchEnd", [])
    no_overflow(page)
    expect(page.locator("#hudAp")).to_have_text("6/6")
    page.keyboard.press("2")
    page.keyboard.press("q")
    page.mouse.click(*point(page, (3, 2)))
    expect(page.locator("#hudAp")).to_have_text("5/6")
    page.locator("#btnEndTurn").tap()
    page.keyboard.press("Space")
    # 在真实页面分发 visibilitychange，使 headless 环境也能确定性覆盖中途切后台。
    page.evaluate("""() => { Object.defineProperty(document, 'hidden', {configurable:true, value:true});
      document.dispatchEvent(new Event('visibilitychange')); }""")
    expect(page.locator("#overlayPause")).to_be_visible()
    snapshot = page.evaluate("JSON.stringify(__riftSquad.state)")
    page.wait_for_timeout(550)
    assert snapshot == page.evaluate("JSON.stringify(__riftSquad.state)")
    page.evaluate("() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }")
    page.locator("#btnPauseResume").tap()
    page.keyboard.press("r")
    page.locator("#btnRestart").dblclick()
    page.locator("#btnQuickDeploy").tap()
    page.wait_for_timeout(1000)
    expect(page.locator("#hudTurn")).to_have_text("1/5")
    expect(page.locator("#hudAp")).to_have_text("6/6")
    expect(page.locator("#hudScore")).to_have_text("0")
    # 连续空过验证失败结算、重开，且结算态不再响应战斗快捷键。
    for _ in range(5):
        page.locator("#btnEndTurn").tap()
        page.wait_for_function("!__riftSquad.state.busy")
        if page.locator("#overlayResult").is_visible():
            break
    expect(page.locator("#resTitle")).to_contain_text("行动失败")
    page.locator("#btnResRetry").tap()
    page.locator("#btnQuickDeploy").tap()
    cdp.detach()


def benchmark(page):
    result = page.evaluate((QA_DIR / "sample.js").read_text(encoding="utf-8"), FIXTURE["stressEnemies"])
    frames = sorted(result.pop("intervals"))
    def fps_percentile(p):
        return round(1000 / frames[math.ceil((1-p)*len(frames))-1], 1)
    result.update(frames=len(frames), fps_mean=round(1000*len(frames)/sum(frames), 1),
                  fps_p05=fps_percentile(.05), fps_p50=fps_percentile(.50),
                  fps_p95=fps_percentile(.95), max_frame_ms=round(max(frames), 2))
    print(json.dumps(result, ensure_ascii=False), flush=True)
    assert (result["cells"], result["units"], result["intents"]) == (36, 12, 9)
    assert min(result["fps_windows"]) >= 45 and result["long_tasks"] == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:8271/")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--release", action="store_true", help="mobile and desktop playthrough")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    sizes = [(390, 844), (844, 390), (1280, 900)]
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        print("Chromium", browser.version, flush=True)
        for w, h in sizes:
            mobile = w < 1000
            with browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile,
                                     has_touch=mobile, device_scale_factor=2 if mobile else 1) as ctx:
                page = ctx.new_page()
                failures = []
                page.on("console", lambda m: failures.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: failures.append(str(e)))
                page.on("request", lambda r: failures.append(r.url) if
                        urlsplit(r.url).netloc != urlsplit(args.url).netloc else None)
                page.on("response", lambda r: failures.append(f"{r.status} {r.url}") if r.status >= 400 else None)
                page.goto(args.url + "?v=" + str(time.time_ns()))
                tag = {390: "-mobile", 844: "-landscape", 1280: "-desktop"}[w]
                shots = args.screenshots if args.screenshots and w in (390, 1280) else None
                score = play(page, mobile, shots, tag)
                assert not failures, failures
                print(f"{w}x{h} win, score={score}, no overflow/errors/external requests", flush=True)
                if not args.release and w == 390:
                    boundaries(page)
                    for width, height in sizes[:2]:
                        page.set_viewport_size({"width": width, "height": height})
                        benchmark(page)
                    assert not failures, failures


if __name__ == "__main__":
    main()
