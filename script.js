(function () {
        /* Purple particle band across the lower part of the first screen */
        const canvas = document.querySelector(".fx-dust");
        const ctx = canvas.getContext && canvas.getContext("2d");
        function draw() {
          if (!ctx) return;
          const w = canvas.width = canvas.offsetWidth, ht = canvas.height = canvas.offsetHeight;
          let seed = 9;
          const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
          for (let i = 0; i < Math.min(900, w * ht / 1400); i++) {
            const x = rnd() * w, spread = (rnd() + rnd() + rnd() - 1.5) * ht * .16;
            const lower = rnd() < .75;
            const y = lower ? ht * (.55 + .42 * (x / w)) + spread : rnd() * ht;
            const r = rnd() < .03 ? 1.8 : rnd() * .9 + .25;
            ctx.fillStyle = "rgba(" + (lower ? "160,80,255," : "225,210,255,") + (rnd() * .65 + .15) + ")";
            ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
          }
        }
        draw();
        let t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(draw, 150); });

        /* Get Started: sign in first if needed, then open the profile area */
        let signedIn = false;
        document.addEventListener("festora:signedin", function () { signedIn = true; document.body.classList.add("is-signed-in"); });
        document.addEventListener("festora:signedout", function () { signedIn = false; document.body.classList.remove("is-signed-in"); });
        document.getElementById("hero-get-started").addEventListener("click", function (event) {
          if (signedIn || !window.festoraGate) return;
          event.preventDefault();
          window.festoraGate(function () { window.location.hash = "profile"; });
        });

        /* Highlight the navigation link for the section on screen */
        function spy() {
          const mark = window.innerHeight * .35;
          let current = "home";
          ["discover", "about", "features", "contact"].forEach(function (id) {
            const s = document.getElementById(id);
            if (s) { const r = s.getBoundingClientRect(); if (r.top <= mark && r.bottom > mark) current = id; }
          });
          if (window.scrollY < 80) current = "home";
          document.querySelectorAll("#primary-nav a").forEach(function (a) {
            const on = a.getAttribute("href") === "#" + current;
            a.classList.toggle("is-active", on);
            if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
          });
          document.body.classList.toggle("on-hero", window.scrollY < window.innerHeight * .5);
        }
        window.addEventListener("scroll", spy, { passive: true });
        document.addEventListener("DOMContentLoaded", spy);
        document.body.classList.add("on-hero");
      })();

/* =====================================================
       CONFIG: Google Apps Script Web App URL (deployed)
       ===================================================== */
    const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbza3APA7tgM5LNiLsyfImmyguyI2zi3qn6P_mgFRXCRzhFolaV62vD8zgNiv56m7cBT/exec";

    /* ---------- Mobile navigation ---------- */
    const navToggle = document.querySelector(".nav-toggle");
    const primaryNav = document.getElementById("primary-nav");

    navToggle.addEventListener("click", function () {
      const isOpen = primaryNav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });

    primaryNav.addEventListener("click", function (event) {
      if (event.target.tagName === "A") {
        primaryNav.classList.remove("is-open");
        navToggle.setAttribute("aria-expanded", "false");
      }
    });
