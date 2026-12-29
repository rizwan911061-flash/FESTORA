# FESTORA 2.0

## Run locally

Open this folder in VS Code and use Live Server to serve `index.html`. The site
uses relative paths for its stylesheet, JavaScript modules, and local images.

## Project layout

- `index.html` contains the page markup and loads the scripts in dependency order.
- `css/style.css` contains the site styles.
- `images/` contains the JPEG assets used by event cards and the background.
- `js/script.js` handles the hero intro and shared navigation.
- `js/event-data.js` holds the existing event catalogue.
- `js/recommendations.js` contains the on-device recommendation model.
- `js/assistant.js` runs the FESTORA assistant.
- `js/authentication.js` handles the existing sign-in and registration flows.
- `js/live-events.js` renders live events and event media.
- `js/event-effects.js` applies event-card effects.
- `js/profile.js` handles the member profile dashboard.
- `js/discover.js` handles discovery, search, favorites, and event details.
- `js/hero-carousel.js` runs the featured-event carousel.
- `js/profile-menu.js` handles the avatar, profile dropdown, and profile tabs.
- `js/create-event.js` handles event creation and the existing Apps Script API.

The scripts are classic scripts rather than ES modules so the existing shared
`window` APIs and event-based integrations continue to work.

## Existing integrations

The project contains a Google Apps Script web-app URL used by the existing
event backend. The supplied JavaScript has no Firebase SDK initialization or
Firebase authentication references. Its sign-in form currently has an empty
authentication endpoint and therefore uses its existing local demo sign-in
behavior; configure a real authentication service before relying on it for
production accounts.
