/* Profile entry point: avatar in the top-right, dropdown, profile tabs,
       photo and username, logout, and the photo wiring for empty areas.
       Data is kept in this browser (localStorage); see the notes on real auth. */
    (function () {
      "use strict";

      const EVENTS = window.FESTORA_LIVE_EVENTS || [];
      const DISCOVER_KEY = "festora:discover";
      const DEFAULT_AVATAR = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#008C8C"/><stop offset="1" stop-color="#F28500"/></linearGradient></defs>' +
        '<rect width="96" height="96" fill="url(#g)"/><circle cx="48" cy="38" r="16" fill="#FCEFDF"/>' +
        '<path d="M18 88c4-18 17-27 30-27s26 9 30 27z" fill="#FCEFDF"/></svg>');
      window.festoraDefaultAvatar = DEFAULT_AVATAR;

      let email = "";

      const slug = function (t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); };
      const eventById = function (id) { return EVENTS.filter(function (e) { return slug(e.title) === id; })[0]; };

      function discover() {
        const blank = { ev: {}, searches: [], recent: [], saved: [], liked: [], explored: {} };
        try { return Object.assign(blank, JSON.parse(localStorage.getItem(DISCOVER_KEY)) || {}); }
        catch (e) { return blank; }
      }
      function readUser(kind, fallback) {
        if (!email) return fallback;
        try { const v = localStorage.getItem("festora:" + kind + ":" + email); return v ? JSON.parse(v) : fallback; }
        catch (e) { return fallback; }
      }
      function writeUser(kind, value) {
        if (!email) return false;
        try { localStorage.setItem("festora:" + kind + ":" + email, JSON.stringify(value)); return true; }
        catch (e) { return false; }
      }
      function profile() {
        return Object.assign({ name: "", username: "", photo: "" }, readUser("profile", {}));
      }
      function handle() {
        const p = profile();
        if (p.username) return "@" + p.username.replace(/^@/, "");
        return email ? "@" + email.split("@")[0] : "";
      }

      function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
      }
      function avatarImg(src) {
        const img = el("img");
        img.src = src || DEFAULT_AVATAR;
        img.alt = "Profile picture";
        return img;
      }

      /* ---------- Avatars and menu ---------- */
      const navAvatar = document.getElementById("nav-avatar");
      const menu = document.getElementById("profile-menu");
      const pmAvatar = document.getElementById("pm-avatar");

      function renderAvatars() {
        const p = profile();
        const src = email && p.photo ? p.photo : DEFAULT_AVATAR;
        navAvatar.replaceChildren(avatarImg(src));
        pmAvatar.replaceChildren(avatarImg(src));
        document.getElementById("pm-name").textContent = email ? (p.name || "Your name") : "Guest";
        document.getElementById("pm-username").textContent = email ? handle() : "Sign in to see your profile";
        const hero = document.getElementById("p-avatar");
        if (hero) hero.replaceChildren(avatarImg(src));
        const pu = document.getElementById("p-username");
        if (pu) pu.textContent = handle();
      }

      function openMenu(open) {
        menu.hidden = !open;
        navAvatar.setAttribute("aria-expanded", String(open));
      }

      navAvatar.addEventListener("click", function (event) {
        event.stopPropagation();
        if (!email) {
          if (window.festoraGate) window.festoraGate(function () {});
          return;
        }
        openMenu(menu.hidden);
      });
      document.addEventListener("click", function (event) {
        if (!menu.hidden && !event.target.closest(".nav-profile-wrap")) openMenu(false);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !menu.hidden) { openMenu(false); navAvatar.focus(); }
      });

      /* ---------- Profile tabs ---------- */
      const panel = document.getElementById("ptab-panel");
      const tabs = document.querySelectorAll(".ptab");
      let currentTab = "favorites";

      function eventGrid(events, emptyText) {
        if (!events.length) return el("p", "pempty", emptyText);
        const grid = el("div", "pgrid");
        events.forEach(function (ev) {
          const item = el("button", "pgrid-item");
          item.type = "button";
          const src = window.festoraMedia ? window.festoraMedia(ev) : "";
          if (src) {
            const img = el("img");
            img.src = src;
            img.alt = "";
            img.loading = "lazy";
            item.appendChild(img);
          }
          const label = el("span");
          label.appendChild(el("small", "", ev.category || "Event"));
          label.appendChild(document.createTextNode(ev.title));
          item.appendChild(label);
          item.addEventListener("click", function () {
            if (window.festoraOpenEvent) window.festoraOpenEvent(slug(ev.title));
          });
          grid.appendChild(item);
        });
        return grid;
      }

      function renderPanel() {
        panel.replaceChildren();
        const d = discover();
        if (currentTab === "favorites") {
          const list = d.saved.map(eventById).filter(Boolean);
          panel.appendChild(eventGrid(list, "No favorites yet. Tap the bookmark on any event to save it here."));
        } else if (currentTab === "registered") {
          const regs = readUser("regs", []);
          const list = regs.slice().reverse().map(function (r) {
            return eventById(slug(r.title)) || { title: r.title, category: r.category, date: r.date, venue: r.venue };
          });
          panel.appendChild(eventGrid(list, email ? "No registrations yet. Register for an event to see it here." : "Sign in to see your registrations."));
        } else if (currentTab === "recent") {
          const list = d.recent.map(eventById).filter(Boolean);
          panel.appendChild(eventGrid(list, "Events you open will appear here."));
        } else if (currentTab === "recommended") {
          const list = window.festoraRecommend ? window.festoraRecommend(8) : [];
          panel.appendChild(eventGrid(list, "Recommendations appear as you explore events."));
        } else if (currentTab === "settings") {
          panel.appendChild(settingsBlock());
        } else if (window.festoraPanel) {
          window.festoraPanel(currentTab, panel);
        }
      }

      function settingsBlock() {
        const wrap = el("div", "settings-list");
        wrap.appendChild(el("p", "", "Your account"));
        const photo = el("button", "btn btn--outline", "Change profile photo");
        photo.type = "button";
        photo.addEventListener("click", function () { document.getElementById("p-photo-input").click(); });
        const edit = el("button", "btn btn--outline", "Edit profile details");
        edit.type = "button";
        edit.addEventListener("click", function () { document.getElementById("p-edit-btn").click(); });
        const out = el("button", "btn btn--outline", "Log out");
        out.type = "button";
        out.addEventListener("click", logout);
        wrap.appendChild(photo);
        wrap.appendChild(edit);
        wrap.appendChild(out);
        wrap.appendChild(el("p", "", "Data on this device"));
        const clear = el("button", "btn btn--outline", "Clear my profile and history on this device");
        clear.type = "button";
        clear.addEventListener("click", function () {
          if (!window.confirm("Remove your profile, registrations, favorites and history stored in this browser?")) return;
          try {
            localStorage.removeItem("festora:profile:" + email);
            localStorage.removeItem("festora:regs:" + email);
            localStorage.removeItem(DISCOVER_KEY);
          } catch (e) {}
          renderAll();
        });
        wrap.appendChild(clear);
        return wrap;
      }

      function setTab(name) {
        currentTab = name;
        tabs.forEach(function (t) {
          const on = t.dataset.ptab === name;
          t.classList.toggle("is-active", on);
          t.setAttribute("aria-selected", String(on));
        });
        renderPanel();
      }
      tabs.forEach(function (t) {
        t.addEventListener("click", function () { setTab(t.dataset.ptab); });
      });

      /* Preferred categories, learned from interactions */
      function renderPreferences() {
        const box = document.getElementById("p-prefs");
        box.replaceChildren();
        const d = discover();
        const totals = {};
        Object.keys(d.ev).forEach(function (id) {
          const ev = eventById(id);
          if (ev && d.ev[id] > 0) totals[ev.category] = (totals[ev.category] || 0) + d.ev[id];
        });
        const top = Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; }).slice(0, 4);
        if (!top.length) {
          box.appendChild(el("span", "pill", "Explore events to build your preferred categories"));
          return;
        }
        top.forEach(function (c) { box.appendChild(el("span", "pref-chip", c)); });
      }

      /* ---------- Show the profile from the menu ---------- */
      document.querySelectorAll("[data-open-profile]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const target = btn.dataset.openProfile;
          openMenu(false);
          if (!email) { if (window.festoraGate) window.festoraGate(function () {}); return; }
          document.getElementById("profile").scrollIntoView({ behavior: "smooth", block: "start" });
          if (target === "edit") { document.getElementById("p-edit-btn").click(); return; }
          if (target === "profile") return;
          setTab(target);
        });
      });

      /* Profile photo from the hero */
      document.getElementById("p-photo-btn").addEventListener("click", function () {
        document.getElementById("p-photo-input").click();
      });
      document.getElementById("p-photo-input").addEventListener("change", function (event) {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        if (file.size > 800 * 1024) {
          if (window.alert) window.alert("Please choose a photo under 800 KB.");
          event.target.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = function () {
          const p = profile();
          p.photo = reader.result;
          writeUser("profile", p);
          renderAll();
        };
        reader.readAsDataURL(file);
      });

      /* Saving the edit form (the existing handler saves; this refreshes the view) */
      document.getElementById("p-form").addEventListener("submit", function () {
        setTimeout(renderAll, 0);
      });

      /* ---------- Sign-in state ---------- */
      function lockProfile() {
        document.getElementById("profile-locked").hidden = false;
        document.getElementById("profile-content").hidden = true;
        document.getElementById("nav-profile").hidden = true;
      }
      function logout() {
        openMenu(false);
        if (window.festoraLogout) window.festoraLogout();
      }
      document.getElementById("pm-logout").addEventListener("click", logout);

      document.addEventListener("festora:signedin", async function (event) {
        email = (event.detail && event.detail.email) || email;
        renderAll();
        if (window.festoraDb && event.detail && event.detail.uid) {
          try {
            const snap = await window.festoraDb.collection("registrations")
              .where("userId", "==", event.detail.uid).get();
            const regs = snap.docs.map(function (doc) {
              const r = doc.data();
              return { title: r.eventName || r.eventId, category: r.eventCategory || "", date: "", venue: "" };
            });
            if (regs.length) {
              writeUser("regs", regs);
              renderAll();
            }
          } catch (err) {
            console.warn("Registrations could not be loaded:", err);
          }
        }
      });
      document.addEventListener("festora:signedout", function () {
        email = "";
        lockProfile();
        renderAll();
      });
      document.addEventListener("festora:registered", function () { renderAll(); });
      document.addEventListener("festora:discover-changed", function () { renderAll(); });

      function renderAll() {
        renderAvatars();
        renderPreferences();
        renderPanel();
      }

      /* ---------- Photos for empty areas ---------- */
      (function fillImages() {
        const frame = document.querySelector(".about-media .frame");
        const aboutSrc = window.festoraPhoto ? window.festoraPhoto("concert") : "";
        if (frame && aboutSrc) {
          const img = el("img");
          img.src = aboutSrc;
          img.alt = "Crowd at a live music festival";
          frame.replaceChildren(img);
        }

        document.querySelectorAll(".cat-tile").forEach(function (tile) {
          const src = window.festoraPhoto ? window.festoraPhoto(tile.dataset.img) : "";
          if (src) tile.style.setProperty("--tile-img", 'url("../' + src + '")');
          tile.addEventListener("click", function () {
            const tab = document.querySelector('#live-filters .filter-tab[data-filter="' + tile.dataset.cat + '"]');
            document.getElementById("events").scrollIntoView({ behavior: "smooth", block: "start" });
            if (tab) tab.click();
          });
        });

        const collage = document.getElementById("collage");
        if (collage) {
          [["football", "Cricket and football"], ["marathon", "Road races and marathons"], ["padel", "Padel and racket sports"]]
            .forEach(function (pair) {
              const src = window.festoraPhoto ? window.festoraPhoto(pair[0]) : "";
              if (!src) return;
              const fig = el("figure");
              const img = el("img");
              img.src = src;
              img.alt = pair[1];
              img.loading = "lazy";
              fig.appendChild(img);
              fig.appendChild(el("figcaption", "", pair[1]));
              collage.appendChild(fig);
            });
        }
      })();

      renderAll();
    })();
