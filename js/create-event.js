/* Create your own event: form, validation, AI poster (Gemini via the backend),
   publishing, and managing your events. Requests go to the Apps Script backend
   using JSONP so responses can be read and errors shown. */
(function () {
      "use strict";

      const MAX_POSTER_BYTES = 5 * 1024 * 1024;
      const MAX_URL_TEXT = 1000;
      let owner = "";
      let mine = [];
      let editing = null;
      let draft = { posterId: "", url: "" };
      let pendingPoster = null;   /* { key, dataUrl }: chosen, not yet uploaded */

      const $ = function (id) { return document.getElementById(id); };
      const modal = $("create-modal");
      const form = $("create-form");
      const posterImg = $("poster-img");
      const posterEmpty = $("poster-empty");
      const posterFile = $("poster-file");
      const posterRemove = $("poster-remove");
      const publishBtn = $("publish-btn");
      const toast = $("toast");

      function setPoster(url) {
        posterEmpty.hidden = true;
        posterImg.hidden = false;
        posterImg.src = url;
        posterRemove.disabled = !pendingPoster;
      }

      function resetPoster() {
        draft = { posterId: "", url: "" };
        pendingPoster = null;
        posterImg.hidden = true;
        posterImg.removeAttribute("src");
        posterEmpty.hidden = false;
        posterRemove.disabled = true;
        posterFile.value = "";
        setStatus("poster-status", "");
      }

      window.festoraBackend = backend;

      /* ---------- Backend (JSONP) ---------- */
      function requestParams(params) {
        const result = Object.assign({}, params || {});
        const token = window.festoraGetToken ? window.festoraGetToken() : null;
        if (token) result.token = token;
        else delete result.token;
        return result;
      }

      function backendError(message) {
        const error = new Error(message || "The request failed.");
        if (window.festoraHandleAuthError) window.festoraHandleAuthError(error.message);
        return error;
      }

      async function postBackend(payload) {
        let response;
        try {
          response = await fetch(SCRIPT_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain" },
            body: JSON.stringify(requestParams(payload))
          });
        } catch (err) {
          throw new Error((err && err.message) || "Could not reach the FESTORA server.");
        }

        let data;
        try {
          data = await response.json();
        } catch (err) {
          throw new Error("The server returned an invalid response.");
        }
        if (!response.ok || !data || data.success !== true) {
          throw backendError((data && data.error) || ("The request failed (HTTP " + response.status + ")."));
        }
        return data;
      }

      function backend(action, params, timeoutMs) {
        const request = requestParams(params);
        if (window.__festoraBackendStub) return window.__festoraBackendStub(action, request);
        return new Promise(function (resolve, reject) {
          const cb = "festoraCb" + Date.now() + Math.floor(Math.random() * 1e6);
          const query = new URLSearchParams(Object.assign({ action: action, callback: cb }, request));
          const script = document.createElement("script");
          const timer = setTimeout(function () {
            cleanup();
            reject(new Error("The server did not respond. Check your connection and try again."));
          }, timeoutMs || 60000);
          function cleanup() { clearTimeout(timer); delete window[cb]; script.remove(); }
          window[cb] = function (data) {
            cleanup();
            if (data && data.success) resolve(data);
            else reject(backendError((data && data.error) || "The request failed."));
          };
          script.onerror = function () { cleanup(); reject(new Error("Could not reach the FESTORA server.")); };
          script.src = SCRIPT_URL + "?" + query.toString();
          document.head.appendChild(script);
        });
      }

      /* ---------- Helpers ---------- */
      function notify(message) {
        if (!toast) return;
        toast.textContent = message;
        toast.hidden = false;
        clearTimeout(notify.timer);
        notify.timer = setTimeout(function () { toast.hidden = true; }, 3400);
      }
      function setStatus(id, message, isError) {
        const node = $(id);
        node.textContent = message || "";
        node.className = "form-status" + (isError ? " is-error" : "");
      }
      function busy(btn, on, label) {
        if (!btn) return;
        if (on) { btn.dataset.label = btn.dataset.label || btn.textContent; btn.textContent = label; }
        else if (btn.dataset.label) { btn.textContent = btn.dataset.label; }
        btn.disabled = on;
        btn.classList.toggle("is-loading", on);
      }
      /* The visitor's category: their role from the profile (Student, Organiser...) */
      function userCategory() {
        try {
          const p = JSON.parse(window.localStorage.getItem("festora:profile:" + owner)) || {};
          return p.role || "Unspecified";
        } catch (e) { return "Unspecified"; }
      }
      window.festoraUserInfo = function () {
        return { email: owner, userCategory: userCategory() };
      };

      /* Asks the server for scores built from the Interactions and Created Events sheets */
      async function refreshServerScores() {
        if (window.festoraActivity) window.festoraActivity.refresh();
      }

      /* Posters: if one Google image link fails, try the other links for the same file */
      function posterFallback(img) {
        const current = img.getAttribute("src") || "";
        const m = current.match(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/);
        if (!m) { img.remove(); return; }
        const id = m[1];
        const tried = JSON.parse(img.dataset.tried || "[]");
        const candidates = [
          "https://drive.google.com/thumbnail?id=" + id + "&sz=w1000",
          "https://drive.google.com/uc?export=view&id=" + id
        ];
        const next = candidates.filter(function (u) { return u !== current && tried.indexOf(u) === -1; })[0];
        if (!next) { img.remove(); return; }
        tried.push(next);
        img.dataset.tried = JSON.stringify(tried);
        img.src = next;
      }
      window.posterFallback = posterFallback;

      function formatDateText(iso) {
        if (!iso) return "";
        const d = new Date(iso + "T00:00:00");
        return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
      }

      /* ---------- Form ---------- */
      const FIELDS = {
        title: "c-title", category: "c-category", description: "c-desc", date: "c-date", time: "c-time",
        mode: "c-mode", venue: "c-venue", organizer: "c-organizer", contact: "c-contact", limit: "c-limit",
        fee: "c-fee", rules: "c-rules"
      };

      function readForm() {
        const values = {};
        Object.keys(FIELDS).forEach(function (key) { values[key] = $(FIELDS[key]).value.trim(); });
        return values;
      }

      function validate(v) {
        const errors = {};
        if (v.title.length < 3) errors["c-title"] = "Enter an event name of at least 3 characters.";
        if (!v.category) errors["c-category"] = "Choose a category.";
        if (v.description.length < 10) errors["c-desc"] = "Add a description of at least 10 characters.";
        if (!v.date) errors["c-date"] = "Choose the event date.";
        else if (!editing && v.date < new Date().toISOString().slice(0, 10)) errors["c-date"] = "The event date cannot be in the past.";
        if (!v.time) errors["c-time"] = "Choose the event time.";
        if (v.mode === "Offline" && v.venue.length < 3) errors["c-venue"] = "Enter the venue for an offline event.";
        if (v.organizer.length < 2) errors["c-organizer"] = "Enter the organiser's name.";
        if (v.contact.length < 5) errors["c-contact"] = "Enter contact details (email or phone).";
        if (!/^\d+$/.test(v.limit) || Number(v.limit) < 1) errors["c-limit"] = "Enter a registration limit of at least 1.";
        if (v.fee !== "" && (isNaN(Number(v.fee)) || Number(v.fee) < 0)) errors["c-fee"] = "Entry fee must be 0 or more.";
        if (v.rules.length > 600) errors["c-rules"] = "Keep the rules to 600 characters.";
        return errors;
      }

      function showErrors(errors) {
        document.querySelectorAll(".cfield.is-invalid").forEach(function (f) { f.classList.remove("is-invalid"); });
        document.querySelectorAll(".cerr").forEach(function (p) { p.textContent = ""; });
        const keys = Object.keys(errors);
        keys.forEach(function (id) {
          const input = $(id);
          const field = input.closest(".cfield");
          if (field) field.classList.add("is-invalid");
          const msg = document.querySelector('.cerr[data-err="' + id + '"]');
          if (msg) msg.textContent = errors[id];
        });
        if (keys.length) $(keys[0]).focus();
        return keys.length === 0;
      }

      function syncMode() {
        const online = $("c-mode").value === "Online";
        $("c-venue-wrap").style.display = online ? "none" : "";
        if (online) $("c-venue").value = "";
      }
      $("c-mode").addEventListener("change", syncMode);

      /* ---------- Poster (manual upload) ---------- */

      function makeKey() {
        return (Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^a-z0-9]/g, "").slice(0, 24);
      }

      /* Reads the chosen image, scales it to at most 1000px and returns a JPEG data URL */
      function prepareImage(file) {
        return new Promise(function (resolve, reject) {
          const reader = new FileReader();
          reader.onerror = function () { reject(new Error("That file could not be read. Try another image.")); };
          reader.onload = function () {
            const img = new Image();
            img.onerror = function () { reject(new Error("That file is not a readable image.")); };
            img.onload = function () {
              const scale = Math.min(1, 1200 / img.width);
              const canvas = document.createElement("canvas");
              canvas.width = Math.round(img.width * scale);
              canvas.height = Math.round(img.height * scale);
              canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL("image/jpeg", 0.86));
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });
      }

      posterFile.addEventListener("change", async function () {
        const file = posterFile.files && posterFile.files[0];
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
          setStatus("poster-status", "Choose a JPG, PNG or WebP image.", true);
          posterFile.value = "";
          return;
        }
        if (file.size > MAX_POSTER_BYTES) {
          setStatus("poster-status", "Posters must be 5 MB or smaller.", true);
          posterFile.value = "";
          return;
        }
        setStatus("poster-status", "Preparing your poster…", false);
        try {
          const dataUrl = await prepareImage(file);
          pendingPoster = { key: makeKey(), dataUrl: dataUrl };
          setPoster(dataUrl);
          setStatus("poster-status", "Poster ready. It is saved when you publish the event.", false);
        } catch (err) {
          pendingPoster = null;
          setStatus("poster-status", err.message, true);
          posterFile.value = "";
        }
      });

      posterRemove.addEventListener("click", function () {
        pendingPoster = null;
        posterFile.value = "";
        posterImg.hidden = true;
        posterImg.removeAttribute("src");
        posterEmpty.hidden = false;
        posterRemove.disabled = true;
        setStatus("poster-status", draft.url ? "The saved poster stays until you choose a new one." : "Poster removed.", false);
      });

      /* Sends the chosen image to the backend and surfaces any server-side error. */
      function uploadPoster(poster) {
        return postBackend({ action: "uploadPoster", key: poster.key, image: poster.dataUrl }).catch(function (err) {
          if (/please sign in again/i.test(err.message)) throw err;
          throw new Error("Could not upload the poster. " + err.message);
        });
      }

      /* Server errors, in plain language with the next step to take */
      const SERVER_VERSION = "posters-2026-12-16";
      function serverHelp(message) {
        const m = String(message || "");
        if (/Unknown action|out of date|No form data/i.test(m))
          return "Your Apps Script is out of date. Paste the latest Code.gs and deploy a New version (Deploy > Manage deployments > Edit > New version).";
        if (/GEMINI_API_KEY|not configured/i.test(m))
          return "AI posters are not set up yet. Add GEMINI_API_KEY in Apps Script under Project Settings > Script properties.";
        if (/permission|authori[sz]|not authorized|UrlFetchApp|DriveApp/i.test(m))
          return "The Apps Script needs permission. Open the script, run any function, approve the permissions, then deploy a New version.";
        if (/API key|API_KEY|PERMISSION_DENIED|\b403\b/i.test(m))
          return "The Gemini API key was rejected. Check GEMINI_API_KEY in Script properties.";
        if (/quota|RESOURCE_EXHAUSTED|\b429\b/i.test(m))
          return "The Gemini quota is used up for now. Please try again later.";
        if (/Could not reach/i.test(m))
          return "The page could not load the FESTORA server. Open index.html directly in Chrome or Edge (not inside the preview), and set the Apps Script Web app to Who has access: Anyone.";
        if (/did not respond|timed? ?out/i.test(m))
          return "The poster is taking too long. Poster generation can take up to a minute. Please try again.";
        return m || "The poster could not be generated.";
      }

      /* Checks that the deployed backend is the version this page needs */
      async function checkServer() {
        try {
          const res = await backend("ping");
          if (res.version !== SERVER_VERSION) {
            setStatus("poster-status", serverHelp("out of date"), true);
          }
        } catch (err) {
          setStatus("poster-status", serverHelp(err.message), true);
        }
      }

      /* ---------- Opening, closing, editing ---------- */
      function openCreate(record) {
        if (!owner) { window.festoraGate && window.festoraGate(function () {}); return; }
        editing = record || null;
        form.reset();
        resetPoster();
        syncMode();
        document.querySelectorAll(".cfield.is-invalid").forEach(function (f) { f.classList.remove("is-invalid"); });
        document.querySelectorAll(".cerr").forEach(function (p) { p.textContent = ""; });
        setStatus("create-status", "");
        $("create-title").textContent = editing ? "Edit event" : "New event";
        publishBtn.textContent = editing ? "Save changes" : "Publish event";
        if (editing) {
          $("c-title").value = editing.title;
          $("c-category").value = editing.category;
          $("c-desc").value = editing.description;
          $("c-date").value = editing.isoDate;
          $("c-time").value = editing.time;
          $("c-mode").value = editing.mode;
          $("c-venue").value = editing.mode === "Online" ? "" : editing.venue;
          $("c-organizer").value = editing.organizer;
          $("c-contact").value = editing.contact;
          $("c-limit").value = editing.limit;
          $("c-fee").value = editing.fee ? editing.fee : "";
          $("c-rules").value = editing.rules || "";
          syncMode();
          if (editing.posterUrl) {
            draft.posterId = editing.posterId;
            draft.url = editing.posterUrl;
            setPoster(editing.posterUrl);
          }
        }
        modal.hidden = false;
        document.body.style.overflow = "hidden";
        modal.querySelector(".em-card").scrollTop = 0;
        checkServer();
        setTimeout(function () { $("c-title").focus(); }, 60);
      }

      function closeCreate() {
        if (modal.hidden) return;
        modal.hidden = true;
        document.body.style.overflow = "";
        editing = null;
      }

      modal.addEventListener("click", function (event) {
        if (event.target.closest("[data-create-close]")) closeCreate();
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !modal.hidden) closeCreate();
      });

      /* ---------- Publish ---------- */
      function makeEventId() {
        const bytes = new Uint8Array(12);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      }

      /* Sends the whole event (details and resized photo) in one POST. */
      function creatorDisplayName(email) {
        try {
          const profile = JSON.parse(window.localStorage.getItem("festora:profile:" + email)) || {};
          return profile.name || email;
        } catch (e) { return email; }
      }

      /* Step 1: create the event (readable reply, so errors are shown).
         Step 2: attach the photo. If that fails, the event stays saved and the
         outcome carries the error message for the user. */
      async function publishNewEvent(payload) {
        if (!window.festoraDb) throw new Error("The database is unavailable. Check your connection.");
        const eventId = makeEventId();
        await window.festoraDb.collection("events").doc(eventId).set({
          title: payload.title,
          category: payload.category,
          description: payload.description,
          date: payload.date,
          time: payload.time,
          mode: payload.mode,
          venue: payload.mode === "Online" ? "Online" : payload.venue,
          organizer: payload.organizer,
          contact: payload.contact,
          limit: Number(payload.limit),
          fee: Number(payload.fee) || 0,
          rules: payload.rules || "",
          posterUrl: pendingPoster ? pendingPoster.dataUrl : "",
          createdBy: window.festoraUid,
          creatorName: creatorDisplayName(payload.owner),
          creatorEmail: payload.owner,
          startAt: firebase.firestore.Timestamp.fromDate(new Date(payload.date + "T" + payload.time + ":00")),
          registrationCount: 0,
          approvalStatus: "pending",
          rejectionReason: "",
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        return { eventId: eventId, posterError: "" };
      }

      /* Confirms the photo from the public event list after the server accepts the POST. */
      async function waitForPoster(eventId) {
        for (let attempt = 0; attempt < 12; attempt++) {
          await new Promise(function (r) { setTimeout(r, 2500); });
          const res = await backend("listEvents", {});
          const found = (res.events || []).filter(function (e) { return e.id === eventId; })[0];
          if (found && found.posterUrl) return true;
        }
        return false;
      }
      async function saveWithPosterRetry(action, payload) {
        for (let attempt = 0; ; attempt++) {
          try {
            return await backend(action, payload);
          } catch (err) {
            const stillUploading = /still uploading/i.test(err.message);
            if (!stillUploading || attempt >= 7) throw err;
            setStatus("create-status", "Saving your poster…", false);
            await new Promise(function (r) { setTimeout(r, 2500); });
          }
        }
      }

      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const v = readForm();
        if (!showErrors(validate(v))) return;
        if (!owner) { window.festoraGate && window.festoraGate(function () {}); return; }
        const payload = {
          owner: owner, title: v.title, category: v.category, description: v.description,
          date: v.date, time: v.time, mode: v.mode, venue: v.mode === "Online" ? "Online" : v.venue,
          organizer: v.organizer, contact: v.contact, limit: v.limit, fee: v.fee || "0",
          rules: v.rules, posterId: draft.posterId || (editing ? editing.posterId : ""),
          posterKey: pendingPoster ? pendingPoster.key : "",
          userCategory: userCategory()
        };
        const action = editing ? "updateEvent" : "createEvent";
        if (editing) payload.id = editing.id;
        busy(publishBtn, true, editing ? "Saving…" : "Publishing…");
        try {
          if (editing) {
            await window.festoraDb.collection("events").doc(editing.id).update({
              title: payload.title,
              category: payload.category,
              description: payload.description,
              date: payload.date,
              time: payload.time,
              mode: payload.mode,
              venue: payload.mode === "Online" ? "Online" : payload.venue,
              organizer: payload.organizer,
              contact: payload.contact,
              limit: Number(payload.limit),
              fee: Number(payload.fee) || 0,
              rules: payload.rules || "",
              posterUrl: pendingPoster ? pendingPoster.dataUrl : (editing.posterUrl || ""),
              startAt: firebase.firestore.Timestamp.fromDate(new Date(payload.date + "T" + payload.time + ":00")),
              updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
          } else {
            await publishNewEvent(payload);
          }
          pendingPoster = null;
          setStatus("create-status", "");
          notify(editing ? "Event updated." : "Event submitted. It will appear after approval.");
          closeCreate();
          await loadEvents();
          refreshServerScores();
        } catch (err) {
          setStatus("create-status", err.message || "The event could not be saved.", true);
        } finally {
          busy(publishBtn, false);
        }
      });

      /* ---------- Events on the site and in your dashboard ---------- */
      function toDiscoverEvent(e) {
        return {
          id: "u-" + e.id,
          title: e.title,
          category: e.category,
          date: formatDateText(e.isoDate),
          dateText: formatDateText(e.isoDate),
          venue: e.mode === "Online" ? "Online" : e.venue,
          desc: e.description,
          status: "upcoming",
          source: "FESTORA member · " + e.organizer,
          url: "",
          imageUrl: e.posterUrl || "",
          community: true,
          facts: [
            ["Date", formatDateText(e.isoDate) + " at " + e.time],
            ["Mode", e.mode],
            ["Venue", e.mode === "Online" ? "Online" : e.venue],
            ["Organiser", e.organizer],
            ["Contact", e.contact],
            ["Registration limit", String(e.limit)],
            ["Entry fee", e.fee ? "₹" + e.fee : "Free"],
            ["Rules", e.rules || "None listed"]
          ]
        };
      }

      async function loadEvents() {
        try {
          if (!window.festoraDb) throw new Error("The database is unavailable.");
          const approved = await window.festoraDb.collection("events").where("approvalStatus", "==", "approved").get();
          const builtIn = {};
          (window.FESTORA_LIVE_EVENTS || []).forEach(function (ev) {
            builtIn[String(ev.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")] = true;
          });
          const published = approved.docs.map(function (doc) {
            const d = doc.data();
            return {
              id: doc.id,
              owner: (d.creatorEmail || "").toLowerCase(),
              title: d.title,
              category: d.category,
              description: d.description || "",
              isoDate: d.date,
              time: d.time || "",
              mode: d.mode || "Offline",
              venue: d.venue || "",
              organizer: d.organizer || "",
              contact: d.contact || "",
              limit: Number(d.limit) || 0,
              fee: Number(d.fee) || 0,
              rules: d.rules || "",
              posterUrl: d.posterUrl || "",
              status: "Published"
            };
          }).filter(function (e) {
            const slug = String(e.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
            return !builtIn[e.id] && !builtIn[slug];
          });
          mine = [];
          if (window.festoraUid) {
            const own = await window.festoraDb.collection("events").where("createdBy", "==", window.festoraUid).get();
            mine = own.docs.map(function (doc) {
              const d = doc.data();
              return {
                id: doc.id,
                owner: (d.creatorEmail || "").toLowerCase(),
                title: d.title,
                category: d.category,
                description: d.description || "",
                isoDate: d.date,
                time: d.time || "",
                mode: d.mode || "Offline",
                venue: d.venue || "",
                organizer: d.organizer || "",
                contact: d.contact || "",
                limit: Number(d.limit) || 0,
                fee: Number(d.fee) || 0,
                rules: d.rules || "",
                posterUrl: d.posterUrl || "",
                status: d.approvalStatus === "approved" ? "Published" : (d.approvalStatus === "rejected" ? "Rejected" : "Pending")
              };
            });
            if (window.festoraIsOwner && await window.festoraIsOwner(window.festoraUid)) {
              const pending = await window.festoraDb.collection("events").where("approvalStatus", "==", "pending").get();
              pending.docs.forEach(function (doc) {
                if (mine.some(function (e) { return e.id === doc.id; })) return;
                const d = doc.data();
                mine.push({
                  id: doc.id, owner: (d.creatorEmail || "").toLowerCase(), title: d.title,
                  category: d.category, description: d.description || "", isoDate: d.date,
                  time: d.time || "", mode: d.mode || "Offline", venue: d.venue || "",
                  organizer: d.organizer || "", contact: d.contact || "", limit: Number(d.limit) || 0,
                  fee: Number(d.fee) || 0, rules: d.rules || "", posterUrl: d.posterUrl || "", status: "Pending"
                });
              });
            }
          }
          const communityEvents = published.map(toDiscoverEvent);
          if (window.festoraSetEvents) window.festoraSetEvents(communityEvents);
          if (window.festoraSetLiveEvents) window.festoraSetLiveEvents(communityEvents);
        } catch (err) {
          notify("Community events could not be loaded: " + err.message);
        }
        refreshPanel();
      }

      function refreshPanel() {
        const active = document.querySelector(".ptab.is-active");
        if (active && active.dataset.ptab === "myevents") active.click();
      }

      async function renderMyEvents(panel) {
        if (!owner) {
          panel.appendChild(emptyNote("Sign in to create events and manage them here."));
          return;
        }
        const isOwner = window.festoraIsOwner ? await window.festoraIsOwner(window.festoraUid) : false;
        const top = document.createElement("div");
        top.className = "my-event__top";
        const add = document.createElement("button");
        add.type = "button";
        add.className = "btn btn--plum btn--sm";
        add.textContent = "Create new event";
        add.addEventListener("click", function () { openCreate(null); });
        top.appendChild(add);
        panel.appendChild(top);

        if (!mine.length) {
          panel.appendChild(emptyNote("You have not created any events yet."));
          return;
        }
        const list = document.createElement("div");
        list.style.display = "grid";
        list.style.gap = "12px";
        mine.forEach(function (e) {
          const card = document.createElement("div");
          card.className = "my-event";
          const head = document.createElement("div");
          head.className = "my-event__top";
          const title = document.createElement("h4");
          title.textContent = e.title;
          const pill = document.createElement("span");
          pill.className = "status-pill" + (e.status !== "Published" ? " is-cancelled" : "");
          pill.textContent = e.status;
          head.appendChild(title);
          head.appendChild(pill);
          if (e.posterUrl) {
            const thumb = document.createElement("img");
            thumb.src = e.posterUrl;
            thumb.alt = "Poster for " + e.title;
            thumb.addEventListener("error", function () { window.posterFallback(thumb); });
            thumb.style.cssText = "width:100%;max-height:220px;object-fit:cover;border-radius:14px;display:block;";
            card.appendChild(thumb);
          }
          const meta = document.createElement("p");
          meta.textContent = [formatDateText(e.isoDate), e.time, e.mode === "Online" ? "Online" : e.venue].join(" · ");
          const details = document.createElement("p");
          details.textContent = "Organiser: " + e.organizer + " · Contact: " + e.contact
            + " · Limit: " + e.limit + " · Fee: " + (e.fee ? "₹" + e.fee : "Free") + " · Status: " + e.status;
          const regs = document.createElement("div");
          regs.className = "my-event__regs";
          regs.hidden = true;
          const actions = document.createElement("div");
          actions.className = "my-event__actions";
          actions.appendChild(actionButton("View event", "btn btn--outline btn--sm", function () {
            if (window.festoraOpenEvent) window.festoraOpenEvent("u-" + e.id);
          }));
          actions.appendChild(actionButton("Edit", "btn btn--outline btn--sm", function () { openCreate(e); }));
          actions.appendChild(actionButton("Registrations", "btn btn--outline btn--sm", function () { showRegistrations(e, regs); }));
          actions.appendChild(actionButton("Delete", "btn btn--outline btn--sm", function () { removeEvent(e); }));
          if (isOwner && e.status === "Pending") {
            actions.appendChild(actionButton("Approve", "btn btn--plum btn--sm", function () { setApproval(e, "approved", ""); }));
            actions.appendChild(actionButton("Reject", "btn btn--outline btn--sm", function () { setApproval(e, "rejected", "Rejected by administrator"); }));
          }
          card.appendChild(head);
          card.appendChild(meta);
          card.appendChild(details);
          card.appendChild(actions);
          card.appendChild(regs);
          list.appendChild(card);
        });
        panel.appendChild(list);
      }

      function actionButton(label, cls, handler) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.textContent = label;
        b.addEventListener("click", handler);
        return b;
      }

      function emptyNote(text) {
        const p = document.createElement("p");
        p.className = "pempty";
        p.textContent = text;
        return p;
      }

      async function showRegistrations(e, box) {
        box.hidden = false;
        box.textContent = "Loading registrations…";
        try {
          const snap = await window.festoraDb.collection("registrations").where("eventId", "==", e.id).get();
          const names = snap.docs.map(function (doc) { return doc.data().studentEmail; });
          box.textContent = snap.size + " of " + e.limit + " places taken."
            + (names.length ? " Registered: " + names.join(", ") : " No registrations yet.");
        } catch (err) {
          box.textContent = "Registrations could not be loaded: " + (err.message || err.code);
        }
      }

      async function setApproval(e, status, reason) {
        if (!window.festoraIsOwner || !(await window.festoraIsOwner(window.festoraUid))) {
          notify("Only the FESTORA owner can approve or reject events.");
          return;
        }
        try {
          await window.festoraDb.collection("events").doc(e.id).update({
            approvalStatus: status,
            rejectionReason: reason,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          notify(status === "approved" ? "Event approved and published." : "Event rejected.");
          await loadEvents();
        } catch (err) {
          notify("The event status could not be updated: " + (err.message || err.code));
        }
      }

      async function removeEvent(e) {
        if (!window.confirm("Delete \u201C" + e.title + "\u201D? This cannot be undone.")) return;
        try {
          await window.festoraDb.collection("events").doc(e.id).delete();
          notify("Event deleted.");
          await loadEvents();
        } catch (err) {
          notify(err.message);
        }
      }

      window.festoraPanel = function (tab, panel) {
        if (tab === "myevents") renderMyEvents(panel);
      };

      /* ---------- Entry points ---------- */
      $("open-create").addEventListener("click", function () {
        if (window.festoraGate) window.festoraGate(function () { openCreate(null); });
      });
      $("pm-create").addEventListener("click", function () {
        $("profile-menu").hidden = true;
        if (window.festoraGate) window.festoraGate(function () { openCreate(null); });
      });

      document.addEventListener("festora:signedin", function (event) {
        owner = ((event.detail && event.detail.email) || "").toLowerCase();
        loadEvents();
        refreshServerScores();
      });
      document.addEventListener("festora:signedout", function () {
        owner = "";
        mine = [];
        window.festoraServerScores = {};
        refreshPanel();
      });

      document.addEventListener("festora:registered", function () { refreshServerScores(); });

      loadEvents();
    })();
