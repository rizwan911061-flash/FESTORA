/* =====================================================
       FESTORA ML RECOMMENDER
       A small on-device model (no server, no API keys):
       1. Each (visitor, event) pair becomes a feature vector: text match to
          the visitor's profile, nearest-neighbour match to events they liked,
          category affinity, match to what they searched for, plus live status,
          how soon the event is, seat scarcity, ended and already-seen flags.
       2. A logistic-regression model scores every event: P(visitor engages).
       3. It learns online. Every save, like, register or view is a positive
          example and sampled events they ignored are negatives; one
          gradient step updates the weights (pulled gently toward the prior).
          "Not for me" is a negative example.
       4. Top results are re-ranked with MMR so the picks are relevant
          but not near-duplicates.
       Weights persist in this browser's localStorage only.
       ===================================================== */
    (function () {
      "use strict";

      const KEY = "festora:ml:v2";
      const LABELS = ["matches your profile", "close to events you liked", "a category you favour",
        "matches what you searched", "live now", "happening soon", "seats filling up", "already ended", "already seen",
        "fits your interests and is live", "liked category, close to what you liked", "matches your search and is coming up"];
      const PRIOR = [3.0, 1.6, 1.4, 1.2, 0.4, 0.6, 0.25, -1.8, -0.9, 0.5, 0.6, 0.4];
      const BIAS0 = -1.4;
      const L2 = 0.01;          /* pulls weights gently toward the prior */
      const ETA = 0.6;          /* AdaGrad base step size */
      const POS_WEIGHT = 2.0;   /* engaged examples are rarer than ignored ones, so they count more */
      const REPLAY_SIZE = 300;  /* recent examples kept for re-training */
      const REPLAY_BATCH = 48;  /* replayed examples per update */
      const PASSES = 2;         /* passes over each batch */
      const MMR_LAMBDA = 0.78;

      function fresh() {
        return { v: 2, w: PRIOR.slice(), b: BIAS0, g: PRIOR.map(function () { return 0; }), gb: 0, n: 0, buf: [] };
      }
      function load() {
        try {
          const s = JSON.parse(window.localStorage.getItem(KEY));
          if (s && s.v === 2 && s.w.length === PRIOR.length && s.g.length === PRIOR.length && typeof s.b === "number" && Array.isArray(s.buf)) return s;
        } catch (e) {}
        return fresh();
      }
      let M = load();
      function save() { try { window.localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) {} }

      function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
      function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
      function dot(a, b) { let s = 0; Object.keys(a).forEach(function (t) { if (b[t]) s += a[t] * b[t]; }); return s; }

      /* "NOV 3 – DEC 13, 2026" / "Jan 12, 2027" -> { days until start, ended } */
      const MON = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      function timing(dateText, isLive) {
        const out = { days: null, ended: false };
        const txt = String(dateText || "");
        const ym = txt.match(/(\d{4})/);
        if (!ym) return out;
        const year = Number(ym[1]);
        const re = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/g;
        const dates = []; let m;
        while ((m = re.exec(txt))) {
          const mi = MON.indexOf(m[1].toUpperCase());
          if (mi >= 0) dates.push(new Date(year, mi, Number(m[2])));
        }
        if (!dates.length) return out;
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const start = dates[0], end = dates[dates.length - 1];
        out.days = Math.round((start - today) / 86400000);
        if (!isLive && end < today) out.ended = true;
        return out;
      }

      /* c: { sim, nn, cat, qsim, live, dateText, seats, seen } -> 12 features in 0..1.
         The last three are interactions: two signals that are strong together. */
      function featurize(c) {
        const t = timing(c.dateText, c.live);
        const soon = !c.live && !t.ended && t.days !== null && t.days >= 0 ? Math.exp(-t.days / 30) : 0;
        const scarce = c.seats !== null && c.seats !== undefined && c.seats <= 15 ? 1 : 0;
        const sim = clamp01((c.sim || 0) * 3), nn = clamp01((c.nn || 0) * 3), cat = clamp01(c.cat || 0);
        const qsim = clamp01((c.qsim || 0) * 3), live = c.live ? 1 : 0;
        return [
          sim, nn, cat, qsim, live, soon, scarce, t.ended ? 1 : 0, c.seen ? 1 : 0,
          sim * live, nn * cat, qsim * soon
        ];
      }

      function predict(x) {
        let z = M.b;
        for (let i = 0; i < x.length; i++) z += M.w[i] * x[i];
        return sigmoid(z);
      }

      /* One AdaGrad step on a single example. Each weight has its own step size. */
      function step(x, y, lr) {
        const err = (y === 1 ? POS_WEIGHT : 1) * (y - predict(x));
        for (let i = 0; i < x.length; i++) {
          const grad = err * x[i] - L2 * (M.w[i] - PRIOR[i]);
          M.g[i] += grad * grad;
          M.w[i] = Math.max(-4, Math.min(6, M.w[i] + lr * grad / (Math.sqrt(M.g[i]) + 1e-6)));
        }
        M.gb += err * err * 0.25;
        M.b = Math.max(-6, Math.min(4, M.b + lr * 0.5 * err / (Math.sqrt(M.gb) + 1e-6)));
      }

      /* Progressive validation: each new example is scored BEFORE the model learns from it.
         Those scores feed metrics() and the replay memory. */
      function rememberScore(x, y, p) {
        M.buf.push({ x: x, y: y, p: p });
        if (M.buf.length > REPLAY_SIZE) M.buf.shift();
      }

      /* examples: [{ x, y }] with y = 1 (engaged) or 0 (ignored / rejected). */
      function learn(examples, strength) {
        const lr = ETA * (strength === undefined ? 1 : strength);
        const fresh = examples.map(function (ex) {
          const x = ex.x.slice(); x[8] = 0;   /* "already seen" is not a signal about the example itself */
          rememberScore(x, ex.y, predict(x));
          return { x: x, y: ex.y };
        });
        /* Replay: train on the new examples plus a random sample of recent history */
        const pool = M.buf.slice();
        const replay = [];
        for (let i = 0; i < REPLAY_BATCH && pool.length; i++) {
          replay.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        const batch = fresh.concat(replay);
        for (let pass = 0; pass < PASSES; pass++) {
          batch.forEach(function (ex) { step(ex.x, ex.y, lr); });
        }
        M.n += 1;
        save();
      }

      /* Area under the ROC curve over the last scored examples (0.5 = guessing, 1 = perfect) */
      function auc(items) {
        const pos = items.filter(function (r) { return r.y === 1; }).length;
        const neg = items.length - pos;
        if (!pos || !neg) return null;
        const sorted = items.slice().sort(function (a, b) { return a.p - b.p; });
        let rankSum = 0;
        for (let i = 0; i < sorted.length; i++) if (sorted[i].y === 1) rankSum += i + 1;
        return (rankSum - pos * (pos + 1) / 2) / (pos * neg);
      }

      /* cands: [{ ref, x, vec }] -> [{ ref, p, why }] best first, diversified with MMR */
      function rank(cands, k) {
        const scored = cands.map(function (c) {
          const p = predict(c.x);
          const contrib = c.x.map(function (v, i) { return { i: i, v: M.w[i] * v }; })
            .filter(function (r) { return r.v > 0.15 && r.i < LABELS.length; })
            .sort(function (a, b) { return b.v - a.v; }).slice(0, 2)
            .map(function (r) { return LABELS[r.i]; });
          return { ref: c.ref, vec: c.vec || {}, p: p, why: contrib };
        });
        const picked = [];
        const pool = scored.slice();
        while (picked.length < k && pool.length) {
          let bi = 0, best = -Infinity;
          pool.forEach(function (c, i) {
            let redundancy = 0;
            picked.forEach(function (s) { redundancy = Math.max(redundancy, dot(c.vec, s.vec)); });
            const v = MMR_LAMBDA * c.p - (1 - MMR_LAMBDA) * redundancy;
            if (v > best) { best = v; bi = i; }
          });
          picked.push(pool.splice(bi, 1)[0]);
        }
        return picked.map(function (c) { return { ref: c.ref, p: c.p, why: c.why }; });
      }

      window.FestoraML = {
        timing: timing,
        featurize: featurize,
        predict: predict,
        learn: learn,
        rank: rank,
        weights: function () { return { features: LABELS.slice(), w: M.w.slice(), bias: M.b, updates: M.n }; },
        /* How well the model has been predicting the visitor's engagement so far */
        metrics: function () {
          const recent = M.buf.slice(-200);
          const ll = recent.length ? recent.reduce(function (s, r) {
            const p = Math.min(0.999, Math.max(0.001, r.p));
            return s - (r.y * Math.log(p) + (1 - r.y) * Math.log(1 - p));
          }, 0) / recent.length : null;
          return { updates: M.n, examples: M.buf.length, auc: auc(recent), logLoss: ll };
        },
        reset: function () { M = fresh(); save(); }
      };
    })();
