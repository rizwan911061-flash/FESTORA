/* =====================================================
       AI ASSISTANT
       - Event guidance answered from this page's own content
       - Recommendations: TF-IDF similarity against a visitor
         profile that learns from Like / Not-for-me feedback
       - Optional LLM: set CONFIG.llmEndpoint to your own server
         route. Never put API keys in this file.
       ===================================================== */
    (function () {
      "use strict";

      const CONFIG = {
        llmEndpoint: ""   // e.g. "https://your-server.example.com/chat"
      };

      const STOP = new Set([
        "the","and","for","with","you","your","from","that","this","are","can","how",
        "what","when","where","who","will","into","about","our","all","its","not","out",
        "get","have","has","was","were","one","two","more","any","there","here","just",
        "want","need","find","show","tell","me","my","i","is","it","to","of","in","on",
        "at","be","do","does","an","a","or","if","so","by","as","up","we","they","their",
        "them","us","please","hi","hello","hey","ok","okay","also","some","any",
        "event","events","website","websites","source","sources","get","come","information","info"
      ]);
      const MONTHS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
      const GENERIC = new Set(["hackathon", "esport", "sport", "tournament", "championship", "open", "house", "arena",
        "play", "chess", "cricket", "university", "international", "grandmasters", "state", "level", "event", "fest",
        "india", "chennai", "tamil", "nadu", "coimbatore", "madurai", "trichy", "erode", "salem", "bgmi", "game",
        "live", "upcoming", "padel", "football"]);
      const START_CHIPS = ["Recommend events for me", "Upcoming dates", "How do I register?", "Certificates", "Contact the desk"];

      /* ---------- Text utilities ---------- */
      function stem(w) { return w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w; }

      function tokenize(s) {
        return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
          .filter(function (w) { return w.length > 2 && !STOP.has(w); })
          .map(stem);
      }

      function parseDate(s) {
        const m = s && s.match(/([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})/);
        if (!m) return null;
        const mi = MONTHS.indexOf(m[1].toUpperCase());
        return mi < 0 ? null : new Date(Number(m[3]), mi, Number(m[2]));
      }

      function seatsLeft(status) {
        const m = status.match(/(\d+)/);
        return m ? Number(m[1]) : null;
      }

      function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

      /* ---------- TF-IDF vector math ---------- */
      function buildIdf(docs) {
        const df = {};
        const N = docs.length;
        docs.forEach(function (toks) {
          new Set(toks).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
        });
        const idf = {};
        Object.keys(df).forEach(function (t) { idf[t] = Math.log((N + 1) / (df[t] + 1)) + 1; });
        return idf;
      }

      function vectorize(toks, idf) {
        const tf = {};
        const v = {};
        toks.forEach(function (t) { if (idf[t]) tf[t] = (tf[t] || 0) + 1; });
        let norm = 0;
        Object.keys(tf).forEach(function (t) {
          v[t] = (tf[t] / toks.length) * idf[t];
          norm += v[t] * v[t];
        });
        norm = Math.sqrt(norm) || 1;
        Object.keys(v).forEach(function (t) { v[t] /= norm; });
        return v;
      }

      function addVec(target, vec, weight) {
        Object.keys(vec).forEach(function (t) {
          target[t] = (target[t] || 0) + vec[t] * weight;
        });
      }

      function normalize(vec) {
        let n = 0;
        Object.keys(vec).forEach(function (t) { n += vec[t] * vec[t]; });
        n = Math.sqrt(n) || 1;
        const out = {};
        Object.keys(vec).forEach(function (t) { out[t] = vec[t] / n; });
        return out;
      }

      function dot(a, b) {
        let s = 0;
        Object.keys(a).forEach(function (t) { if (b[t]) s += a[t] * b[t]; });
        return s;
      }

      function sharedTerms(a, b) {
        return Object.keys(a)
          .filter(function (t) { return b[t]; })
          .map(function (t) { return { t: t, w: a[t] * b[t] }; })
          .filter(function (x) { return x.w > 0; })
          .sort(function (x, y) { return y.w - x.w; })
          .slice(0, 2)
          .map(function (x) { return x.t; });
      }

      function unique(list) { return list.filter(function (v, i) { return list.indexOf(v) === i; }); }

      /* ---------- State ---------- */
      const state = {
        events: [],
        eventIdf: {},
        faqs: [],
        faqIdf: {},
        contactText: "",
        profile: {}      // learned visitor preference vector
      };

      function readEvents() {
        return (window.FESTORA_LIVE_EVENTS || []).map(function (ev, i) {
          return {
            id: "live-" + (i + 1),
            el: null,
            title: ev.title,
            category: ev.category || "",
            desc: ev.desc || "",
            dateText: ev.date || "",
            date: parseDate(ev.date),
            venue: ev.venue || "",
            status: ev.status === "live" ? "Live now" : "Upcoming",
            source: ev.source || "",
            url: ev.url || "",
            facts: ev.facts || [],
            titleToks: tokenize(ev.title),
            seats: null,
            tokens: (function () {
              const titleToks = tokenize(ev.title);
              const factToks = tokenize((ev.facts || []).map(function (f) { return f[0] + " " + f[1]; }).join(" "));
              return titleToks.concat(titleToks, titleToks, tokenize([ev.category, ev.desc, ev.venue, ev.source].join(" ")), factToks);
            })()
          };
        });
      }

      function readFaqs() {
        return Array.from(document.querySelectorAll(".faq details")).map(function (d) {
          const q = d.querySelector("summary").childNodes[0].textContent.trim();
          const a = d.querySelector("p").textContent.trim();
          const qTokens = tokenize(q);
          // Questions carry more meaning than answers, so repeat them to weight them higher.
          return { q: q, a: a, tokens: qTokens.concat(qTokens, qTokens, tokenize(a)) };
        });
      }

      function readContact() {
        const lines = Array.from(document.querySelectorAll(".contact-list span:last-child"))
          .map(function (s) { return s.textContent.trim(); });
        return lines.length
          ? "Reach our campus coordination desk at " + lines[0] + " or visit " + lines[1] + "."
          : "";
      }

      function init() {
        state.events = readEvents();
        state.eventIdf = buildIdf(state.events.map(function (e) { return e.tokens; }));
        state.events.forEach(function (e) { e.vec = vectorize(e.tokens, state.eventIdf); });

        state.faqs = readFaqs();
        state.faqIdf = buildIdf(state.faqs.map(function (f) { return f.tokens; }));
        state.faqs.forEach(function (f) { f.vec = vectorize(f.tokens, state.faqIdf); });

        state.contactText = readContact();

        state.kb = buildKnowledge();
        state.kbIdf = buildIdf(state.kb.map(function (c) { return c.tokens; }));
        state.kb.forEach(function (c) { c.vec = vectorize(c.tokens, state.kbIdf); });
      }

      /* ---------- Recommendations ---------- */
      const fb = [];   /* Like / Not-for-me history for the ML model */
      function recommend(k) {
        const hasProfile = Object.keys(state.profile).length > 0;
        const profile = hasProfile ? normalize(state.profile) : {};
        if (window.FestoraML) {
          const cands = state.events.map(function (e) { return { ref: e, x: mlRow(e, profile, hasProfile), vec: e.vec }; });
          return window.FestoraML.rank(cands, k).map(function (r) {
            return { e: r.ref, score: r.p, why: hasProfile ? sharedTerms(profile, r.ref.vec) : [] };
          });
        }
        const ranked = state.events.map(function (e) {
          const sim = hasProfile ? dot(profile, e.vec) : 0;
          const scarcity = e.seats !== null && e.seats <= 15 ? 0.08 : 0;
          return {
            e: e,
            score: sim + scarcity,
            why: hasProfile ? sharedTerms(profile, e.vec) : []
          };
        }).sort(function (a, b) { return b.score - a.score; });
        return ranked.slice(0, k);
      }

      function mlRow(e, profile, hasProfile) {
        let nn = 0, likes = 0, dislikes = 0, seen = false;
        fb.forEach(function (f) {
          if (f.e === e) { seen = true; return; }
          if (f.e.category === e.category) { if (f.liked) likes++; else dislikes++; }
          if (f.liked) nn = Math.max(nn, dot(f.e.vec, e.vec));
        });
        const sim = hasProfile ? dot(profile, e.vec) : 0;
        return window.FestoraML.featurize({
          sim: sim, nn: nn,
          cat: fb.length ? Math.max(0, likes - 0.5 * dislikes) / fb.length : 0,
          qsim: sim, live: e.status === "Live now", dateText: e.dateText, seats: e.seats, seen: seen
        });
      }

      function recommendationReply(lead) {
        return {
          text: lead,
          cards: recommend(3).map(function (r) { return { e: r.e, why: r.why }; })
        };
      }

      /* ---------- Knowledge base: all page content + live events ---------- */
      const KB_SELECTOR = [
        "h1", "h2", "h3", "h4", "p", "li", "dt", "dd", "blockquote",
        ".eyebrow", ".pill", ".countdown__time",
        ".cert-body p", ".cert-foot p", ".cert-sign p",
        ".preview h3", ".preview p", ".preview__foot span",
        ".float-card__title", ".float-card__meta", ".float-card__foot span",
        ".contact-list span:last-child", ".footer-brand p", ".footer-links nav a", ".footer-bottom span",
        ".feature h3", ".feature p", ".step h3", ".step p",
        ".bento-card h3", ".bento-card p", ".testimonial blockquote", ".author h3", ".author p",
        ".upcoming-card h3", ".upcoming-card p", ".upcoming-card__date"
      ].join(", ");

      function buildKnowledge() {
        const roots = Array.from(document.querySelectorAll("main > section, footer"))
          .filter(function (s) { return s.id !== "events" && s.id !== "faq" && s.id !== "schedule" && s.id !== "voices"; });
        const seen = new Set();
        const chunks = [];

        roots.forEach(function (root) {
          const heading = root.querySelector("h2") ? root.querySelector("h2").textContent.trim() : (root.id || "FESTORA");
          root.querySelectorAll(".stats > div").forEach(function (box) {
            const text = Array.from(box.children).map(function (c) { return c.textContent.trim(); }).join(" ");
            if (text && !seen.has(text)) {
              seen.add(text);
              chunks.push({ label: heading, text: text, tokens: tokenize(heading + " " + text) });
            }
          });
          root.querySelectorAll(KB_SELECTOR).forEach(function (node) {
            if (node.closest(".chat-panel, .auth-modal, .toast, .live-locked, .stats")) return;
            const text = node.textContent.replace(/\s+/g, " ").trim();
            if (text.length < 15 || seen.has(text)) return;
            seen.add(text);
            chunks.push({ label: heading, text: text, tokens: tokenize(heading + " " + text) });
          });
        });

        /* Live events and sports listings, including their sources */
        (window.FESTORA_LIVE_EVENTS || []).forEach(function (ev) {
          const facts = (ev.facts || []).map(function (f) { return f[0] + ": " + f[1]; });
          const text = [ev.title, ev.category, ev.status, ev.date, ev.venue, ev.desc].concat(facts)
            .concat(ev.source ? ["Source: " + ev.source] : []).filter(Boolean).join(". ");
          chunks.push({ label: "Live events", text: text, tokens: tokenize("Live events " + text) });
        });

        return chunks;
      }

      /* ---------- Answer engine ---------- */
      function greeting() {
        return {
          text: "Hi! I'm the FESTORA Assistant. I know every live and upcoming event I have listed across Tamil Nadu: esports, hackathons, sports, and university events. Ask about any event's dates, venue, entry, deadlines, or source, or ask what's happening in a city.",
          chips: START_CHIPS
        };
      }

      function eventDetail(e) {
        const past = e.date && e.date < startOfToday();
        const facts = (e.facts || []).map(function (f) { return f[0] + ": " + f[1]; }).join(". ");
        let text = e.title + ". " + e.status + ". Date: " + e.dateText + ". Venue: " + e.venue + ". " + e.desc +
          (facts ? " " + facts + "." : "") + (e.source ? " Source: " + e.source + "." : "");
        if (past) text += " This date has already passed in the sample listings, so please check for the latest schedule.";
        return { text: text, cards: [{ e: e }] };
      }

      function answer(input) {
        const text = input.trim();
        const q = text.toLowerCase();
        const toks = tokenize(text);
        const qEv = vectorize(toks, state.eventIdf);
        const qFaq = vectorize(toks, state.faqIdf);
        const qKb = vectorize(toks, state.kbIdf);
        const has = function (re) { return re.test(q); };

        const categories = unique(state.events.map(function (e) { return e.category; })).filter(Boolean);
        const catHit = categories.find(function (c) { return toks.indexOf(stem(c.toLowerCase())) !== -1; });

        /* A distinctive word from one event's name (e.g. "CODE-AI", "HackIndia") means that event */
        const named = state.events.map(function (e) {
          return { e: e, n: e.titleToks.filter(function (t) { return !GENERIC.has(t) && /[a-z]/.test(t) && toks.indexOf(t) !== -1; }).length };
        }).filter(function (x) { return x.n > 0; }).sort(function (a, b) { return b.n - a.n; });
        if (named.length) return eventDetail(named[0].e);

        /* Small talk */
        if (has(/^(hi|hello|hey|good (morning|afternoon|evening))\b/)) return greeting();
        if (has(/\b(thanks|thank you|thx)\b/)) {
          return { text: "You're welcome! Anything else you'd like to know about FESTORA events?" };
        }

        /* Contact */
        if (has(/\b(contact|email|phone|reach|address|office|desk|call)\b/)) {
          return {
            text: state.contactText || "Contact details are not listed on this site yet."
          };
        }

        /* Filter the page by category */
        if (has(/\b(show|filter|only|browse|list)\b/) && catHit) {
          const tab = document.querySelector('.filter-tab[data-filter="' + catHit + '"]');
          if (tab) tab.click();
          document.getElementById("events").scrollIntoView({ behavior: "smooth" });
          const matches = state.events.filter(function (e) { return e.category === catHit; });
          return {
            text: "Here are the " + catHit + " events. I've also filtered the event list on the page.",
            cards: matches.map(function (e) { return { e: e }; })
          };
        }
        if (has(/\b(show all|all events)\b/)) {
          const all = document.querySelector('.filter-tab[data-filter="all"]');
          if (all) all.click();
          document.getElementById("events").scrollIntoView({ behavior: "smooth" });
          return { text: "Here are all the events again:", cards: state.events.map(function (e) { return { e: e }; }) };
        }

        /* Recommendations */
        const asksForPicks = has(/recommend|suggest|for me|what should i|which (event|one)|my interests?|i'?m into|i (like|love|enjoy|want)/);
        const isHowQuestion = /^how\b/.test(q) && !has(/for me/);
        if (asksForPicks && !isHowQuestion) {
          const gotInterest = Object.keys(qEv).length > 0;
          if (gotInterest) addVec(state.profile, qEv, 1);
          if (Object.keys(state.profile).length === 0) {
            return {
              text: "Happy to help! What are you into? Pick a category below or describe what you enjoy, such as \"live music\" or \"coding\".",
              chips: categories
            };
          }
          return recommendationReply(gotInterest
            ? "Based on what you've told me, you might enjoy:"
            : "Here are my top picks for you:");
        }

        /* "Tell me about the esports events", "what hackathons are there" */
        if (catHit && has(/\b(tell|about|what|which|any|list|events?|happening|upcoming)\b/) && !has(/\bfootball|soccer\b/)) {
          const inCat = state.events.filter(function (e) { return e.category === catHit; });
          if (inCat.length) {
            return {
              text: "Here are the " + catHit.toLowerCase() + " events I know about:",
              cards: inCat.map(function (e) { return { e: e }; })
            };
          }
        }

        /* A category named on its own, e.g. "Sports", counts as an interest */
        if (catHit && toks.every(function (t) { return t === stem(catHit.toLowerCase()); }) && !has(/\?/)) {
          addVec(state.profile, qEv, 1);
          return recommendationReply("Based on " + catHit + ", you might enjoy:");
        }

        /* Dates and schedule (filtered to a category when one is named) */
        const namesEvent = state.events.some(function (e) { return dot(qEv, e.vec) >= 0.2; });
        if (has(/\b(when|date|dates|upcoming|schedule|next|coming|calendar)\b/) && (catHit || !namesEvent)) {
          const pool = catHit ? state.events.filter(function (e) { return e.category === catHit; }) : state.events;
          const sorted = pool.slice().sort(function (a, b) { return (a.date || 0) - (b.date || 0); });
          if (!sorted.length) return { text: "There are no events listed right now." };
          if (catHit) {
            return {
              text: "Here are the " + catHit.toLowerCase() + " dates, earliest first.",
              cards: sorted.map(function (e) { return { e: e }; })
            };
          }
          return {
            text: "Here's the schedule of live and upcoming events, earliest first.",
            cards: sorted.map(function (e) { return { e: e }; })
          };
        }

        /* Location: "events in Coimbatore", "Tamil Nadu events" */
        const cities = ["chennai", "coimbatore", "madurai", "trichy", "tiruchirappalli", "erode", "salem", "tamil nadu"];
        const city = cities.find(function (c) { return q.indexOf(c) !== -1; });
        if (city) {
          let inPlace = state.events.filter(function (e) {
            const place = (e.venue + " " + e.title).toLowerCase();
            return city === "tamil nadu" ? true : place.indexOf(city) !== -1 || (city === "trichy" && place.indexOf("tiruchirappalli") !== -1);
          });
          const topicHits = inPlace.filter(function (e) {
            return e.titleToks.some(function (t) { return toks.indexOf(t) !== -1; });
          });
          const shown = topicHits.length ? topicHits : inPlace;
          if (shown.length) {
            inPlace = shown;
            return {
              text: city === "tamil nadu"
                ? "Here are all the live and upcoming events I know about across Tamil Nadu:"
                : "Here are the events I know about in " + city.charAt(0).toUpperCase() + city.slice(1) + ":",
              cards: inPlace.map(function (e) { return { e: e }; })
            };
          }
        }

        /* How many ...? */
        if (has(/\bhow many\b|\bnumber of\b|\btotal\b/)) {
          if (catHit) {
            const count = state.events.filter(function (e) { return e.category === catHit; }).length;
            return { text: "There " + (count === 1 ? "is 1 event" : "are " + count + " events") + " in " + catHit + " listed right now." };
          }
          const stats = Array.from(document.querySelectorAll(".stats > div")).map(function (box) {
            return Array.from(box.children).map(function (c) { return c.textContent.trim(); }).join(" ");
          });
          if (stats.length) return { text: "FESTORA's latest impact figures: " + stats.join(". ") + "." };
        }

        /* What is FESTORA? */
        if (has(/^(what is|what's|who is|tell me about|about) (festora|this (site|page|platform)|the platform)\b/) || has(/\bfestora\b$/)) {
          const lead = document.querySelector("#about .lead");
          if (lead) return { text: lead.textContent.trim() };
        }

        /* Help: what the assistant knows */
        if (has(/\b(help|what can you|what do you know|capabilities|what can i ask)\b/)) {
          return {
            text: "I know every event on this site (live Chennai events, sports tournaments, and hackathons), the schedule, certificates, registration steps, stats, sources, and contact details. Try asking about a specific event, a category, or what to join.",
            chips: START_CHIPS
          };
        }

        /* Everything listed */
        if (has(/\b(list (all )?(the )?events|every event|all the events|everything)\b/)) {
          return { text: "Here are all the events I know about:", cards: state.events.map(function (e) { return { e: e }; }) };
        }

        /* Live right now */
        if (has(/\b(live now|live events?|ongoing|happening now|right now|currently live|on now)\b/)) {
          const live = state.events.filter(function (e) { return e.status === "Live now"; });
          if (!live.length) {
            return {
              text: "No events are live right now. Here are the upcoming events.",
              cards: state.events.filter(function (e) { return e.status !== "Live now"; }).map(function (e) { return { e: e }; })
            };
          }
          return { text: "These events are live right now:", cards: live.map(function (e) { return { e: e }; }) };
        }

        /* Football: none listed, so show upcoming events from other categories */
        if (has(/\b(football|soccer)\b/) && !state.events.some(function (e) { return e.category === "Football"; })) {
          return {
            text: "No live or upcoming football events are listed right now. Here are the upcoming events in other categories.",
            cards: state.events.filter(function (e) { return e.status !== "Live now"; }).map(function (e) { return { e: e }; })
          };
        }

        /* Scores for event lookup and FAQ retrieval */
        let bestEv = null, bestEvScore = 0;
        state.events.forEach(function (e) {
          const s = dot(qEv, e.vec);
          if (s > bestEvScore) { bestEvScore = s; bestEv = e; }
        });
        let bestFaq = null, bestFaqScore = 0;
        state.faqs.forEach(function (f) {
          const s = dot(qFaq, f.vec);
          if (s > bestFaqScore) { bestFaqScore = s; bestFaq = f; }
        });

        let bestKb = null, bestKbScore = 0;
        state.kb.forEach(function (c) {
          const s = dot(qKb, c.vec);
          if (s > bestKbScore) { bestKbScore = s; bestKb = c; }
        });

        const eventStrong = bestEv && bestEvScore >= 0.2;

        /* "Where do the events come from?" (general question, not about one event) */
        if (has(/\b(sources?|websites?|which (sites?|pages?))\b/) && !eventStrong) {
          const names = unique(state.events.map(function (e) { return e.source; }).filter(Boolean));
          return { text: "Event information comes from these official sources: " + names.join(", ") + ". Each event card links to its source." };
        }

        const candidates = [];
        if (eventStrong) candidates.push({ score: bestEvScore, run: function () { return eventDetail(bestEv); } });
        if (bestFaq && bestFaqScore >= 0.12) candidates.push({ score: bestFaqScore, run: function () { return { text: bestFaq.a }; } });
        if (bestKb && bestKbScore >= 0.2) candidates.push({ score: bestKbScore, run: function () { return { text: bestKb.text }; } });

        if (candidates.length) {
          candidates.sort(function (x, y) { return y.score - x.score; });
          return candidates[0].run();
        }

        return {
          text: "I'm not sure about that one yet. I can recommend events, share dates and venues, or answer questions about registration, certificates, and hosting events.",
          chips: START_CHIPS
        };
      }

      /* Optional server-backed LLM. Returns null if unavailable, so the local engine answers instead. */
      async function askLLM(message) {
        if (!CONFIG.llmEndpoint) return null;
        try {
          const res = await fetch(CONFIG.llmEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: message,
              events: state.events.map(function (e) {
                return { title: e.title, category: e.category, date: e.dateText, venue: e.venue, status: e.status, desc: e.desc };
              }),
              faqs: state.faqs.map(function (f) { return { q: f.q, a: f.a }; })
            })
          });
          if (!res.ok) return null;
          const data = await res.json();
          return data.reply || null;
        } catch (err) {
          return null;
        }
      }

      /* ---------- UI ---------- */
      const fab = document.getElementById("chat-fab");
      const panel = document.getElementById("chat-panel");
      const closeBtn = document.getElementById("chat-close");
      const log = document.getElementById("chat-log");
      const chipsEl = document.getElementById("chat-chips");
      const form = document.getElementById("chat-form");
      const input = document.getElementById("chat-input");
      let greeted = false;

      function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function scrollLog() { log.scrollTop = log.scrollHeight; }

      function showUser(text) {
        log.appendChild(el("div", "chat-msg is-user", text));
        scrollLog();
      }

      function setChips(list) {
        chipsEl.innerHTML = "";
        (list || []).forEach(function (label) {
          const b = el("button", "chat-chip", label);
          b.type = "button";
          b.addEventListener("click", function () { send(label); });
          chipsEl.appendChild(b);
        });
      }

      function miniButton(label, handler, primary) {
        const b = el("button", "chat-mini" + (primary ? " chat-mini--primary" : ""), label);
        b.type = "button";
        b.addEventListener("click", handler);
        return b;
      }

      function eventCard(item) {
        const e = item.e;
        const wrap = el("div", "chat-card");
        wrap.appendChild(el("strong", "", e.title));
        wrap.appendChild(el("span", "chat-card__meta", [e.dateText, e.venue].filter(Boolean).join(" · ")));
        if (item.why && item.why.length) {
          wrap.appendChild(el("span", "chat-card__why", "Matches your interest in: " + item.why.join(", ")));
        }
        const actions = el("div", "chat-card__actions");
        actions.appendChild(miniButton("View", function () { revealEvent(e); }, true));
        actions.appendChild(miniButton("Like", function () { feedback(e, true); }));
        actions.appendChild(miniButton("Not for me", function () { feedback(e, false); }));
        if (e.url) {
          const src = el("a", "chat-mini", "Source");
          src.href = e.url;
          src.target = "_blank";
          src.rel = "noopener noreferrer";
          actions.appendChild(src);
        }
        wrap.appendChild(actions);
        return wrap;
      }

      function revealEvent(e) {
        if (!e.el) {
          document.getElementById("events").scrollIntoView({ behavior: "smooth" });
          return;
        }
        if (e.el.hidden) {
          const all = document.querySelector('.filter-tab[data-filter="all"]');
          if (all) all.click();
        }
        e.el.scrollIntoView({ behavior: "smooth", block: "center" });
        e.el.classList.remove("spotlight");
        void e.el.offsetWidth;
        e.el.classList.add("spotlight");
      }

      function feedback(e, liked) {
        if (window.FestoraML) {
          const hp = Object.keys(state.profile).length > 0;
          window.FestoraML.learn([{ x: mlRow(e, hp ? normalize(state.profile) : {}, hp), y: liked ? 1 : 0 }], 1);
        }
        fb.push({ e: e, liked: liked });
        addVec(state.profile, e.vec, liked ? 1 : -0.5);
        const reply = liked
          ? "Noted! I'll look for more events like \"" + e.title + "\"."
          : "Got it. I'll show fewer events like \"" + e.title + "\".";
        showBot({ text: reply });
        showBot(recommendationReply("Updated picks for you:"));
      }

      function showBot(res) {
        const group = el("div", "chat-msg--bot-group");
        group.appendChild(el("div", "chat-msg is-bot", res.text));
        if (res.cards && res.cards.length) {
          res.cards.forEach(function (c) { group.appendChild(eventCard(c)); });
        }
        log.appendChild(group);
        setChips(res.chips || []);
        scrollLog();
      }

      function showTyping() {
        const t = el("div", "chat-typing");
        t.setAttribute("aria-label", "Assistant is typing");
        t.appendChild(el("span")); t.appendChild(el("span")); t.appendChild(el("span"));
        log.appendChild(t);
        scrollLog();
        return t;
      }

      function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

      async function send(message) {
        const text = message.trim();
        if (!text) return;
        showUser(text);
        setChips([]);
        const typing = showTyping();

        await wait(450 + Math.min(text.length, 120) * 4);

        let res = null;
        const remote = await askLLM(text);
        if (remote) res = { text: remote };
        if (!res) res = answer(text);

        typing.remove();
        showBot(res);
      }

      function open() {
        panel.hidden = false;
        fab.setAttribute("aria-expanded", "true");
        fab.classList.add("is-open");
        if (!greeted) {
          greeted = true;
          showBot(greeting());
        }
        setTimeout(function () { input.focus(); }, 80);
      }

      function close() {
        panel.hidden = true;
        fab.setAttribute("aria-expanded", "false");
        fab.classList.remove("is-open");
      }

      fab.addEventListener("click", function () {
      if (!panel.hidden) { close(); return; }
      if (window.festoraGate) { window.festoraGate(open); return; }
      open();
    });
      closeBtn.addEventListener("click", close);
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !panel.hidden) close();
      });
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        const value = input.value;
        input.value = "";
        send(value);
      });

      init();
    })();
