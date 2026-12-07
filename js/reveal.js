(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var observer = null;

  /* Every block of text on a page rises into place once it is in view */
  var AUTO_STEP = 0.06;
  var AUTO_TEXT = "h1, h2, h3, h4, h5, h6, p, li, figcaption, blockquote, dt, dd";
  var AUTO_SKIP = [
    ".site-header",
    "nav",
    "dialog",
    "[aria-hidden='true']",
    "[data-brand-fly]",
    ".home-brand",
    ".home-hero__tagline",
    ".snap-card__info",
    ".image-lightbox",
    ".theme-switch",
    ".reveal"
  ].join(", ");

  function autoTag(root) {
    if (!root || !root.querySelectorAll) {
      return;
    }
    var main = document.querySelector("main") || document.body;
    var nodes = root.querySelectorAll(AUTO_TEXT);
    var i;
    var el;
    for (i = 0; i < nodes.length; i += 1) {
      el = nodes[i];
      if (!main.contains(el) && !el.closest("footer")) {
        continue;
      }
      if (el.closest(AUTO_SKIP) || el.querySelector(AUTO_TEXT)) {
        continue;
      }
      if (!el.textContent.trim()) {
        continue;
      }
      el.classList.add("reveal");
      el.setAttribute("data-reveal-auto", "");
    }
  }

  function applyStagger(el) {
    if (el.hasAttribute("data-reveal-delay-set")) {
      return;
    }

    var group = el.closest("[data-reveal-stagger]");
    if (!group) {
      return;
    }

    var items = group.querySelectorAll(".reveal");
    var index = 0;
    var i;
    for (i = 0; i < items.length; i += 1) {
      if (items[i] === el) {
        index = i;
        break;
      }
    }
    var step = parseFloat(group.getAttribute("data-reveal-stagger"));
    if (isNaN(step)) {
      step = 0.16;
    }
    el.style.setProperty("--reveal-delay", index * step + "s");
    el.setAttribute("data-reveal-delay-set", "true");
  }

  function revealEl(el) {
    if (el.classList.contains("is-inview")) {
      return;
    }
    applyStagger(el);
    el.classList.add("is-inview");
  }

  function observe(el) {
    if (el.getAttribute("data-reveal-bound") === "true") {
      return;
    }

    if (document.documentElement.classList.contains("is-hero-intro")) {
      return;
    }

    el.setAttribute("data-reveal-bound", "true");

    if (reduceMotion || !observer) {
      revealEl(el);
      return;
    }

    observer.observe(el);
  }

  function scan(root) {
    var scope = root || document;
    var nodes;
    var i;

    if (scope.classList && scope.classList.contains("reveal")) {
      observe(scope);
    }

    if (!scope.querySelectorAll) {
      return;
    }

    nodes = scope.querySelectorAll(".reveal");
    for (i = 0; i < nodes.length; i += 1) {
      observe(nodes[i]);
    }
  }

  if (!reduceMotion && typeof IntersectionObserver === "function") {
    observer = new IntersectionObserver(
      function (entries) {
        var batch = 0;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) {
            return;
          }
          var el = entry.target;
          /* Text that enters together lands one after another */
          if (el.hasAttribute("data-reveal-auto") && !el.closest("[data-reveal-stagger]")) {
            el.style.setProperty("--reveal-delay", Math.min(batch, 5) * AUTO_STEP + "s");
            el.setAttribute("data-reveal-delay-set", "true");
            batch += 1;
          }
          revealEl(el);
          observer.unobserve(el);
        });
      },
      {
        threshold: 0,
        rootMargin: "0px 0px -8% 0px",
      }
    );
  } else if (!reduceMotion) {
    document.documentElement.classList.remove("js-reveal");
  }

  function revealNow(root) {
    var scope = root || document;
    var nodes;
    var i;

    function go(el) {
      el.setAttribute("data-reveal-bound", "true");
      revealEl(el);
      if (observer) {
        observer.unobserve(el);
      }
    }

    if (scope.classList && scope.classList.contains("reveal")) {
      go(scope);
    }

    if (!scope || !scope.querySelectorAll) {
      return;
    }

    nodes = scope.querySelectorAll(".reveal");
    for (i = 0; i < nodes.length; i += 1) {
      go(nodes[i]);
    }
  }

  window.RevealText = {
    scan: scan,
    revealNow: revealNow,
  };

  function init() {
    if (document.documentElement.classList.contains("js-reveal")) {
      autoTag(document.body);
      if (typeof MutationObserver === "function") {
        new MutationObserver(function (records) {
          records.forEach(function (record) {
            record.addedNodes.forEach(function (node) {
              if (node.nodeType !== 1) {
                return;
              }
              autoTag(node.parentNode || node);
              scan(node);
            });
          });
        }).observe(document.body, { childList: true, subtree: true });
      }
    }
    scan(document);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
