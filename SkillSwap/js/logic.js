/* SkillSwap core rules. ALL money/booking logic lives here, so wallet and ledger cannot disagree.
   Balance is never stored: it is always START_CREDITS + sum(ledger). */
(function (root) {
  const H = 3600e3, MIN = 60e3;
  const C = {
    START_CREDITS: 10, MAX_ACTIVE: 3, REFUND_WINDOW_MS: 2 * H,
    CATEGORIES: ["Programming", "Languages", "Music", "Design", "Academics"],
    LEVELS: ["Beginner", "Intermediate", "Advanced"],
  };
  const fail = (error) => ({ ok: false, error });
  const bal = (s, id) => C.START_CREDITS + s.ledger.filter((e) => e.memberId === id).reduce((a, e) => a + e.amount, 0);
  const offerById = (s, id) => s.offers.find((o) => o.id === id);
  const memberName = (s, id) => (s.members.find((m) => m.id === id) || {}).name || "Unknown";
  const avgRating = (o) => (o.ratingCount ? o.ratingSum / o.ratingCount : 0);
  const openSlots = (o, now) => o.slots.filter((x) => !x.bookingId && x.start > now);
  const activeCount = (s, id) => s.bookings.filter((b) => b.learnerId === id && b.status === "Booked").length;

  function ledger(s, memberId, type, amount, b, note) {
    s.seq++;
    s.ledger.push({ id: "L-" + s.seq, memberId, type, amount, bookingId: b.id, title: b.title, note, ts: Date.now() });
  }
  function newBookingId(s) {
    let id;
    do { id = "BK-" + Math.random().toString(36).slice(2, 8).toUpperCase(); } while (s.bookings.some((b) => b.id === id));
    return id;
  }

  function book(s, learnerId, offerId, slotId, now = Date.now()) {
    const o = offerById(s, offerId);
    if (!o) return fail("This offer no longer exists.");
    const slot = o.slots.find((x) => x.id === slotId);
    if (!slot) return fail("Please choose a time slot.");
    if (o.mentorId === learnerId) return fail("You can't book your own offer.");
    if (slot.start <= now) return fail("That slot is in the past. Pick a future slot.");
    if (slot.bookingId) return fail("That slot is unavailable: another learner already booked it.");
    if (activeCount(s, learnerId) >= C.MAX_ACTIVE)
      return fail("Booking limit reached: you can hold at most " + C.MAX_ACTIVE + " active bookings. Cancel or complete one first.");
    const end = slot.start + o.duration * MIN;
    const clash = s.bookings.find((b) => b.learnerId === learnerId && b.status === "Booked" && b.start < end && b.end > slot.start);
    if (clash) return fail("Time clash: this overlaps your session \"" + clash.title + "\" (" + clash.id + ").");
    if (bal(s, learnerId) < o.cost)
      return fail("Not enough credits: this costs " + o.cost + " but your balance is " + bal(s, learnerId) + ".");
    const b = { id: newBookingId(s), offerId, slotId, learnerId, mentorId: o.mentorId, title: o.title, cost: o.cost,
      start: slot.start, end, status: "Booked", createdAt: now, refund: 0, forfeited: 0, rating: null };
    slot.bookingId = b.id;
    s.bookings.push(b);
    ledger(s, learnerId, "booking", -o.cost, b, "Booked " + o.title);
    return { ok: true, booking: b };
  }

  function refundFor(b, now) {
    return b.start - now >= C.REFUND_WINDOW_MS ? b.cost : Math.floor(b.cost / 2);
  }

  function cancel(s, learnerId, bookingId, now = Date.now()) {
    const b = s.bookings.find((x) => x.id === bookingId);
    if (!b || b.learnerId !== learnerId) return fail("Booking not found for this member.");
    if (b.status !== "Booked") return fail("Only Booked sessions can be cancelled (this one is " + b.status + ").");
    const refund = refundFor(b, now);
    b.status = "Cancelled"; b.cancelledAt = now; b.refund = refund; b.forfeited = b.cost - refund;
    const o = offerById(s, b.offerId), slot = o && o.slots.find((x) => x.id === b.slotId);
    if (slot) slot.bookingId = null;
    ledger(s, learnerId, "refund", refund, b, refund === b.cost ? "Full refund" : "50% refund (under 2 hours notice)");
    return { ok: true, refund, full: refund === b.cost, booking: b };
  }

  function complete(s, mentorId, bookingId, now = Date.now()) {
    const b = s.bookings.find((x) => x.id === bookingId);
    if (!b || b.mentorId !== mentorId) return fail("This booking is not on one of your offers.");
    if (b.status === "Cancelled") return fail("A cancelled session can't be marked completed.");
    if (b.status === "Completed") return fail("This session is already completed.");
    if (now < b.start) return fail("Too early: a session can only be completed after its start time.");
    b.status = "Completed"; b.completedAt = now;
    ledger(s, mentorId, "earning", b.cost, b, "Taught " + b.title);
    return { ok: true, booking: b };
  }

  function rate(s, learnerId, bookingId, value) {
    const b = s.bookings.find((x) => x.id === bookingId);
    if (!b || b.learnerId !== learnerId) return fail("Booking not found for this member.");
    if (b.status !== "Completed") return fail("You can only rate a completed session.");
    if (b.rating !== null) return fail("You already rated this session.");
    const v = Number(value);
    if (!Number.isInteger(v) || v < 1 || v > 5) return fail("Rating must be a whole number from 1 to 5.");
    b.rating = v;
    const o = offerById(s, b.offerId); o.ratingSum += v; o.ratingCount += 1;
    return { ok: true };
  }

  function createOffer(s, mentorId, f, now = Date.now()) {
    const title = String(f.title || "").trim(), cost = Number(f.cost), duration = Number(f.duration);
    if (title.length < 3 || title.length > 60) return fail("Title must be 3 to 60 characters.");
    if (!C.CATEGORIES.includes(f.category)) return fail("Choose a category.");
    if (!C.LEVELS.includes(f.level)) return fail("Choose a level.");
    if (![30, 60].includes(duration)) return fail("Duration must be 30 or 60 minutes.");
    if (!Number.isInteger(cost) || cost < 1 || cost > 5) return fail("Credit cost must be a whole number from 1 to 5.");
    const starts = [...new Set((f.slots || []).map(Number))].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    if (!starts.length) return fail("Add at least one time slot.");
    if (starts.some((t) => t <= now)) return fail("All time slots must be in the future.");
    for (let i = 1; i < starts.length; i++)
      if (starts[i] < starts[i - 1] + duration * MIN) return fail("Time slots of one offer must not overlap.");
    s.seq++;
    const id = "o" + s.seq;
    const offer = { id, title, mentorId, category: f.category, level: f.level, duration, cost, ratingSum: 0, ratingCount: 0,
      slots: starts.map((t, i) => ({ id: id + "-s" + (i + 1), start: t, bookingId: null })) };
    s.offers.push(offer);
    return { ok: true, offer };
  }

  // Credit integrity: balances + credits held for Booked sessions + forfeited late-cancel credits = credits ever issued.
  function audit(s) {
    const total = s.members.reduce((a, m) => a + bal(s, m.id), 0);
    const held = s.bookings.filter((b) => b.status === "Booked").reduce((a, b) => a + b.cost, 0);
    const forfeited = s.bookings.reduce((a, b) => a + b.forfeited, 0);
    const issued = s.members.length * C.START_CREDITS;
    return { ok: total + held + forfeited === issued, total, held, forfeited, issued };
  }

  function seed(now = Date.now()) {
    const members = ["Aarav Mehta", "Meera Iyer", "Kabir Singh", "Isha Nair", "Rohan Das"].map((n, i) => ({ id: "m" + (i + 1), name: n }));
    // [title, mentor, category, level, minutes, cost, ratingSum, ratingCount, slot offsets in hours from now]
    const rows = [
      ["Python for absolute beginners", 1, "Programming", "Beginner", 60, 3, 23, 5, [0.05, 1.5, 28, 77]],
      ["React component workshop", 1, "Programming", "Intermediate", 60, 4, 18, 4, [3, 26, 52, 120]],
      ["Spanish conversation practice", 2, "Languages", "Beginner", 30, 2, 42, 9, [1.5, 8, 31, 55, 100]],
      ["Guitar chords in 30 minutes", 3, "Music", "Beginner", 30, 1, 14, 3, [0.05, 4, 28.5, 79]],
      ["Figma UI basics", 4, "Design", "Beginner", 60, 3, 28, 6, [5, 30, 54, 102]],
      ["Calculus: limits and derivatives", 5, "Academics", "Intermediate", 60, 3, 36, 8, [2.5, 27, 51]],
      ["Data structures interview prep", 1, "Programming", "Advanced", 60, 5, 19, 4, [9, 33, 81, 150]],
      ["French for travellers", 2, "Languages", "Beginner", 30, 2, 13, 3, [6, 34, 58]],
      ["Tabla rhythm basics", 3, "Music", "Intermediate", 60, 3, 9, 2, [10, 36, 84]],
      ["Poster design with Canva", 4, "Design", "Beginner", 30, 1, 22, 5, [1.5, 12, 38, 60]],
      ["Physics problem solving", 5, "Academics", "Advanced", 60, 4, 0, 0, [7, 31, 79, 126]],
      ["Git and GitHub workflow", 5, "Programming", "Intermediate", 30, 2, 31, 7, [3, 25, 49]],
      ["Japanese hiragana crash course", 2, "Languages", "Intermediate", 60, 4, 17, 4, [14, 40, 90]],
      ["Piano: reading sheet music", 3, "Music", "Advanced", 60, 5, 24, 5, [11, 35, 100, 160]],
    ];
    const offers = rows.map((r, i) => ({ id: "o" + (i + 1), title: r[0], mentorId: "m" + r[1], category: r[2], level: r[3],
      duration: r[4], cost: r[5], ratingSum: r[6], ratingCount: r[7],
      slots: r[8].map((h, j) => ({ id: "o" + (i + 1) + "-s" + (j + 1), start: Math.round((now + h * H) / MIN) * MIN, bookingId: null })) }));
    return { v: 1, seq: 100, members, offers, bookings: [], ledger: [] };
  }

  root.SkillLogic = { C, bal, book, cancel, complete, rate, createOffer, refundFor, audit, seed, avgRating, openSlots, activeCount, offerById, memberName };
  if (typeof module !== "undefined") module.exports = root.SkillLogic;
})(typeof window !== "undefined" ? window : globalThis);
