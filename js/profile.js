/* Member profile: details, editing, performance, badges, registrations.
       Saved per visitor in this browser (localStorage), keyed by sign-in email. */
    (function () {
      "use strict";

      const CATEGORIES = ["Hackathons", "Esports", "Sports", "University"];
      const section = document.getElementById("profile");
      if (!section) return;

      const lockedEl = document.getElementById("profile-locked");
      const contentEl = document.getElementById("profile-content");
      const navLink = document.getElementById("nav-profile");
      const toast = document.getElementById("toast");
      const form = document.getElementById("p-form");
      const detailsCard = document.getElementById("p-details-card");

      let email = "";
      let pendingPhoto = null;

      function store(kind) { return "festora:" + kind + ":" + email; }
      function read(kind, fallback) {
        try { const v = window.localStorage.getItem(store(kind)); return v ? JSON.parse(v) : fallback; }
        catch (e) { return fallback; }
      }
      function write(kind, value) {
        try { window.localStorage.setItem(store(kind), JSON.stringify(value)); return true; }
        catch (e) { return false; }
      }

      function getProfile() {
        return Object.assign({ name: "", role: "", campus: "", phone: "", interests: "", bio: "", photo: "" }, read("profile", {}));
      }
      function getRegs() { return read("regs", []); }

      function isComplete(p) { return !!(p.name && p.role && p.campus && p.bio); }
      function completeness(p) {
        const fields = [p.name, p.role, p.campus, p.phone, p.interests, p.bio];
        return Math.round(fields.filter(Boolean).length / fields.length * 100);
      }
      function xpOf(p, regs) { return regs.length * 100 + (isComplete(p) ? 50 : 0) + (p.photo ? 20 : 0); }
      function levelOf(xp) { return Math.floor(xp / 150) + 1; }

      function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
      }
      function icon(name) {
        const s = el("span", "material-symbols-outlined", name);
        s.setAttribute("aria-hidden", "true");
        return s;
      }

      function showToast(message) {
        toast.textContent = message;
        toast.hidden = false;
        clearTimeout(showToast.timer);
        showToast.timer = setTimeout(function () { toast.hidden = true; }, 3000);
      }

      function renderAvatar(p) {
        const box = document.getElementById("p-avatar");
        box.replaceChildren();
        if (p.photo) {
          const img = el("img");
          img.src = p.photo;
          img.alt = "";
          box.appendChild(img);
        } else {
          const initials = (p.name || email || "?").split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase();
          const fallback = el("img");
          fallback.src = window.festoraDefaultAvatar || "";
          fallback.alt = "";
          box.appendChild(fallback);
        }
      }

      function renderSkills(regs) {
        const box = document.getElementById("p-skills");
        box.replaceChildren();
        const events = window.FESTORA_LIVE_EVENTS || [];
        CATEGORIES.forEach(function (cat) {
          const total = events.filter(function (e) { return e.category === cat; }).length;
          const titles = new Set(regs.filter(function (r) { return r.category === cat; }).map(function (r) { return r.title; }));
          const pct = total ? Math.round(titles.size / total * 100) : 0;
          const row = el("div", "skill-row");
          const top = el("div", "skill-row__top");
          top.appendChild(el("span", "", cat));
          top.appendChild(el("small", "", total ? titles.size + " of " + total + " events" : "No listed events"));
          const bar = el("div", "skill-bar");
          const fill = el("span");
          bar.appendChild(fill);
          row.appendChild(top);
          row.appendChild(bar);
          box.appendChild(row);
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { fill.style.width = pct + "%"; });
          });
        });
      }

      function renderBadges(p, regs) {
        const box = document.getElementById("p-badges");
        box.replaceChildren();
        const count = function (cat) { return regs.filter(function (r) { return r.category === cat; }).length; };
        const categoriesJoined = new Set(regs.map(function (r) { return r.category; })).size;
        const list = [
          { name: "First Steps", icon: "flag", on: regs.length >= 1 },
          { name: "Hackathon Hero", icon: "code", on: count("Hackathons") >= 2 },
          { name: "Esports Ready", icon: "sports_esports", on: count("Esports") >= 1 },
          { name: "Explorer", icon: "explore", on: categoriesJoined >= 3 },
          { name: "Profile Pro", icon: "verified", on: isComplete(p) }
        ];
        list.forEach(function (b) {
          const chip = el("span", "badge" + (b.on ? " is-on" : ""));
          chip.appendChild(icon(b.icon));
          chip.appendChild(el("span", "", b.name));
          box.appendChild(chip);
        });
      }

      function renderRegs(regs) {
        const list = document.getElementById("p-regs");
        list.replaceChildren();
        document.getElementById("p-regs-empty").hidden = regs.length > 0;
        regs.slice().reverse().forEach(function (r) {
          const li = el("li");
          const left = el("div");
          left.appendChild(el("strong", "", r.title));
          left.appendChild(el("small", "", [r.date, r.venue].filter(Boolean).join(" · ")));
          li.appendChild(left);
          if (r.url) {
            const a = el("a", "", "View source");
            a.href = r.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            li.appendChild(a);
          }
          list.appendChild(li);
        });
      }

      function renderDetails(p) {
        const dl = document.getElementById("p-details");
        dl.replaceChildren();
        [["Name", p.name], ["Role", p.role], ["Campus or organisation", p.campus], ["Phone", p.phone], ["Interests", p.interests]]
          .forEach(function (pair) {
            const wrap = el("div");
            wrap.appendChild(el("dt", "", pair[0]));
            wrap.appendChild(el("dd", "", pair[1] || "Not added yet"));
            dl.appendChild(wrap);
          });
        document.getElementById("p-bio").textContent = p.bio || "Add a short bio to introduce yourself.";
      }

      function render() {
        const p = getProfile();
        const regs = getRegs();
        const xp = xpOf(p, regs);
        const level = levelOf(xp);
        const progress = ((xp % 150) / 150) * 100;

        renderAvatar(p);
        document.getElementById("p-name").textContent = p.name || "Your name";
        document.getElementById("p-role").textContent = [p.role, p.campus].filter(Boolean).join(" · ") || "Add your role and campus";
        document.getElementById("p-email").textContent = email;
        document.getElementById("p-level").textContent = "Level " + level;
        document.getElementById("p-xp").textContent = (150 - (xp % 150)) + " XP to level " + (level + 1);
        document.getElementById("p-xpbar").style.width = progress + "%";
        document.getElementById("p-stat-regs").textContent = regs.length;
        document.getElementById("p-stat-xp").textContent = xp;
        document.getElementById("p-stat-level").textContent = level;
        document.getElementById("p-stat-complete").textContent = completeness(p) + "%";

        renderSkills(regs);
        renderBadges(p, regs);
        renderRegs(regs);
        renderDetails(p);
      }

      function openForm() {
        const p = getProfile();
        document.getElementById("f-name").value = p.name;
        document.getElementById("f-role").value = p.role;
        document.getElementById("f-campus").value = p.campus;
        document.getElementById("f-phone").value = p.phone;
        document.getElementById("f-username").value = p.username || "";
        document.getElementById("f-interests").value = p.interests;
        document.getElementById("f-bio").value = p.bio;
        document.getElementById("f-photo").value = "";
        pendingPhoto = null;
        detailsCard.hidden = true;
        form.hidden = false;
        document.getElementById("f-name").focus();
      }

      function closeForm() {
        form.hidden = true;
        detailsCard.hidden = false;
        pendingPhoto = null;
      }

      document.getElementById("p-edit-btn").addEventListener("click", openForm);
      document.getElementById("p-cancel").addEventListener("click", closeForm);

      document.getElementById("f-photo").addEventListener("change", function (event) {
        const file = event.target.files && event.target.files[0];
        if (!file) { pendingPhoto = null; return; }
        if (file.size > 800 * 1024) {
          showToast("Please choose a photo under 800 KB.");
          event.target.value = "";
          pendingPhoto = null;
          return;
        }
        const reader = new FileReader();
        reader.onload = function () { pendingPhoto = reader.result; };
        reader.readAsDataURL(file);
      });

      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const current = getProfile();
        const next = {
          name: document.getElementById("f-name").value.trim(),
          role: document.getElementById("f-role").value.trim(),
          campus: document.getElementById("f-campus").value.trim(),
          phone: document.getElementById("f-phone").value.trim(),
          username: document.getElementById("f-username").value.trim().replace(/^@/, ""),
          interests: document.getElementById("f-interests").value.trim(),
          bio: document.getElementById("f-bio").value.trim(),
          photo: pendingPhoto !== null ? pendingPhoto : current.photo
        };
        if (!next.name) { showToast("Please enter your name."); return; }
        if (write("profile", next)) { showToast("Profile saved."); }
        else { showToast("Your browser blocked saving, so this profile is not stored."); }
        if (window.festoraDb && window.festoraUid) {
          try {
            await window.festoraDb.collection("users").doc(window.festoraUid).set({
              uid: window.festoraUid,
              fullName: next.name,
              username: next.username,
              role: next.role || "student",
              campus: next.campus,
              phone: next.phone,
              interests: next.interests,
              bio: next.bio,
              photo: next.photo,
              email: email,
              updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
          } catch (err) {
            showToast("Profile saved on this device, but could not sync to FESTORA.");
          }
        }
        closeForm();
        render();
      });

      document.getElementById("profile-signin").addEventListener("click", function () {
        if (window.festoraGate) window.festoraGate(function () {});
      });

      function unlock(who) {
        email = who || email;
        if (!email) return;
        lockedEl.hidden = true;
        contentEl.hidden = false;
        navLink.hidden = false;
        render();
      }

      document.addEventListener("festora:signedin", async function (event) {
        unlock(event.detail && event.detail.email);
        if (window.festoraDb && event.detail && event.detail.uid) {
          try {
            const snap = await window.festoraDb.collection("registrations")
              .where("userId", "==", event.detail.uid).get();
            const regs = snap.docs.map(function (doc) {
              const r = doc.data();
              return { title: r.eventName || r.eventId, category: r.eventCategory || "", date: "", venue: "" };
            });
            if (regs.length) {
              const merged = getRegs().slice();
              regs.forEach(function (r) {
                if (!merged.some(function (m) { return m.title === r.title; })) merged.push(r);
              });
              write("regs", merged);
              render();
            }
          } catch (err) {
            console.warn("Registrations could not be loaded:", err);
          }
        }
      });

      document.addEventListener("festora:registered", function (event) {
        const detail = event.detail || {};
        if (!email && detail.email) unlock(detail.email);
        if (!email) return;
        const info = detail.info || {};
        const regs = getRegs();
        if (!regs.some(function (r) { return r.title === info.title; })) {
          regs.push({ title: info.title, category: info.category, date: info.date, venue: info.venue, url: info.url, at: new Date().toISOString() });
          write("regs", regs);
        }
        render();
      });
    })();
