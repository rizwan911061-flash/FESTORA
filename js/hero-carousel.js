/* Hero carousel: large event images that move right to left, auto-advancing,
       with arrows, dots, keyboard, drag and swipe. Each slide opens its event page. */
    (function () {
      "use strict";

      const events = (window.FESTORA_LIVE_EVENTS || []).slice();
      const stage = document.getElementById("hero-stage");
      const track = document.getElementById("hero-track");
      const dotsEl = document.getElementById("hero-dots");
      const countEl = document.getElementById("hero-count");
      if (!stage || !track || !events.length) return;

      /* Live events first, then upcoming, so the best material leads */
      const ordered = events.filter(function (e) { return e.status === "live"; })
        .concat(events.filter(function (e) { return e.status !== "live"; }))
        .slice(0, 8);

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const GAP = 20;
      const INTERVAL = 5200;
      let active = 0;
      let timer = null;
      let paused = false;

      function slugOf(title) { return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }

      function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
      }

      const slides = ordered.map(function (ev, i) {
        const slide = el("article", "hs");
        slide.dataset.index = i;
        slide.tabIndex = -1;
        slide.setAttribute("role", "group");
        slide.setAttribute("aria-roledescription", "slide");
        slide.setAttribute("aria-label", (i + 1) + " of " + ordered.length + ": " + ev.title);

        const src = window.festoraMedia ? window.festoraMedia(ev) : "";
        if (src) {
          const img = el("img", "hs__img");
          img.src = src;
          img.alt = "";
          img.loading = i < 2 ? "eager" : "lazy";
          img.decoding = "async";
          img.addEventListener("error", function () { window.posterFallback(img); });
          slide.appendChild(img);
        }
        slide.appendChild(el("div", "hs__shade"));

        const body = el("div", "hs__body");
        body.appendChild(el("span", "pill pill--pale", ev.category));
        body.appendChild(el("h3", "", ev.title));
        body.appendChild(el("p", "hs__meta", [ev.date, ev.venue].filter(Boolean).join("  ·  ")));
        body.appendChild(el("p", "hs__desc", ev.desc || ""));
        const btn = el("button", "btn btn--gold btn--sm", "View Details");
        btn.type = "button";
        btn.dataset.id = slugOf(ev.title);
        body.appendChild(btn);
        slide.appendChild(body);

        slide.addEventListener("click", function (event) {
          if (dragMoved) { dragMoved = false; return; }
          if (i !== active) { go(i); return; }
          openEvent(ev);
        });
        track.appendChild(slide);
        return slide;
      });

      /* Dots */
      ordered.forEach(function (ev, i) {
        const dot = el("button", "hero-dot");
        dot.type = "button";
        dot.setAttribute("aria-label", "Show " + ev.title);
        dot.addEventListener("click", function () { go(i); restart(); });
        dotsEl.appendChild(dot);
      });

      function openEvent(ev) {
        if (window.festoraOpenEvent) window.festoraOpenEvent(slugOf(ev.title));
        else document.getElementById("events").scrollIntoView({ behavior: "smooth", block: "start" });
      }

      /* Centre the active slide: the track moves left as the carousel advances */
      function position(animate) {
        const slideW = slides[0].offsetWidth;
        const x = stage.clientWidth / 2 - slideW / 2 - active * (slideW + GAP);
        track.classList.toggle("is-still", !animate);
        track.style.transform = "translate3d(" + x + "px, 0, 0)";
      }

      function update(animate) {
        slides.forEach(function (s, i) {
          const on = i === active;
          s.classList.toggle("is-active", on);
          s.tabIndex = on ? 0 : -1;
          s.setAttribute("aria-hidden", on ? "false" : "true");
        });
        Array.prototype.forEach.call(dotsEl.children, function (d, i) {
          d.classList.toggle("is-active", i === active);
        });
        countEl.textContent = String(active + 1).padStart(2, "0") + " / " + String(ordered.length).padStart(2, "0");
        position(animate);
        if (typeof restartProgress === "function") restartProgress();
      }

      function go(i) {
        active = (i + ordered.length) % ordered.length;
        update(true);
      }

      function next() { go(active + 1); }
      function prev() { go(active - 1); }

      function startAuto() {
        if (reduceMotion || ordered.length < 2) return;
        stopAuto();
        timer = setInterval(function () { if (!paused) next(); }, INTERVAL);
      }
      function stopAuto() { clearInterval(timer); timer = null; }
      function restart() { startAuto(); }

      document.getElementById("hero-next").addEventListener("click", function () { next(); restart(); });
      document.getElementById("hero-prev").addEventListener("click", function () { prev(); restart(); });

      /* Pause while the visitor is interacting with the stage */
      const progressBar = document.createElement("div");
      progressBar.className = "hero-progress";
      progressBar.setAttribute("aria-hidden", "true");
      const progressFill = document.createElement("span");
      progressBar.appendChild(progressFill);
      document.querySelector(".hero-controls").insertAdjacentElement("afterend", progressBar);
      progressBar.style.setProperty("--hero-interval", INTERVAL + "ms");

      function restartProgress() {
        progressFill.classList.remove("run");
        void progressFill.offsetWidth;
        progressFill.classList.add("run");
        progressFill.classList.toggle("is-paused", paused);
      }

      function setPaused(value) {
        paused = value;
        progressFill.classList.toggle("is-paused", value);
      }

      stage.addEventListener("mouseenter", function () { setPaused(true); });
      stage.addEventListener("mouseleave", function () { setPaused(false); });
      stage.addEventListener("focusin", function () { setPaused(true); });
      stage.addEventListener("focusout", function () { setPaused(false); });

      stage.addEventListener("keydown", function (event) {
        if (event.key === "ArrowRight") { event.preventDefault(); next(); restart(); }
        if (event.key === "ArrowLeft") { event.preventDefault(); prev(); restart(); }
        if (event.key === "Enter" && event.target.classList.contains("hs")) {
          event.preventDefault();
          if (event.target.dataset.index == active) openEvent(ordered[active]);
        }
      });

      /* Drag or swipe to move through the carousel */
      let dragStart = null;
      let dragMoved = false;
      stage.addEventListener("pointerdown", function (event) {
        dragStart = event.clientX;
        dragMoved = false;
        paused = true;
        stage.classList.add("is-dragging");
      });
      window.addEventListener("pointermove", function (event) {
        if (dragStart === null) return;
        if (Math.abs(event.clientX - dragStart) > 8) dragMoved = true;
      });
      window.addEventListener("pointerup", function (event) {
        if (dragStart === null) return;
        const dx = event.clientX - dragStart;
        dragStart = null;
        stage.classList.remove("is-dragging");
        paused = false;
        if (Math.abs(dx) > 60) {
          if (dx < 0) next(); else prev();
          restart();
        }
      });

      let resizeTimer = null;
      window.addEventListener("resize", function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { position(false); }, 120);
      });

      update(false);
      requestAnimationFrame(function () { position(false); });
      startAuto();
    })();
