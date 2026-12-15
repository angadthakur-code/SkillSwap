"""End-to-end UI test (Playwright). Run: python3 tests/e2e.py  (needs: pip install playwright && playwright install chromium)"""
import json, os, sys, time, datetime
from playwright.sync_api import sync_playwright
URL = "file://" + os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "index.html"))
fails = []; n = 0
def check(name, cond, extra=""):
    global n; n += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  -> " + str(extra)))
    if not cond: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width":1200,"height":900}); pg = ctx.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: d.accept())
    pg.goto(URL)
    coin = lambda: pg.inner_text("#coin")
    who = lambda m: (pg.select_option("#member", m), None)
    def tab(t): pg.click(f"[data-tab={t}]")
    def edit(js):  # tamper with stored state (to simulate time passing), then reload
        pg.evaluate("(c)=>{const s=JSON.parse(localStorage.getItem('skillswap.v1'));eval(c);localStorage.setItem('skillswap.v1',JSON.stringify(s));}", js); pg.reload()
    def book(oid, nth):
        tab("market"); pg.click(f"[data-id={oid}][data-act=open]"); pg.click(f".slot >> nth={nth}")
        err = pg.locator("#dlg .err"); res = err.inner_text() if err.count() else None
        ok = pg.locator("#dlg .okmsg").count() > 0
        bid = pg.inner_text("#dlg .okmsg strong") if ok else None
        pg.click("#dlg [data-act=close]"); return res, bid
    def rows(): return pg.locator("tbody tr").count()

    check("roll number on landing page", pg.inner_text("#roll") == "2601030044")
    check("14 offers, 10 credits", pg.locator("article.card").count() == 14 and coin() == "10 credits")

    # --- booking happy path + wallet
    err, bid = book("o5", 0); check("book 3-credit session -> balance 7, unique ID", err is None and coin() == "7 credits" and bid and bid.startswith("BK-"), (err, coin()))
    tab("wallet"); check("ledger has booking entry", rows() == 1 and "-3" in pg.inner_text("tbody")); tab("market")

    # --- the five blocks
    who("m3"); book("o7", 0); book("o2", 0)
    err, _ = book("o1", 3); check("block: not enough credits", err and "Not enough credits" in err, err)
    who("m2"); err, _ = book("o5", 0); check("block: slot taken", err and "unavailable" in err, err)
    who("m1"); err, _ = book("o1", 1); check("block: own offer", err and "own offer" in err, err)
    who("m2"); book("o10", 1); book("o4", 1); book("o12", 1); err, _ = book("o14", 0); check("block: 4th active booking", err and "limit" in err.lower(), err)
    who("m5"); book("o1", 2); err, _ = book("o4", 2); check("block: overlapping time", err and "clash" in err.lower(), err)
    edit("s.offers.find(o=>o.id=='o8').slots[0].start=Date.now()-3600000"); who("m1")
    err, _ = book("o8", 0); check("block: slot in the past", err and "past" in err, err)

    # --- cancellation rules
    who("m1"); tab("sessions"); pg.click("[data-act=cancel]"); check("full refund (5h ahead) -> back to 10", coin() == "10 credits", coin())
    tab("market"); check("cancelled slot reopens (o5 shows 4 open)", "4 open slots" in pg.locator("article.card", has_text="Figma").inner_text())
    book("o5", 0); edit("const b=s.bookings.filter(x=>x.learnerId=='m1'&&x.status=='Booked')[0];b.start=Date.now()+3600000;b.end=b.start+3600000")
    tab("sessions"); pg.click("[data-act=cancel]"); check("50% refund rounded down (cost 3, 1h ahead) -> refund 1, balance 8", coin() == "8 credits", coin())
    check("cancelled session has no cancel button", pg.locator("[data-act=cancel]").count() == 0)

    # --- mentor completion + rating
    who("m4"); book("o6", 0)
    who("m5"); tab("mentor"); pg.click("[data-act=complete] >> nth=0"); check("complete before start blocked", "Too early" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    check("mentor balance unchanged before completion", coin() == "7 credits", coin())
    edit("const b=s.bookings.find(x=>x.offerId=='o6'&&x.status=='Booked');b.start=Date.now()-60000;b.end=b.start+3600000")
    tab("mentor"); pg.click("[data-act=complete] >> nth=0"); check("complete after start -> mentor +3 (7 -> 10)", coin() == "10 credits", coin())
    who("m1"); book("o6", 1); tab("sessions")
    pg.click("[data-act=cancel] >> nth=-1"); who("m5"); tab("mentor")
    cr = pg.locator("tbody tr", has_text="Cancelled"); check("cancelled booking has no 'Mark completed'", cr.count() >= 1 and cr.locator("[data-act=complete]").count() == 0)
    who("m4"); tab("sessions"); pg.select_option("select[id^=r-]", "5"); pg.click("[data-act=rate]")
    check("rating accepted once, shown", "You rated" in pg.inner_text("main") and pg.locator("[data-act=rate]").count() == 0)
    tab("market"); check("average rating updates (4.5 -> 4.6)", "4.6" in pg.locator("article.card", has_text="Calculus").inner_text(), pg.locator("article.card", has_text="Calculus").inner_text())

    # --- create offer
    who("m1"); tab("mentor"); pg.click("[data-act=create]"); check("offer with no title/slot rejected", pg.inner_text("#ferr") != "")
    pg.fill("#f-title","Chess openings"); pg.select_option("#f-cat","Academics"); pg.select_option("#f-lvl","Beginner"); pg.fill("#f-cost","9")
    pg.click("[data-act=create]"); check("cost 9 rejected", "1 to 5" in pg.inner_text("#ferr"), pg.inner_text("#ferr"))
    pg.fill("#f-cost","2"); pg.click("[data-act=create]"); check("no time slot rejected", "time slot" in pg.inner_text("#ferr"), pg.inner_text("#ferr"))
    pg.fill("#f-slot", (datetime.datetime.now()-datetime.timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M")); pg.click("[data-act=addslot]"); check("past slot rejected", "future" in pg.inner_text("#ferr"))
    pg.fill("#f-slot", (datetime.datetime.now()+datetime.timedelta(hours=5)).strftime("%Y-%m-%dT%H:%M")); pg.click("[data-act=addslot]"); pg.click("[data-act=create]")
    tab("market"); check("valid offer published (15 cards)", pg.locator("article.card").count() == 15)

    # --- search / filters / sort together, fully booked
    pg.type("#q","gui",delay=60); check("typing keeps focus & filters", pg.input_value("#q") == "gui" and pg.locator("article.card").count() == 1)
    pg.fill("#q","kabir"); check("search by mentor name", pg.locator("article.card").count() == 3)
    pg.select_option("#cat","Music"); pg.select_option("#lvl","Beginner"); pg.fill("#q",""); check("category+level filters (Music+Beginner = 1)", pg.locator("article.card").count() == 1, pg.locator("article.card").count())
    pg.select_option("#sort","cost-desc"); pg.select_option("#cat",""); pg.select_option("#lvl",""); costs=[int(x.split()[0]) for x in pg.locator(".price").all_inner_texts()]; check("sort cost high->low", costs==sorted(costs,reverse=True), costs)
    pg.select_option("#cat",""); pg.select_option("#lvl",""); pg.select_option("#sort","rate-desc")
    rs=[float(x.split()[1]) if x.startswith("★") else 0 for x in pg.locator("article.card .stars").all_inner_texts()]; check("sort rating high->low", rs==sorted(rs,reverse=True), rs)
    edit("s.offers.find(o=>o.id=='o9').slots.forEach(x=>x.bookingId='X')")
    card = pg.locator("article.card", has_text="Tabla"); check("fully booked shown & button disabled", "Fully Booked" in card.inner_text() and card.locator("button").is_disabled())

    # --- persistence, integrity, sync
    c = coin(); pg.reload(); check("refresh keeps balance", coin() == c)
    tab("wallet"); check("credit audit balanced", "✔ balanced" in pg.inner_text("main"), pg.inner_text("main")[:400])

    # --- mobile overflow on every tab
    pg.set_viewport_size({"width":360,"height":740})
    for t in ["market","wallet","sessions","mentor"]:
        tab(t); w = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth"); check(f"mobile no page overflow: {t}", w <= 1, w)

    # --- reset
    pg.click("#reset"); check("reset restores 10 credits & 14 offers", coin() == "10 credits" and pg.evaluate("JSON.parse(localStorage.getItem('skillswap.v1')).bookings.length") == 0 and pg.evaluate("JSON.parse(localStorage.getItem('skillswap.v1')).offers.length") == 14)
    check("no JavaScript errors", not errs, errs); b.close()
print(f"\n{n-len(fails)}/{n} passed"); sys.exit(1 if fails else 0)
