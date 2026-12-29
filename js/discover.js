/* =====================================================
       DISCOVER: carousels, event pages, personalisation
       Recommendation: content-based. Each event becomes a TF-IDF vector
       (title, category, description, venue, facts). A visitor's profile is
       the weighted sum of the events they interacted with plus their
       searches. Events are ranked by cosine similarity to that profile.
       Everything is kept in this browser's localStorage.
       ===================================================== */
    (function () {
      "use strict";

      let SOURCE = window.FESTORA_LIVE_EVENTS || [];

      const KEY = "festora:discover";
      const WEIGHTS = { view: 1, explore: 0.3, search: 1, save: 3, like: 3, register: 4 };
      const STOP = new Set(["the","and","for","with","you","your","from","that","this","are","can","how","what","when","where","who","will","into","about","our","all","its","not","out","get","have","has","was","were","one","two","more","any","there","here","just","want","need","find","show","tell","me","my","i","is","it","to","of","in","on","at","be","do","does","an","a","or","if","so","by","as","up","we","they","their","them","us","also","some"]);

      function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
      function tokens(text) {
        return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
          .filter(function (w) { return w.length > 2 && !STOP.has(w); });
      }

      let EVENTS = [];
      let BY_ID = {};
      let idf = {};

      /* Builds the catalogue, the TF-IDF weights and every event vector.
         Called at start-up and again when member-created events arrive. */
      function indexEvents(source) {
        SOURCE = source;
        EVENTS = source.map(function (ev) {
          const facts = (ev.facts || []).map(function (f) { return f[0] + " " + f[1]; }).join(" ");
          const text = [ev.title, ev.title, ev.category, ev.category, ev.status, ev.desc, ev.venue, facts].join(" ");
          return Object.assign({}, ev, { id: ev.id || slug(ev.title), tokens: tokens(text) });
        });
        BY_ID = {};
        EVENTS.forEach(function (e) { BY_ID[e.id] = e; });
        const N = EVENTS.length;
        const df = {};
        EVENTS.forEach(function (e) { new Set(e.tokens).forEach(function (t) { df[t] = (df[t] || 0) + 1; }); });
        idf = {};
        Object.keys(df).forEach(function (t) { idf[t] = Math.log((N + 1) / (df[t] + 1)) + 1; });
        EVENTS.forEach(function (e) { e.vec = vectorize(e.tokens); });
      }

      function vectorize(toks) {
        const tf = {}, v = {};
        toks.forEach(function (t) { if (idf[t]) tf[t] = (tf[t] || 0) + 1; });
        let norm = 0;
        Object.keys(tf).forEach(function (t) { v[t] = (tf[t] / toks.length) * idf[t]; norm += v[t] * v[t]; });
        norm = Math.sqrt(norm) || 1;
        Object.keys(v).forEach(function (t) { v[t] /= norm; });
        return v;
      }
      function dot(a, b) { let s = 0; Object.keys(a).forEach(function (t) { if (b[t]) s += a[t] * b[t]; }); return s; }
      function addInto(target, v, w) { Object.keys(v).forEach(function (t) { target[t] = (target[t] || 0) + v[t] * w; }); }
      function normalize(v) {
        let n = 0; Object.keys(v).forEach(function (t) { n += v[t] * v[t]; });
        n = Math.sqrt(n) || 1;
        const out = {}; Object.keys(v).forEach(function (t) { out[t] = v[t] / n; });
        return out;
      }
      indexEvents(SOURCE);

      /* Stored preferences */
      function blank() { return { ev: {}, searches: [], recent: [], saved: [], liked: [], explored: {} }; }
      function load() {
        try { return Object.assign(blank(), JSON.parse(window.localStorage.getItem(KEY)) || {}); }
        catch (e) { return blank(); }
      }
      let state = load();
      function persist() {
        try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
        document.dispatchEvent(new CustomEvent("festora:discover-changed"));
      }

      /* Part 1: each view, like, save and registration goes to the Interactions sheet.
         Only signed-in visitors are logged. Failures are ignored so browsing is never blocked. */
      const LOGGED_KINDS = { view: 1, like: 1, save: 1, register: 1 };
      function logInteraction(id, kind) {
        if (!LOGGED_KINDS[kind]) return;
        if (window.festoraActivity) {
          const e = BY_ID[id];
          if (e) window.festoraActivity.log(e, kind === "register" ? "registration" : kind);
          return;
        }
        if (!window.festoraBackend || !window.festoraUserInfo) return;
        const info = window.festoraUserInfo();
        const e = BY_ID[id];
        if (!info.email || !e) return;
        window.festoraBackend("logInteraction", {
          email: info.email, userCategory: info.userCategory,
          eventId: id, eventTitle: e.title, eventCategory: e.category, kind: kind
        }).catch(function () {});
      }

      function interact(id, kind) {
        if (!BY_ID[id]) return;
        mlLearn(id, WEIGHTS[kind]);
        state.ev[id] = (state.ev[id] || 0) + WEIGHTS[kind];
        persist();
        logInteraction(id, kind);
      }

      function exploreCategory(category) {
        if (!category || state.explored[category]) return;
        state.explored[category] = true;
        EVENTS.filter(function (e) { return e.category === category; }).forEach(function (e) {
          state.ev[e.id] = (state.ev[e.id] || 0) + WEIGHTS.explore;
        });
        persist();
      }

      /* Build the visitor profile and rank events against it */
      function profile() {
        const p = {};
        Object.keys(state.ev).forEach(function (id) { if (BY_ID[id]) addInto(p, BY_ID[id].vec, state.ev[id]); });
        state.searches.forEach(function (q) { addInto(p, vectorize(tokens(q)), WEIGHTS.search); });
        return normalize(p);
      }
      function hasProfile() { return Object.keys(state.ev).length > 0 || state.searches.length > 0; }

      /* ML features for one event against the visitor's history */
      function mlRow(e, p, q, totalW) {
        let nn = 0, catW = 0;
        Object.keys(state.ev).forEach(function (id) {
          const o = BY_ID[id];
          if (!o || id === e.id) return;
          if (state.ev[id] >= 1) nn = Math.max(nn, dot(o.vec, e.vec));
          if (o.category === e.category) catW += state.ev[id];
        });
        return window.FestoraML.featurize({
          sim: p ? dot(p, e.vec) : 0, nn: nn,
          cat: totalW > 0 ? catW / totalW : 0,
          qsim: q ? dot(q, e.vec) : 0,
          live: e.status === "live", dateText: e.date, seats: null,
          seen: (state.ev[e.id] || 0) >= 3
        });
      }
      function mlContext() {
        const p = hasProfile() ? profile() : null;
        const qv = {};
        state.searches.forEach(function (s) { addInto(qv, vectorize(tokens(s)), 1); });
        const q = state.searches.length ? normalize(qv) : null;
        let totalW = 0;
        Object.keys(state.ev).forEach(function (id) { if (BY_ID[id]) totalW += state.ev[id]; });
        return { p: p, q: q, totalW: totalW };
      }
      function mlLearn(id, weight) {
        const e = BY_ID[id];
        if (!window.FestoraML || !e) return;
        const c = mlContext();
        const examples = [{ x: mlRow(e, c.p, c.q, c.totalW), y: 1 }];
        const pool = EVENTS.filter(function (o) { return o.id !== id && !state.ev[o.id]; });
        for (let i = 0; i < 3 && pool.length; i++) {
          const o = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
          examples.push({ x: mlRow(o, c.p, c.q, c.totalW), y: 0 });
        }
        window.FestoraML.learn(examples, Math.min(1, weight / 3));
      }

      /* Categories the visitor has registered for (Gaming and Esports are treated as one) */
      function categoryAliases(c) {
        if (c === "Gaming" || c === "Esports") return ["Gaming", "Esports"];
        if (c === "Hackathon" || c === "Hackathons") return ["Hackathons", "Hackathon"];
        return [c];
      }
      function registeredInterests() {
        const info = window.festoraUserInfo ? window.festoraUserInfo() : { email: "" };
        if (!info.email) return [];
        let regs = [];
        try { regs = JSON.parse(window.localStorage.getItem("festora:regs:" + info.email)) || []; } catch (e) {}
        const found = {};
        regs.forEach(function (r) {
          const match = EVENTS.filter(function (e) { return e.title === r.title; })[0];
          const category = r.category || (match ? match.category : "");
          if (category) categoryAliases(category).forEach(function (c) { found[c] = true; });
        });
        return Object.keys(found);
      }

      function recommend(k, exclude) {
        if (window.FestoraML) {
          const c = mlContext();
          const cands = EVENTS.filter(function (e) { return e.id !== exclude; }).map(function (e) {
            return { ref: e, x: mlRow(e, c.p, c.q, c.totalW), vec: e.vec };
          });
          /* Part 3: blend the on-device score with the server's score from both sheets
             (60% on-device, 40% server). Without server scores, the on-device order is used. */
          const serverScores = window.festoraServerScores || {};
          const blended = window.FestoraML.rank(cands, cands.length).map(function (r) {
            const hasServer = Object.keys(serverScores).length > 0;
            const s = serverScores[r.ref.id] || 0;
            return { e: r.ref, score: hasServer ? 0.6 * r.p + 0.4 * s : r.p, why: r.why };
          });
          const ranked = blended.sort(function (a, b) { return b.score - a.score; });
          const interests = registeredInterests();
          if (interests.length) {
            const matching = ranked.filter(function (r) { return interests.indexOf(r.e.category) !== -1; });
            if (matching.length) return matching.slice(0, k);
          }
          return ranked.slice(0, k);
        }
        const p = hasProfile() ? profile() : null;
        const ranked = EVENTS.filter(function (e) { return e.id !== exclude; }).map(function (e) {
          const score = p ? dot(p, e.vec) : (e.status === "live" ? 1 : 0.5);
          return { e: e, score: score };
        }).sort(function (a, b) { return b.score - a.score; });
        return ranked.slice(0, k);
      }

      function similarTo(id, k) {
        const cur = BY_ID[id];
        return EVENTS.filter(function (e) { return e.id !== id; })
          .map(function (e) { return { e: e, score: dot(cur.vec, e.vec) }; })
          .sort(function (a, b) { return b.score - a.score; })
          .slice(0, k).map(function (r) { return r.e; });
      }

      /* ---------- Rendering helpers ---------- */
      function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
      }
      function icon(name) { const s = el("span", "material-symbols-outlined", name); s.setAttribute("aria-hidden", "true"); return s; }
      function mediaFor(ev) { return window.festoraMedia ? window.festoraMedia(ev) : ""; }

      function card(ev) {
        const article = el("article", "rail-card");
        article.tabIndex = 0;
        article.setAttribute("role", "link");
        article.dataset.id = ev.id;

        const media = el("div", "rail-card__media");
        const src = mediaFor(ev);
        if (src) {
          const img = el("img");
          img.src = src;
          img.alt = ev.title;
          img.loading = "lazy";
          img.decoding = "async";
          img.addEventListener("error", function () { window.posterFallback(img); });
          media.appendChild(img);
        }
        article.appendChild(media);

        const body = el("div", "rail-card__body");
        body.appendChild(el("span", "pill pill--pale", ev.category));
        body.appendChild(el("h4", "", ev.title));
        body.appendChild(el("p", "rail-card__meta", [ev.date, ev.venue].filter(Boolean).join(" · ")));

        const foot = el("div", "rail-card__foot");
        foot.appendChild(el("span", "rail-status" + (ev.status === "live" ? " is-live" : ""), ev.status === "live" ? "Live now" : "Upcoming"));
        const save = el("button", "rail-save");
        save.type = "button";
        save.setAttribute("aria-label", "Save " + ev.title);
        save.setAttribute("aria-pressed", String(state.saved.indexOf(ev.id) !== -1));
        save.appendChild(icon("bookmark"));
        save.addEventListener("click", function (event) {
          event.stopPropagation();
          toggleSave(ev.id);
        });
        foot.appendChild(save);
        body.appendChild(foot);
        article.appendChild(body);
        return article;
      }

      function fillTrack(track, events) {
        track.replaceChildren.apply(track, events.map(card));
      }

      function rail(id, title, subtitle, events) {
        const wrap = el("section", "rail");
        wrap.dataset.rail = id;
        const head = el("div", "rail-head");
        const titles = el("div");
        titles.appendChild(el("h3", "", title));
        if (subtitle) titles.appendChild(el("p", "", subtitle));
        head.appendChild(titles);

        const controls = el("div", "rail-controls");
        const prev = el("button", "rail-btn");
        prev.type = "button";
        prev.setAttribute("aria-label", "Scroll " + title + " back");
        prev.appendChild(icon("chevron_left"));
        const next = el("button", "rail-btn");
        next.type = "button";
        next.setAttribute("aria-label", "Scroll " + title + " forward");
        next.appendChild(icon("chevron_right"));
        controls.appendChild(prev);
        controls.appendChild(next);
        head.appendChild(controls);
        wrap.appendChild(head);

        const track = el("div", "rail-track");
        track.tabIndex = 0;
        track.setAttribute("aria-label", title);
        fillTrack(track, events);
        wrap.appendChild(track);

        const step = function (dir) { track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: "smooth" }); };
        prev.addEventListener("click", function () { step(-1); });
        next.addEventListener("click", function () { step(1); });
        track.addEventListener("keydown", function (event) {
          if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
          if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
        });

        /* Mouse drag (touch uses native swipe) */
        let dragging = false, moved = false, startX = 0, startLeft = 0;
        track.addEventListener("pointerdown", function (event) {
          if (event.pointerType !== "mouse") return;
          dragging = true; moved = false;
          startX = event.clientX; startLeft = track.scrollLeft;
        });
        window.addEventListener("pointermove", function (event) {
          if (!dragging) return;
          const dx = event.clientX - startX;
          if (Math.abs(dx) > 5) { moved = true; track.classList.add("is-dragging"); }
          track.scrollLeft = startLeft - dx;
        });
        window.addEventListener("pointerup", function () {
          if (!dragging) return;
          dragging = false;
          track.classList.remove("is-dragging");
        });
        track.addEventListener("click", function (event) {
          if (moved) { event.stopPropagation(); event.preventDefault(); moved = false; }
        }, true);

        /* Opening an event from the track */
        track.addEventListener("click", function (event) {
          const target = event.target.closest(".rail-card");
          if (target && !event.target.closest(".rail-save")) openEvent(target.dataset.id);
        });
        track.addEventListener("keydown", function (event) {
          if ((event.key === "Enter" || event.key === " ") && event.target.classList.contains("rail-card")) {
            event.preventDefault();
            openEvent(event.target.dataset.id);
          }
        });

        /* Scrolling a rail counts as exploring its categories */
        track.addEventListener("scroll", function () {
          events.forEach(function (ev) { exploreCategory(ev.category); });
        }, { once: true, passive: true });

        return wrap;
      }

      function scrollPositions() {
        const map = {};
        document.querySelectorAll("#disc-rails .rail").forEach(function (r) {
          const t = r.querySelector(".rail-track");
          if (t) map[r.dataset.rail] = t.scrollLeft;
        });
        return map;
      }

      function renderRails(query) {
        const host = document.getElementById("disc-rails");
        const positions = scrollPositions();
        host.replaceChildren();

        if (query) {
          const q = tokens(query);
          const matches = EVENTS.filter(function (e) {
            const hay = e.tokens.join(" ") + " " + e.title.toLowerCase();
            return q.every(function (t) { return hay.indexOf(t) !== -1; });
          });
          host.appendChild(rail("results", "Results for \u201C" + query + "\u201D", matches.length + " event" + (matches.length === 1 ? "" : "s") + " found", matches.length ? matches : []));
          if (!matches.length) host.appendChild(el("p", "rail-note", "No events match that search yet. Try a category such as Hackathons, Esports, Sports, or University."));
          return;
        }

        const live = EVENTS.filter(function (e) { return e.status === "live"; });
        const upcoming = EVENTS.filter(function (e) { return e.status !== "live"; });
        const byCategory = function (cats) { return EVENTS.filter(function (e) { return cats.indexOf(e.category) !== -1; }); };
        const fromIds = function (ids) { return ids.map(function (id) { return BY_ID[id]; }).filter(Boolean); };

        const sections = [
          rail("recommended", "Recommended for you",
               hasProfile() ? "Based on what you have viewed, saved, and searched" : "Explore a few events to personalise this row",
               recommend(8).map(function (r) { return r.e; })),
          rail("trending", "Trending now", "Live events first, then what is coming up", live.concat(upcoming)),
          rail("upcoming", "Upcoming events", "Dates, venues and registration status", upcoming),
          rail("sports", "Sports & Esports", "Cricket, chess, padel, and BGMI", byCategory(["Sports", "Esports"])),
          rail("tech", "Tech & Hackathons", "Hackathons and coding events across Tamil Nadu", byCategory(["Hackathons"])),
          rail("university", "University events", "Campus and institute events", byCategory(["University"]))
        ];
        /* Every event in the visitor's registered categories, in one row (e.g. all gaming events) */
        const interests = registeredInterests();
        if (interests.length) {
          sections.splice(1, 0, rail("interest", "All events in your interests",
            "Everything in the categories you registered for: " + interests.join(", "),
            EVENTS.filter(function (e) { return interests.indexOf(e.category) !== -1; })));
        }
        const community = EVENTS.filter(function (e) { return e.community; });
        if (community.length) sections.push(rail("community", "Community events", "Created by FESTORA members", community));
        if (state.recent.length) sections.push(rail("recent", "Recently viewed", "Pick up where you left off", fromIds(state.recent)));
        if (state.saved.length) sections.push(rail("saved", "Saved events", "Your bookmarks", fromIds(state.saved)));

        sections.forEach(function (s) { host.appendChild(s); });

        requestAnimationFrame(function () {
          host.querySelectorAll(".rail").forEach(function (r) {
            const t = r.querySelector(".rail-track");
            if (t && positions[r.dataset.rail]) t.scrollLeft = positions[r.dataset.rail];
          });
        });
      }

      /* ---------- Saving and liking ---------- */
      function toggleSave(id) {
        const i = state.saved.indexOf(id);
        if (i === -1) { state.saved.unshift(id); interact(id, "save"); }
        else { state.saved.splice(i, 1); }
        persist();
        renderRails(currentQuery());
        refreshButtons(id);
      }

      function toggleLike(id) {
        const i = state.liked.indexOf(id);
        if (i === -1) { state.liked.unshift(id); interact(id, "like"); }
        else { state.liked.splice(i, 1); }
        persist();
        refreshButtons(id);
      }

      function refreshButtons(id) {
        const saved = state.saved.indexOf(id) !== -1;
        const liked = state.liked.indexOf(id) !== -1;
        const saveBtn = document.getElementById("em-save");
        const likeBtn = document.getElementById("em-like");
        saveBtn.setAttribute("aria-pressed", String(saved));
        saveBtn.querySelector("span:last-child").textContent = saved ? "Saved" : "Save";
        likeBtn.setAttribute("aria-pressed", String(liked));
        likeBtn.querySelector("span:last-child").textContent = liked ? "Liked" : "Like";
      }

      /* ---------- Event page ---------- */
      const modal = document.getElementById("event-modal");

      /* Address-bar updates. In an embedded preview (about:srcdoc, cross-origin frames)
         the browser refuses history changes whose URL belongs to another origin.
         That refusal is caught here so the event page still opens and closes normally;
         the shareable link simply isn't written in that environment. */
      function setEventHash(hash, replace) {
        const url = hash || (location.pathname + location.search);
        try {
          if (replace) history.replaceState(null, "", url);
          else history.pushState(null, "", url);
        } catch (err) {
          /* Sandboxed or cross-origin document: keep the page working without a new URL. */
        }
      }
      let openId = null;

      function miniRail(host, events) {
        host.replaceChildren();
        events.forEach(function (e) { host.appendChild(card(e)); });
      }

      function openEvent(id, fromHash) {
        const ev = BY_ID[id];
        if (!ev) return;
        openId = id;
        interact(id, "view");
        state.recent = [id].concat(state.recent.filter(function (x) { return x !== id; })).slice(0, 12);
        persist();

        document.getElementById("em-banner").replaceChildren();
        const src = mediaFor(ev);
        if (src) {
          const img = el("img");
          img.src = src;
          img.alt = ev.title;
          img.addEventListener("error", function () { window.posterFallback(img); });
          document.getElementById("em-banner").appendChild(img);
        }
        document.getElementById("em-category").textContent = ev.category;
        document.getElementById("em-status").textContent = ev.status === "live" ? "Live now" : "Upcoming";
        document.getElementById("em-title").textContent = ev.title;
        document.getElementById("em-date").textContent = ev.date || "See source";
        document.getElementById("em-venue").textContent = ev.venue || "See source";
        document.getElementById("em-source").textContent = ev.source || "Official page";
        document.getElementById("em-desc").textContent = ev.desc || "";

        const facts = document.getElementById("em-facts");
        facts.replaceChildren();
        (ev.facts || []).forEach(function (pair) {
          const wrap = el("div");
          wrap.appendChild(el("dt", "", pair[0]));
          wrap.appendChild(el("dd", "", pair[1]));
          facts.appendChild(wrap);
        });

        const link = document.getElementById("em-source-link");
        link.href = ev.url || "#";
        link.hidden = !ev.url;

        miniRail(document.getElementById("em-similar"), similarTo(id, 3));
        miniRail(document.getElementById("em-recommended"), recommend(3, id).map(function (r) { return r.e; }));
        refreshButtons(id);

        modal.hidden = false;
        document.body.style.overflow = "hidden";
        modal.querySelector(".em-card").scrollTop = 0;
        if (!fromHash) setEventHash("#event=" + id, false);
        document.getElementById("em-register").focus();
      }

      function closeEvent(fromHash) {
        if (modal.hidden) return;
        modal.hidden = true;
        document.body.style.overflow = "";
        openId = null;
        if (!fromHash && location.hash.indexOf("#event=") === 0) {
          setEventHash("", true);
        }
        renderRails(currentQuery());
      }

      function currentQuery() { return (document.getElementById("disc-search").value || "").trim(); }

      /* Event page buttons */
      document.getElementById("em-register").addEventListener("click", function () {
        const ev = BY_ID[openId];
        if (!ev || !window.festoraRegister) return;
        window.festoraRegister({ title: ev.title, category: ev.category, date: ev.date, venue: ev.venue,
          status: ev.status === "live" ? "Live now" : "Upcoming", desc: ev.desc, facts: ev.facts || [],
          url: ev.url || "", source: ev.source || "" });
      });
      document.getElementById("em-save").addEventListener("click", function () { if (openId) toggleSave(openId); });
      document.getElementById("em-like").addEventListener("click", function () { if (openId) toggleLike(openId); });
      document.getElementById("em-source-link").addEventListener("click", function () { if (openId) interact(openId, "explore"); });

      modal.addEventListener("click", function (event) {
        if (event.target.closest("[data-em-close]")) closeEvent(false);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !modal.hidden) closeEvent(false);
      });
      window.addEventListener("popstate", function () {
        if (location.hash.indexOf("#event=") === 0) {
          const id = location.hash.slice(7);
          if (BY_ID[id]) openEvent(id, true);
        } else if (!modal.hidden) {
          closeEvent(true);
        }
      });

      /* Registrations count toward the profile */
      document.addEventListener("festora:registered", function (event) {
        const info = (event.detail && event.detail.info) || {};
        const ev = EVENTS.filter(function (e) { return e.title === info.title; })[0];
        if (ev) { interact(ev.id, "register"); }
      });

      /* Search */
      const search = document.getElementById("disc-search");
      let searchTimer = null;
      search.addEventListener("input", function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          const q = currentQuery();
          if (q.length >= 2 && state.searches[0] !== q) {
            state.searches = [q].concat(state.searches.filter(function (x) { return x !== q; })).slice(0, 10);
            persist();
          }
          renderRails(q);
        }, 250);
      });

      /* Category tabs in the live feed also count as exploring */
      document.querySelectorAll("#live-filters .filter-tab").forEach(function (tab) {
        tab.addEventListener("click", function () {
          const f = tab.dataset.filter;
          if (f && f !== "all" && f !== "Football") exploreCategory(f);
        });
      });

      /* Re-rank the recommended row when new server scores arrive */
      document.addEventListener("festora:scores-updated", function () { renderRails(currentQuery()); });

      /* Shared with the hero carousel */
      window.festoraOpenEvent = openEvent;
      window.festoraSetEvents = function (extra) {
        indexEvents((window.FESTORA_LIVE_EVENTS || []).concat(extra || []));
        renderRails(currentQuery());
      };
      window.festoraRecommend = function (k) { return recommend(k).map(function (r) { return r.e; }); };

      /* Open a shared event link on load */
      renderRails("");
      if (location.hash.indexOf("#event=") === 0) openEvent(location.hash.slice(7), true);
    })();
