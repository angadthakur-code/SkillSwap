// Run: node tests/logic.test.js  (covers the self-test scenarios in the problem statement)
const assert = require("assert"), L = require("../js/logic.js");
const H = 3600e3; let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const mk = () => L.seed(Date.now());
const slotAt = (s, oid, h) => { const o = L.offerById(s, oid); return o.slots.find((x) => Math.abs(x.start - (Date.now() + h * H)) < 0.3 * H) || o.slots[1]; };
const fresh = () => { const s = mk(); return s; };

t("book 3-credit session: balance 7 + ledger entry", () => {
  const s = fresh(), o = L.offerById(s, "o5"), r = L.book(s, "m1", "o5", o.slots[0].id);
  assert(r.ok); assert.equal(L.bal(s, "m1"), 7); assert.equal(s.ledger.length, 1); assert(/^BK-/.test(r.booking.id));
});
t("not enough credits", () => {
  const s = fresh(); L.book(s, "m4", "o7", "o7-s1"); // 5 credits -> balance 5
  L.book(s, "m4", "o2", "o2-s2"); // 4 credits -> balance 1
  assert.equal(L.bal(s, "m4"), 1);
  const r = L.book(s, "m4", "o3", "o3-s2"); assert(!r.ok && /Not enough credits/.test(r.error)); // costs 2
});
t("own offer blocked", () => assert(/own offer/.test(L.book(fresh(), "m1", "o1", "o1-s2").error)));
t("slot taken by someone else", () => {
  const s = fresh(); L.book(s, "m2", "o5", "o5-s1"); assert(/unavailable/.test(L.book(s, "m3", "o5", "o5-s1").error));
});
t("past slot blocked", () => {
  const s = fresh(), o = L.offerById(s, "o1"); o.slots[0].start = Date.now() - H;
  assert(/past/.test(L.book(s, "m2", "o1", o.slots[0].id).error));
});
t("4th active booking blocked", () => {
  const s = fresh();
  assert(L.book(s, "m2", "o10", "o10-s2").ok); assert(L.book(s, "m2", "o4", "o4-s2").ok); assert(L.book(s, "m2", "o12", "o12-s2").ok);
  const r = L.book(s, "m2", "o14", "o14-s1"); assert(!r.ok && /limit/.test(r.error));
});
t("overlapping session blocked", () => {
  const s = fresh(); assert(L.book(s, "m5", "o1", "o1-s3").ok); // 28h, 60min
  const r = L.book(s, "m5", "o4", "o4-s3"); assert(!r.ok && /clash/.test(r.error)); // 28.5h
});
t("cancel >=2h: full refund, slot reopens", () => {
  const s = fresh(), b = L.book(s, "m1", "o5", "o5-s1").booking; // 5h ahead
  const r = L.cancel(s, "m1", b.id); assert(r.ok && r.refund === 3); assert.equal(L.bal(s, "m1"), 10);
  assert.equal(L.offerById(s, "o5").slots[0].bookingId, null);
});
t("cancel <2h: 50% rounded down", () => {
  const s = fresh(), b = L.book(s, "m2", "o11", "o11-s1").booking; // cost 4
  b.start = Date.now() + 1 * H; // 1 hour before start
  const r = L.cancel(s, "m2", b.id); assert.equal(r.refund, 2);
  const s2 = fresh(), b2 = L.book(s2, "m1", "o5", "o5-s1").booking; b2.start = Date.now() + H; // cost 3
  assert.equal(L.cancel(s2, "m1", b2.id).refund, 1); assert.equal(L.bal(s2, "m1"), 8);
});
t("complete: before start blocked, after start pays mentor, cancelled blocked", () => {
  const s = fresh(), b = L.book(s, "m2", "o5", "o5-s1").booking;
  assert(/Too early/.test(L.complete(s, "m4", b.id).error)); assert.equal(L.bal(s, "m4"), 10);
  b.start = Date.now() - 1000;
  assert(L.complete(s, "m4", b.id).ok); assert.equal(L.bal(s, "m4"), 13);
  const c = L.book(s, "m3", "o5", "o5-s2").booking; L.cancel(s, "m3", c.id);
  assert(/cancelled/.test(L.complete(s, "m4", c.id).error));
  assert(/Only Booked/.test(L.cancel(s, "m2", b.id).error));
});
t("rate once; average updates", () => {
  const s = fresh(), b = L.book(s, "m2", "o6", "o6-s1").booking, o = L.offerById(s, "o6");
  assert(!L.rate(s, "m2", b.id, 5).ok); b.start = Date.now() - 1000; L.complete(s, "m5", b.id);
  const before = L.avgRating(o); assert(L.rate(s, "m2", b.id, 5).ok); assert(L.avgRating(o) > before);
  assert(/already/.test(L.rate(s, "m2", b.id, 1).error)); assert(!L.rate(s, "m2", b.id, 9).ok);
});
t("create offer validation", () => {
  const s = fresh(), f = { title: "Chess openings", category: "Academics", level: "Beginner", duration: 30, cost: 2, slots: [Date.now() + 5 * H] };
  assert(!L.createOffer(s, "m1", { ...f, slots: [] }).ok);
  assert(!L.createOffer(s, "m1", { ...f, cost: 9 }).ok); assert(!L.createOffer(s, "m1", { ...f, title: " " }).ok);
  assert(!L.createOffer(s, "m1", { ...f, slots: [Date.now() - H] }).ok);
  assert(L.createOffer(s, "m1", f).ok); assert.equal(s.offers.length, 15);
});
t("credit integrity audit holds after mixed activity", () => {
  const s = fresh(); const a = L.book(s, "m1", "o5", "o5-s1").booking; a.start = Date.now() + H; L.cancel(s, "m1", a.id);
  const b = L.book(s, "m2", "o6", "o6-s1").booking; b.start = Date.now() - 1; L.complete(s, "m5", b.id);
  L.book(s, "m3", "o3", "o3-s2"); const au = L.audit(s); assert(au.ok, JSON.stringify(au));
});
t("seed has 12+ offers, each 1-5 credits", () => {
  const s = mk(); assert(s.offers.length >= 12); assert(s.offers.every((o) => o.cost >= 1 && o.cost <= 5 && o.slots.length));
});
console.log("\nAll " + n + " tests passed");
