/* FESTORA Firebase authentication, profiles and event registration. */
(function () {
  "use strict";

  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyB71_jJcL_KVtS9z7dKErYsdwpf4bn4Yzc",
  authDomain: "festora-230d3.firebaseapp.com",
  projectId: "festora-230d3",
  storageBucket: "festora-230d3.firebasestorage.app",
  messagingSenderId: "824326792498",
  appId: "1:824326792498:web:538008d064584993ec632b",
  measurementId: "G-M15V79BCWM"
};

  const firebaseReady = typeof firebase !== "undefined";
  if (firebaseReady && !firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }

  const firebaseAuth = firebaseReady ? firebase.auth() : null;
  const db = firebaseReady ? firebase.firestore() : null;

  window.festoraDb = db;

  if (firebaseAuth) {
    firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
      .catch(function (err) {
        console.warn("Firebase persistence could not be enabled:", err);
      });
  }

  const modal = document.getElementById("auth-modal");
  const context = document.getElementById("auth-context");
  const form = document.getElementById("auth-form");
  const emailInput = document.getElementById("auth-email");
  const passwordInput = document.getElementById("auth-password");
  const statusEl = document.getElementById("auth-status");
  const submitBtn = document.getElementById("auth-submit");
  const authEyebrow = document.getElementById("auth-eyebrow");
  const authTitle = document.getElementById("auth-title");
  const modeToggle = document.getElementById("auth-mode-toggle");
  const forgotBtn = document.getElementById("auth-forgot");
  const nameInput = document.getElementById("auth-name");
  const confirmInput = document.getElementById("auth-confirm");
  const phoneInput = document.getElementById("auth-phone");
  const toast = document.getElementById("toast");

  let authMode = "signin";
  let pending = null;
  let user = null;
  let pendingProfile = null;

  const profileJobs = {};

  function showToast(message) {
    if (!toast) return;

    toast.textContent = message;
    toast.hidden = false;

    clearTimeout(showToast.timer);

    showToast.timer = setTimeout(function () {
      toast.hidden = true;
    }, 3200);
  }

  async function ensureStudentProfile(firebaseUser, extra) {
    if (!db || !firebaseUser) return null;

    if (!profileJobs[firebaseUser.uid]) {
      const details = extra || pendingProfile || {};

      profileJobs[firebaseUser.uid] = (async function () {
        const ref = db.collection("users").doc(firebaseUser.uid);
        const snap = await ref.get();

        if (snap.exists) return snap.data();

        const profile = {
          uid: firebaseUser.uid,
          fullName: (
            details.fullName ||
            firebaseUser.displayName ||
            ""
          ).trim(),
          email: (firebaseUser.email || "").toLowerCase(),
          phone: (details.phone || "").trim(),
          role: "student",
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        await ref.set(profile);

        return profile;
      })().catch(function (err) {
        delete profileJobs[firebaseUser.uid];
        throw err;
      });
    }

    return profileJobs[firebaseUser.uid];
  }

  if (firebaseAuth) {
    firebaseAuth.onAuthStateChanged(function (firebaseUser) {
      window.festoraUid = firebaseUser ? firebaseUser.uid : "";

      user = firebaseUser
        ? {
            uid: firebaseUser.uid,
            email: firebaseUser.email
          }
        : null;

      if (firebaseUser) {
        ensureStudentProfile(firebaseUser).catch(function (err) {
          console.warn("Profile check failed:", err);
        });

        document.dispatchEvent(
          new CustomEvent("festora:signedin", {
            detail: user
          })
        );
      } else {
        document.dispatchEvent(
          new CustomEvent("festora:signedout")
        );
      }
    });
  }

  function openAuth(message, onSuccess) {
    if (!firebaseAuth) {
      showToast("Sign-in is unavailable. Firebase could not load.");
      return;
    }

    pending = onSuccess || null;
    context.textContent = message;
    statusEl.textContent = "";

    setAuthMode(authMode);

    modal.hidden = false;

    setTimeout(function () {
      emailInput.focus();
    }, 60);
  }

  function closeAuth() {
    modal.hidden = true;
    pending = null;
    form.reset();
    submitBtn.disabled = false;
  }

  async function isOwnerAccount(uid) {
    if (!db || !uid) return false;

    try {
      const snap = await db.collection("admins").doc(uid).get();

      return snap.exists && snap.data().role === "owner";
    } catch (err) {
      return false;
    }
  }

  window.festoraIsOwner = isOwnerAccount;

  function setAuthMode(mode) {
    authMode = mode;

    const signup = mode === "signup";

    document.querySelectorAll(".auth-signup-only")
      .forEach(function (field) {
        field.hidden = !signup;
      });

    authEyebrow.textContent = signup
      ? "New student account"
      : "Member sign in";

    authTitle.textContent = signup
      ? "Join FESTORA"
      : "Sign in to FESTORA";

    submitBtn.textContent = signup
      ? "Create account"
      : "Sign in";

    modeToggle.textContent = signup
      ? "Already have an account? Sign in"
      : "New to FESTORA? Create an account";

    passwordInput.setAttribute(
      "autocomplete",
      signup ? "new-password" : "current-password"
    );

    forgotBtn.hidden = signup;
  }

  modeToggle.addEventListener("click", function () {
    setAuthMode(
      authMode === "signup" ? "signin" : "signup"
    );
  });

  forgotBtn.addEventListener("click", async function () {
    const email = emailInput.value.trim();

    if (!firebaseAuth) return;

    if (!emailInput.checkValidity() || !email) {
      statusEl.textContent =
        "Enter your email address above, then click Forgot password again.";

      statusEl.className = "form-status is-error";
      return;
    }

    try {
      await firebaseAuth.sendPasswordResetEmail(email);

      statusEl.textContent =
        "If an account exists for " + email +
        ", a password reset link has been sent.";

      statusEl.className = "form-status";
    } catch (err) {
      statusEl.textContent =
        err && err.code === "auth/invalid-email"
          ? "That email address is not valid."
          : "If an account exists for " + email +
            ", a password reset link has been sent.";

      statusEl.className =
        "form-status" +
        (err && err.code === "auth/invalid-email"
          ? " is-error"
          : "");
    }
  });

  function validPhone(value) {
    return value === "" || /^[+]?[0-9 ()-]{7,20}$/.test(value);
  }

  async function signUp(fullName, email, password, phone) {
    if (!firebaseAuth || !db) {
      throw new Error(
        "Account creation is not available right now."
      );
    }

    pendingProfile = {
      fullName: fullName,
      phone: phone
    };

    try {
      const cred =
        await firebaseAuth.createUserWithEmailAndPassword(
          email,
          password
        );

      try {
        await cred.user.updateProfile({
          displayName: fullName
        });
      } catch (err) {}

      await ensureStudentProfile(cred.user, {
        fullName: fullName,
        phone: phone
      });

      return {
        uid: cred.user.uid,
        email: cred.user.email
      };
    } finally {
      pendingProfile = null;
    }
  }

  function signUpMessage(err) {
    const messages = {
      "auth/email-already-in-use":
        "An account with this email already exists. Sign in instead.",

      "auth/weak-password":
        "That password is too weak. Use at least 6 characters.",

      "auth/invalid-email":
        "That email address is not valid.",

      "auth/operation-not-allowed":
        "Email/Password sign-up is not turned on in Firebase Authentication.",

      "auth/network-request-failed":
        "No connection to Firebase. Check your internet connection."
    };

    return messages[err && err.code] ||
      (
        err && err.message
          ? "Could not create the account: " + err.message
          : "Could not create the account."
      );
  }

  async function signIn(email, password) {
    if (!firebaseAuth) {
      throw new Error("Sign-in is not available right now.");
    }

    const result =
      await firebaseAuth.signInWithEmailAndPassword(
        email,
        password
      );

    return {
      uid: result.user.uid,
      email: result.user.email
    };
  }

  function signInMessage(err) {
    const messages = {
      "auth/invalid-credential":
        "Email or password is wrong, or the account does not exist.",

      "auth/wrong-password":
        "The password is wrong.",

      "auth/user-not-found":
        "No account exists for this email.",

      "auth/invalid-email":
        "That email address is not valid.",

      "auth/user-disabled":
        "This account has been disabled.",

      "auth/too-many-requests":
        "Too many attempts. Wait a few minutes and try again.",

      "auth/network-request-failed":
        "No connection to Firebase. Check your internet connection.",

      "auth/operation-not-allowed":
        "Email/Password sign-in is not enabled in Firebase.",

      "auth/invalid-api-key":
        "The Firebase API key is not valid."
    };

    return messages[err && err.code] ||
      (
        err && err.message
          ? "Sign in failed: " + err.message
          : "Sign in failed."
      );
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (authMode === "signup") {
      const fullName = nameInput.value.trim();
      const phone = phoneInput.value.trim();

      if (fullName.length < 2) {
        statusEl.textContent =
          "Enter your full name (at least 2 characters).";

        statusEl.className = "form-status is-error";
        return;
      }

      if (!emailInput.checkValidity() || password.length < 6) {
        statusEl.textContent =
          "Enter a valid email and a password of at least 6 characters.";

        statusEl.className = "form-status is-error";
        return;
      }

      if (password !== confirmInput.value) {
        statusEl.textContent =
          "The two passwords do not match.";

        statusEl.className = "form-status is-error";
        return;
      }

      if (!validPhone(phone)) {
        statusEl.textContent =
          "Enter a valid phone number, or leave it empty.";

        statusEl.className = "form-status is-error";
        return;
      }

      submitBtn.disabled = true;
      statusEl.textContent = "Creating your account…";

      try {
        const account = await signUp(
          fullName,
          email,
          password,
          phone
        );

        const next = pending;

        closeAuth();
        setAuthMode("signin");

        showToast("Welcome to FESTORA, " + fullName + ".");

        if (next) next(account);
      } catch (err) {
        statusEl.textContent = signUpMessage(err);
        statusEl.className = "form-status is-error";
        submitBtn.disabled = false;
      }

      return;
    }

    if (!emailInput.checkValidity() || password.length < 6) {
      statusEl.textContent =
        "Enter a valid email and a password of at least 6 characters.";

      statusEl.className = "form-status is-error";
      return;
    }

    submitBtn.disabled = true;
    statusEl.textContent = "Signing in…";

    try {
      user = await signIn(email, password);

      const next = pending;

      closeAuth();

      if (next) next(user);
    } catch (err) {
      statusEl.textContent = signInMessage(err);
      statusEl.className = "form-status is-error";
      submitBtn.disabled = false;
    }
  });

  modal.addEventListener("click", function (event) {
    if (event.target.closest("[data-auth-close]")) {
      closeAuth();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !modal.hidden) {
      closeAuth();
    }
  });

  // ==========================================
  // SUPABASE EVENT REGISTRATION
  // ==========================================

  async function saveRegistration(info, account) {
    try {
      const currentUser =
        firebaseAuth && firebaseAuth.currentUser;

      if (!currentUser || currentUser.uid !== account.uid) {
        throw new Error("Please sign in again.");
      }

      if (
        !window.festoraSupabase ||
        !window.festoraSupabase.functions
      ) {
        throw new Error(
          "Supabase is not connected. Check js/supabase.js."
        );
      }

      const idToken = await currentUser.getIdToken();

      const eventId = info.id
        ? String(info.id).replace(/^u-/, "")
        : String(info.title)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "");

      const { data, error } =
        await window.festoraSupabase.functions.invoke(
          "save-registration",
          {
            body: {
              event_id: eventId,
              event_title: info.title,
              student_name:
                currentUser.displayName ||
                currentUser.email
            },
            headers: {
              Authorization: "Bearer " + idToken
            }
          }
        );

      if (error) {
        let serverMessage = error.message || "Unknown error";

        console.error(
          "Supabase function error:",
          error
        );

        if (error.context) {
          try {
            const response = error.context;

            console.error(
              "Edge Function HTTP status:",
              response.status
            );

            const responseText = await response.clone().text();

            console.error(
              "Edge Function response:",
              responseText
            );

            try {
              const responseJson = JSON.parse(responseText);

              serverMessage =
                responseJson.error ||
                responseJson.message ||
                serverMessage;
            } catch (parseError) {
              if (responseText) {
                serverMessage = responseText;
              }
            }
          } catch (readError) {
            console.warn(
              "Could not read Edge Function response:",
              readError
            );
          }
        }

        throw new Error(serverMessage);
      }

      if (!data || !data.success) {
        throw new Error(
          (data && data.error) ||
          "Registration could not be saved."
        );
      }

      showToast(
        "You're registered for " + info.title + "."
      );

      document.dispatchEvent(
        new CustomEvent("festora:registered", {
          detail: {
            info: info,
            email: account.email
          }
        })
      );

      if (info.url) {
        showRedirect(info);
      }

    } catch (err) {
      console.error(
        "Supabase registration error:",
        err
      );

      showToast(
        "Registration not saved: " +
        (err.message || "Please try again.")
      );
    }
  }

  // ==========================================
  // REGISTRATION CONFIRMATION
  // ==========================================

  const registerModal =
    document.getElementById("register-modal");

  let pendingRegistration = null;

  function showRegisterConfirm(info, account) {
    pendingRegistration = {
      info: info,
      account: account
    };

    document.getElementById("register-category").textContent =
      info.category || "Event";

    document.getElementById("register-title").textContent =
      info.title;

    document.getElementById("register-desc").textContent =
      info.desc || "";

    const facts =
      document.getElementById("register-facts");

    facts.replaceChildren();

    [["Date", info.date],
     ["Venue", info.venue],
     ["Status", info.status]]
      .concat(info.facts || [])
      .filter(function (row) {
        return row[1];
      })
      .forEach(function (pair) {
        const wrap = document.createElement("div");

        wrap.appendChild(
          Object.assign(document.createElement("dt"), {
            textContent: pair[0]
          })
        );

        wrap.appendChild(
          Object.assign(document.createElement("dd"), {
            textContent: pair[1]
          })
        );

        facts.appendChild(wrap);
      });

    registerModal.hidden = false;
  }

  function closeRegisterConfirm() {
    registerModal.hidden = true;
    pendingRegistration = null;
  }

  registerModal.addEventListener("click", function (event) {
    if (event.target.closest("[data-register-close]")) {
      closeRegisterConfirm();
    }
  });

  document.getElementById("register-confirm")
    .addEventListener("click", function () {
      if (!pendingRegistration) return;

      const job = pendingRegistration;

      closeRegisterConfirm();

      saveRegistration(job.info, job.account);
    });

  function startRegistration(info) {
    if (user) {
      showRegisterConfirm(info, user);
    } else {
      openAuth(
        "Sign in to register for " + info.title + ".",
        function (account) {
          showRegisterConfirm(info, account);
        }
      );
    }
  }

  // ==========================================
  // REDIRECT MODAL
  // ==========================================

  const redirectModal =
    document.getElementById("redirect-modal");

  function showRedirect(info) {
    document.getElementById("redirect-event").textContent =
      info.title;

    const go = document.getElementById("redirect-go");

    go.href = info.url;
    go.target = "_blank";

    redirectModal.hidden = false;
  }

  document.getElementById("redirect-stay")
    .addEventListener("click", function () {
      redirectModal.hidden = true;
    });

  document.getElementById("redirect-go")
    .addEventListener("click", function () {
      redirectModal.hidden = true;
    });

  // ==========================================
  // EVENT DETAILS
  // ==========================================

  const detailsModal =
    document.getElementById("details-modal");

  function openDetails(info) {
    document.getElementById("details-category").textContent =
      info.category || "Event";

    document.getElementById("details-category-2").textContent =
      info.category || "Event";

    document.getElementById("details-title").textContent =
      info.title;

    document.getElementById("details-date").textContent =
      info.date;

    document.getElementById("details-venue").textContent =
      info.venue;

    document.getElementById("details-status").textContent =
      info.status;

    document.getElementById("details-desc").textContent =
      info.desc;

    const facts =
      document.getElementById("details-facts");

    facts.replaceChildren();

    (info.facts || []).forEach(function (pair) {
      const wrap = document.createElement("div");

      wrap.appendChild(
        Object.assign(document.createElement("dt"), {
          textContent: pair[0]
        })
      );

      wrap.appendChild(
        Object.assign(document.createElement("dd"), {
          textContent: pair[1]
        })
      );

      facts.appendChild(wrap);
    });

    facts.hidden = !(info.facts && info.facts.length);

    detailsModal.hidden = false;
  }

  detailsModal.addEventListener("click", function (event) {
    if (event.target.closest("[data-details-close]")) {
      detailsModal.hidden = true;
    }
  });

  document.getElementById("details-register")
    .addEventListener("click", function () {
      const title =
        document.getElementById("details-title").textContent;

      detailsModal.hidden = true;

      const ev = (
        window.FESTORA_LIVE_EVENTS || []
      ).find(function (item) {
        return item.title === title;
      });

      if (ev) {
        startRegistration({
          id: ev.id || "",
          title: ev.title,
          category: ev.category,
          date: ev.date,
          venue: ev.venue,
          status: ev.status === "live"
            ? "Live now"
            : "Upcoming",
          desc: ev.desc,
          facts: ev.facts,
          url: ev.url,
          source: ev.source
        });
      }
    });

  document.addEventListener("keydown", function (event) {
    if (
      event.key === "Escape" &&
      !detailsModal.hidden
    ) {
      detailsModal.hidden = true;
    }
  });

  // ==========================================
  // NAVIGATION LOGIN
  // ==========================================

  const navLogin =
    document.querySelector(".nav-actions .btn--glass");

  if (navLogin) {
    navLogin.addEventListener("click", function (event) {
      event.preventDefault();

      if (user) {
        showToast("Signed in as " + user.email + ".");
      } else {
        openAuth(
          "Sign in to your FESTORA account.",
          function (account) {
            showToast(
              "Signed in as " + account.email + "."
            );
          }
        );
      }
    });
  }

  // ==========================================
  // GLOBAL FESTORA FUNCTIONS
  // ==========================================

  window.festoraDetails = openDetails;
  window.festoraRegister = startRegistration;

  window.festoraActivity = {
    log: function (ev, activity) {
      if (!db || !user || !ev) return;

      const eventId = String(ev.id || ev.title)
        .replace(/^u-/, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      const record = {
        uid: user.uid,
        eventId: eventId,
        eventCategory:
          String(ev.category || "Other").slice(0, 60),
        eventTitle:
          String(ev.title || "").slice(0, 200),
        activity: activity,
        createdAt:
          firebase.firestore.FieldValue.serverTimestamp()
      };

      const ref = activity === "view"
        ? db.collection("interactions").doc()
        : db.collection("interactions").doc(
            user.uid + "_" + eventId + "_" + activity
          );

      ref.set(record).catch(function (err) {
        console.warn(
          "Activity was not saved:",
          err && err.code
        );
      });
    },

    refresh: function () {
      document.dispatchEvent(
        new CustomEvent("festora:scores-updated")
      );
    }
  };

  window.festoraLogout = async function () {
    if (firebaseAuth) {
      await firebaseAuth.signOut();
    }
  };

  window.festoraGate = function (next) {
    if (user) {
      next();
    } else {
      openAuth(
        "Sign in to use your FESTORA account.",
        function () {
          next();
        }
      );
    }
  };

})();