/* Premium event cards: 3D tilt + image parallax + cursor glow.
       Skipped for reduced motion and touch screens (CSS handles tap feedback). */
    (function () {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (reduceMotion || !finePointer) return;

      document.querySelectorAll(".event-card").forEach(function (card) {
        const img = card.querySelector(".event-card__img");
        let rect = null;
        let frame = 0;

        card.addEventListener("pointerenter", function () {
          rect = card.getBoundingClientRect();
          card.classList.add("is-tilting");
        });

        card.addEventListener("pointermove", function (event) {
          if (!rect) rect = card.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width - 0.5;
          const y = (event.clientY - rect.top) / rect.height - 0.5;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(function () {
            card.style.setProperty("--rx", (-y * 7).toFixed(2) + "deg");
            card.style.setProperty("--ry", (x * 8).toFixed(2) + "deg");
            card.style.setProperty("--glow-x", ((x + 0.5) * 100).toFixed(1) + "%");
            if (img) {
              img.style.setProperty("--px", (-x * 12).toFixed(1) + "px");
              img.style.setProperty("--py", (-y * 8).toFixed(1) + "px");
            }
          });
        });

        card.addEventListener("pointerleave", function () {
          rect = null;
          cancelAnimationFrame(frame);
          card.classList.remove("is-tilting");
          card.style.setProperty("--rx", "0deg");
          card.style.setProperty("--ry", "0deg");
          if (img) {
            img.style.setProperty("--px", "0px");
            img.style.setProperty("--py", "0px");
          }
        });
      });
    })();
