/* Live events feed: members-only, one combined list with filters.
       Each card shows an image, the location, and a link to its named source.
       Data comes from window.FESTORA_LIVE_EVENTS. */
    (function () {
      "use strict";

      let events = window.FESTORA_LIVE_EVENTS || [];
      const lockedEl = document.getElementById("live-locked");
      const contentEl = document.getElementById("live-content");
      const signInBtn = document.getElementById("live-signin");
      const tabs = document.querySelectorAll("#live-filters .filter-tab");
      const nowGrid = document.getElementById("live-now");
      const nowEmpty = document.getElementById("live-now-empty");
      const upGrid = document.getElementById("live-upcoming");
      const upEmpty = document.getElementById("live-upcoming-empty");
      const otherTitle = document.getElementById("live-other-title");

      const otherGrid = document.getElementById("live-other");

      let filter = "all";
      let unlocked = false;

      /* Event photos (embedded). Used when an event sets "photo". */
      const PHOTO = {"hacker": "images/hacker.jpg", "chess": "images/chess.jpg", "pubg": "images/pubg.jpg", "padel": "images/padel.jpg", "cricket": "images/cricket.jpg", "concert": "images/concert.jpg", "football": "images/football.jpg", "banner": "images/banner.jpg", "hello": "images/hello.jpg", "openhouse": "images/openhouse.jpg", "freefire": "images/freefire.jpg", "marathon": "images/marathon.jpg", "nebula": "images/nebula.jpg"};

      /* Original illustrations for each event type (inline SVG, no external files) */
      const ART = {"chess": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><rect x=\"100\" y=\"22\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"118\" y=\"22\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"136\" y=\"22\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"154\" y=\"22\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"172\" y=\"22\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"190\" y=\"22\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"208\" y=\"22\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"226\" y=\"22\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"100\" y=\"40\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"118\" y=\"40\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"136\" y=\"40\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"154\" y=\"40\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"172\" y=\"40\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"190\" y=\"40\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"208\" y=\"40\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"226\" y=\"40\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"100\" y=\"58\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"118\" y=\"58\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"136\" y=\"58\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"154\" y=\"58\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"172\" y=\"58\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"190\" y=\"58\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"208\" y=\"58\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"226\" y=\"58\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"100\" y=\"76\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"118\" y=\"76\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"136\" y=\"76\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"154\" y=\"76\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"172\" y=\"76\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"190\" y=\"76\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"208\" y=\"76\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"226\" y=\"76\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"100\" y=\"94\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"118\" y=\"94\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"136\" y=\"94\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"154\" y=\"94\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"172\" y=\"94\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"190\" y=\"94\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"208\" y=\"94\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"226\" y=\"94\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"100\" y=\"112\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"118\" y=\"112\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"136\" y=\"112\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"154\" y=\"112\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"172\" y=\"112\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"190\" y=\"112\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"208\" y=\"112\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"226\" y=\"112\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"100\" y=\"130\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"118\" y=\"130\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"136\" y=\"130\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"154\" y=\"130\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"172\" y=\"130\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"190\" y=\"130\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"208\" y=\"130\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"226\" y=\"130\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"100\" y=\"148\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"118\" y=\"148\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"136\" y=\"148\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"154\" y=\"148\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"172\" y=\"148\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"190\" y=\"148\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"208\" y=\"148\" width=\"18\" height=\"18\" fill=\"#36454F\" opacity=\"0.85\"/><rect x=\"226\" y=\"148\" width=\"18\" height=\"18\" fill=\"#F28500\" opacity=\"0.9\"/><rect x=\"100\" y=\"22\" width=\"144\" height=\"144\" fill=\"none\" stroke=\"#fcefdf\" stroke-width=\"2\"/><g fill=\"#fcefdf\" stroke=\"#36454F\" stroke-width=\"1.5\"><ellipse cx=\"172\" cy=\"130\" rx=\"14\" ry=\"4\"/><rect x=\"164\" y=\"104\" width=\"16\" height=\"24\" rx=\"3\"/><rect x=\"160\" y=\"92\" width=\"24\" height=\"12\" rx=\"3\"/><rect x=\"168\" y=\"78\" width=\"8\" height=\"14\"/><rect x=\"163\" y=\"74\" width=\"18\" height=\"4\"/><rect x=\"170\" y=\"66\" width=\"4\" height=\"10\"/><rect x=\"166\" y=\"70\" width=\"12\" height=\"3\"/></g></svg>", "cricket": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><rect x=\"60\" y=\"112\" width=\"200\" height=\"22\" rx=\"4\" fill=\"#F28500\" opacity=\"0.25\"/><g fill=\"#fcefdf\"><rect x=\"140\" y=\"62\" width=\"6\" height=\"58\" rx=\"2\"/><rect x=\"154\" y=\"62\" width=\"6\" height=\"58\" rx=\"2\"/><rect x=\"168\" y=\"62\" width=\"6\" height=\"58\" rx=\"2\"/><rect x=\"134\" y=\"56\" width=\"46\" height=\"5\" rx=\"2\"/></g><circle cx=\"240\" cy=\"96\" r=\"13\" fill=\"#b5523b\" stroke=\"#fcefdf\" stroke-width=\"1.5\"/><path d=\"M232 92 Q240 96 232 100 M248 92 Q240 96 248 100\" stroke=\"#fcefdf\" fill=\"none\" stroke-width=\"1\"/></svg>", "padel": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><rect x=\"70\" y=\"36\" width=\"180\" height=\"108\" rx=\"6\" fill=\"none\" stroke=\"#fcefdf\" stroke-width=\"2\"/><line x1=\"160\" y1=\"36\" x2=\"160\" y2=\"144\" stroke=\"#fcefdf\" stroke-width=\"2\"/><line x1=\"70\" y1=\"90\" x2=\"250\" y2=\"90\" stroke=\"#fcefdf\" stroke-width=\"1\" opacity=\"0.6\"/><line x1=\"110\" y1=\"36\" x2=\"110\" y2=\"144\" stroke=\"#fcefdf\" stroke-width=\"1\" opacity=\"0.5\"/><line x1=\"210\" y1=\"36\" x2=\"210\" y2=\"144\" stroke=\"#fcefdf\" stroke-width=\"1\" opacity=\"0.5\"/><g transform=\"rotate(-18 112 90)\"><ellipse cx=\"112\" cy=\"78\" rx=\"20\" ry=\"26\" fill=\"none\" stroke=\"#F28500\" stroke-width=\"5\"/><rect x=\"109\" y=\"103\" width=\"6\" height=\"26\" rx=\"3\" fill=\"#F28500\"/></g><circle cx=\"232\" cy=\"66\" r=\"8\" fill=\"#F28500\" stroke=\"#fcefdf\"/></svg>", "esports": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><path d=\"M118 70 Q160 58 202 70 Q222 74 224 96 L220 116 Q217 126 205 124 L188 112 L132 112 L115 124 Q103 126 100 116 L96 96 Q98 74 118 70 Z\" fill=\"#fcefdf\" opacity=\"0.92\" stroke=\"#36454F\" stroke-width=\"1.5\"/><g stroke=\"#008C8C\" stroke-width=\"5\" stroke-linecap=\"round\"><line x1=\"122\" y1=\"88\" x2=\"122\" y2=\"104\"/><line x1=\"114\" y1=\"96\" x2=\"130\" y2=\"96\"/></g><g fill=\"#F28500\"><circle cx=\"198\" cy=\"92\" r=\"5\"/><circle cx=\"210\" cy=\"100\" r=\"5\"/><circle cx=\"186\" cy=\"100\" r=\"5\"/><circle cx=\"198\" cy=\"108\" r=\"5\"/></g><g fill=\"none\" stroke=\"#F28500\" stroke-width=\"1.5\" opacity=\"0.7\"><path d=\"M60 40 L60 30 L70 30\"/><path d=\"M260 40 L260 30 L250 30\"/><path d=\"M60 140 L60 150 L70 150\"/><path d=\"M260 140 L260 150 L250 150\"/></g></svg>", "hackathon": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><rect x=\"104\" y=\"38\" width=\"112\" height=\"78\" rx=\"8\" fill=\"#36454F\" stroke=\"#F28500\" stroke-width=\"2\"/><rect x=\"112\" y=\"46\" width=\"96\" height=\"62\" rx=\"4\" fill=\"#2B3840\"/><rect x=\"88\" y=\"118\" width=\"144\" height=\"10\" rx=\"5\" fill=\"#F28500\"/><rect x=\"140\" y=\"121\" width=\"40\" height=\"4\" rx=\"2\" fill=\"#008C8C\"/><text x=\"160\" y=\"84\" text-anchor=\"middle\" font-family=\"monospace\" font-size=\"24\" font-weight=\"700\" fill=\"#F28500\">&lt;/&gt;</text><g fill=\"#fcefdf\" opacity=\"0.7\"><rect x=\"120\" y=\"98\" width=\"30\" height=\"3\" rx=\"1.5\"/><rect x=\"120\" y=\"60\" width=\"18\" height=\"3\" rx=\"1.5\"/><rect x=\"184\" y=\"60\" width=\"16\" height=\"3\" rx=\"1.5\"/></g><circle cx=\"250\" cy=\"48\" r=\"10\" fill=\"none\" stroke=\"#F28500\" stroke-width=\"2\"/><path d=\"M247 58 L253 58 M248 62 L252 62\" stroke=\"#F28500\" stroke-width=\"2\"/></svg>", "culture": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 320 180\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2B3840\"/><stop offset=\"1\" stop-color=\"#008C8C\"/></linearGradient><radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.45\" r=\"0.6\"><stop offset=\"0\" stop-color=\"#F28500\" stop-opacity=\"0.45\"/><stop offset=\"1\" stop-color=\"#F28500\" stop-opacity=\"0\"/></radialGradient></defs><rect width=\"320\" height=\"180\" fill=\"url(#bg)\"/><ellipse cx=\"160\" cy=\"90\" rx=\"150\" ry=\"110\" fill=\"url(#glow)\"/><path d=\"M70 30 L250 30 L250 150 L70 150 Z\" fill=\"#008C8C\" opacity=\"0.35\"/><path d=\"M40 24 Q70 90 40 156 L70 156 Q100 90 70 24 Z\" fill=\"#008C8C\"/><path d=\"M280 24 Q250 90 280 156 L250 156 Q220 90 250 24 Z\" fill=\"#008C8C\"/><path d=\"M60 150 L260 150 L260 158 L60 158 Z\" fill=\"#F28500\" opacity=\"0.6\"/><path d=\"M160 20 L110 150 L210 150 Z\" fill=\"#F28500\" opacity=\"0.12\"/><g fill=\"#fcefdf\"><circle cx=\"150\" cy=\"118\" r=\"8\"/><rect x=\"157\" y=\"82\" width=\"4\" height=\"38\" rx=\"2\"/><path d=\"M161 82 Q178 86 180 102 L175 102 Q173 92 161 90 Z\"/></g></svg>"};

      const footballBanner = document.createElement("figure");
      footballBanner.className = "live-banner";
      footballBanner.hidden = true;
      const footballImg = document.createElement("img");
      footballImg.src = PHOTO.football;
      footballImg.alt = "Football player kicking a ball on a stadium pitch";
      footballBanner.appendChild(footballImg);
      const footballCaption = document.createElement("figcaption");
      footballCaption.textContent = "No live football events are listed right now.";
      footballBanner.appendChild(footballCaption);
      nowEmpty.insertAdjacentElement("afterend", footballBanner);

      window.festoraPhoto = function (key) { return PHOTO[key] || ""; };
      window.festoraMedia = function (ev) {
        if (ev.imageUrl) return ev.imageUrl;
        if (ev.photo && PHOTO[ev.photo]) return PHOTO[ev.photo];
        if (ev.art && ART[ev.art]) return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ART[ev.art]);
        return ev.img || "";
      };

      const LABEL = { all: "", Sports: "sports", Esports: "esports", Hackathons: "hackathon", Football: "football", University: "university" };

      function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function icon(name) {
        const span = el("span", "material-symbols-outlined", name);
        span.setAttribute("aria-hidden", "true");
        return span;
      }

      function matches(ev, f) { return f === "all" || ev.category === f; }

      function detailsInfo(ev) {
        return {
          id: ev.id || "",
          title: ev.title,
          category: ev.category,
          date: ev.date,
          venue: ev.venue,
          status: ev.status === "live" ? "Live now" : "Upcoming",
          desc: ev.desc,
          facts: ev.facts || [],
          url: ev.url || "",
          source: ev.source || ""
        };
      }

      function makeCard(ev, index) {
        const card = el("article", "upcoming-card live-card");
        card.style.setProperty("--d", Math.min(index, 6) * 90 + "ms");

        /* Image */
        const media = el("div", "live-card__media");
        const artSrc = (ev.photo && PHOTO[ev.photo])
          ? PHOTO[ev.photo]
          : (ev.art && ART[ev.art]
            ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ART[ev.art])
            : ev.img);
        if (artSrc) {
          const img = el("img", "live-card__img");
          img.src = artSrc;
          img.alt = ev.title;
          img.loading = "lazy";
          img.decoding = "async";
          img.addEventListener("error", function () { window.posterFallback(img); });
          media.appendChild(img);
        }
        card.appendChild(media);

        /* Body */
        const body = el("div", "live-card__body");
        const top = el("div", "upcoming-card__top");
        top.appendChild(el("span", "upcoming-card__date", ev.date));
        top.appendChild(el("span", "pill pill--pale", ev.category));
        body.appendChild(top);
        body.appendChild(el("h3", "", ev.title));

        const where = el("p", "live-card__where");
        where.appendChild(icon("location_on"));
        where.appendChild(el("span", "", ev.venue));
        body.appendChild(where);

        body.appendChild(el("p", "live-card__desc", ev.desc));

        const actions = el("div", "live-card__actions");
        const detailsBtn = el("button", "btn btn--outline btn--sm", "Details");
        detailsBtn.type = "button";
        detailsBtn.addEventListener("click", function () { window.festoraDetails(detailsInfo(ev)); });
        const registerBtn = el("button", "btn btn--plum btn--sm", "Register");
        registerBtn.type = "button";
        registerBtn.addEventListener("click", function () { window.festoraRegister(detailsInfo(ev)); });
        actions.appendChild(detailsBtn);
        actions.appendChild(registerBtn);
        body.appendChild(actions);

        if (ev.url) {
          const link = el("a", "live-link", "Source: " + (ev.source || "Official page") + " ");
          link.href = ev.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.appendChild(icon("open_in_new"));
          body.appendChild(link);
        }

        card.appendChild(body);
        return card;
      }

      function build(list) {
        return list.map(function (ev, i) { return makeCard(ev, i); });
      }

      function render() {
        const live = events.filter(function (e) { return e.status === "live" && matches(e, filter); });
        const upcoming = events.filter(function (e) { return e.status === "upcoming" && matches(e, filter); });

        nowGrid.replaceChildren.apply(nowGrid, build(live));
        nowEmpty.hidden = live.length > 0;
        footballBanner.hidden = !(filter === "Football" && live.length === 0);
        nowEmpty.textContent = filter === "all"
          ? "No live events are available right now."
          : "No live " + LABEL[filter] + " events are available right now.";

        upGrid.replaceChildren.apply(upGrid, build(upcoming));
        upEmpty.hidden = upcoming.length > 0;
        upEmpty.textContent = filter === "all"
          ? "No upcoming events are listed yet."
          : "No upcoming " + LABEL[filter] + " events are listed yet.";

        /* When a category has nothing upcoming, show upcoming events from other categories */
        const showOther = filter !== "all" && upcoming.length === 0;
        const others = events.filter(function (e) { return e.status === "upcoming" && !matches(e, filter); });
        const showOtherGrid = showOther && others.length > 0;
        otherTitle.hidden = !showOtherGrid;
        otherGrid.hidden = !showOtherGrid;
        otherGrid.replaceChildren.apply(otherGrid, build(others));
      }

      function unlock() {
        if (unlocked) return;
        unlocked = true;
        lockedEl.hidden = true;
        contentEl.hidden = false;
        render();
      }

      window.festoraSetLiveEvents = function (extra) {
        events = (window.FESTORA_LIVE_EVENTS || []).concat(extra || []);
        if (unlocked) render();
      };

      tabs.forEach(function (tab) {
        tab.addEventListener("click", function () {
          tabs.forEach(function (t) {
            t.classList.remove("is-active");
            t.setAttribute("aria-selected", "false");
          });
          tab.classList.add("is-active");
          tab.setAttribute("aria-selected", "true");
          filter = tab.dataset.filter;
          render();
        });
      });

      signInBtn.addEventListener("click", function () {
        window.festoraGate(unlock);
      });

      document.addEventListener("festora:signedin", unlock);
    })();
