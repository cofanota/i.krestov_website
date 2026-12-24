(function () {
  "use strict";

  var CHUNK_DESKTOP = 10;
  var CHUNK_MOBILE = 5;
  var MOBILE_MQ = "(max-width: 48rem)";

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function qsa(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function isMobile() {
    return window.matchMedia(MOBILE_MQ).matches;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* —— Extended header ——
     Two states, open (hero or case cover) and closed (content under the
     header). The first scroll gesture plays the whole move; it is timed, not
     tied to distance, so it cannot stop halfway. Layout changes once, then only
     transform and opacity animate. Scrolling is native as soon as it is closed.
     When the panel is taller than the screen, or motion is reduced, the panel
     simply scrolls.

     options: page, header, panel (what tucks away), mover (what slides),
     columns (selector of inner scrollers), allowed(), setDocked(docked),
     and optionally prepare(open, height) → play() → [Animation], onFree(). */
  var MOVE_MS = 620;
  var GLIDE = "cubic-bezier(0.34, 1, 0.4, 1)"; /* page and its rules: no overshoot */
  var SNAP = "cubic-bezier(0.34, 1.106, 0.4, 1)"; /* logo only: a hair past, then home */
  var GESTURE_GAP = 120;

  function createSnapHeader(options) {
    var root = document.documentElement;
    var page = options.page;
    var main = options.mover;
    var hero = options.panel;
    var header = options.header;
    var setDocked = options.setDocked;
    var motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    var snaps = null; /* null until the first layout pass */
    var open = true;
    var moving = false;
    var locked = false;
    var openAtTop = false;
    var heroHeight = 0;

    function overlayOpen() {
      return (
        page.classList.contains("is-post-open") ||
        page.classList.contains("is-menu-open") ||
        page.classList.contains("image-lightbox-open")
      );
    }

    function setLocked(next) {
      locked = next;
      root.classList.toggle("is-hero-locked", next);
    }

    /* Reload and Back return to the state this history entry was left in. */
    function remember() {
      try {
        window.history.replaceState(
          Object.assign({}, window.history.state, { heroClosed: !open }),
          ""
        );
      } catch (error) {}
    }

    function place(nextOpen) {
      open = nextOpen;
      page.classList.toggle("is-hero-closed", !open);
    }

    function jump(nextOpen) {
      place(nextOpen);
      setDocked(!open);
      setLocked(open);
      remember();
    }

    /* —— The move —— */
    function play(nextOpen) {
      if (moving || open === nextOpen) return;
      if (typeof main.animate !== "function") {
        jump(nextOpen);
        return;
      }
      moving = true;
      openAtTop = false;
      setLocked(true);

      var extra = options.prepare ? options.prepare(nextOpen, heroHeight) : null;
      place(nextOpen);
      page.classList.add("is-brand-moving");
      setDocked(false);

      var running = [
        main.animate(
          {
            transform: [
              "translate3d(0, " + (open ? -heroHeight : heroHeight) + "px, 0)",
              "translate3d(0, 0, 0)",
            ],
          },
          { duration: MOVE_MS, easing: GLIDE, fill: "both" }
        ),
      ].concat(extra ? extra() : []);

      var settled = false;
      function settle() {
        if (settled) return;
        settled = true;
        setDocked(!open);
        page.classList.remove("is-brand-moving");
        running.forEach(function (animation) {
          animation.cancel();
        });
        moving = false;
        remember();
        if (!open) releaseAfter(performance.now() + 400);
      }
      running[0].onfinish = settle;
      /* The page must never stay locked if the browser holds back frames. */
      window.setTimeout(settle, MOVE_MS + 250);
    }

    /* Let the tail of the flick that closed the header die out before the
       columns start to scroll. */
    function releaseAfter(deadline) {
      if (open || moving || !locked) return;
      var now = performance.now();
      var quiet = GESTURE_GAP - (now - wheelAt);
      if (quiet <= 0 || now >= deadline) {
        setLocked(false);
        return;
      }
      window.setTimeout(function () {
        releaseAfter(deadline);
      }, quiet);
    }

    /* —— Input. All passive: the lock is CSS, nothing here blocks scrolling —— */
    /* A gallery that can still scroll in this direction keeps the gesture (cover stays open) */
    function galleryCanScroll(target, delta) {
      var gallery = target && target.closest && target.closest(".case-2027__rail");
      if (!gallery) return false;
      var max = gallery.scrollHeight - gallery.clientHeight;
      if (max <= 1) return false;
      return delta > 0 ? gallery.scrollTop < max - 1 : gallery.scrollTop > 1;
    }

    function atTop(target) {
      if (window.scrollY > 0) return false;
      var column = target && target.closest && target.closest(options.columns);
      return !column || column.scrollTop <= 0;
    }

    var wheelAt = -1000;
    var wheelSize = 0;
    var wheelTravel = 0;
    var armed = false;

    function onWheel(event) {
      if (!snaps || event.ctrlKey || overlayOpen()) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      var delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      var size = Math.abs(delta);
      var now = performance.now();
      var paused = now - wheelAt > GESTURE_GAP;
      /* Inertia only fades; a jump in size is a new push. */
      var fresh = paused || (size > 20 && size > wheelSize * 1.8);
      wheelAt = now;
      wheelSize = size;
      if (delta > 0) openAtTop = false;
      if (moving) {
        armed = false;
        return;
      }
      if (open && galleryCanScroll(event.target, delta)) {
        armed = false;
        wheelTravel = 0;
        return;
      }
      if (paused || wheelTravel * delta < 0) wheelTravel = 0;
      wheelTravel += delta;
      if (fresh) {
        armed = open || atTop(event.target);
        if (locked && !open) setLocked(false);
      }
      if (!armed) return;
      if (open && wheelTravel > 3) play(false);
      else if (!open && wheelTravel < -24 && atTop(event.target)) play(true);
    }

    var touch = null;

    function onTouchStart(event) {
      openAtTop = false;
      touch = null;
      if (!snaps || moving || overlayOpen() || event.touches.length !== 1) return;
      if (!open && !atTop(event.target)) return;
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }

    function onTouchMove(event) {
      if (!touch) return;
      if (moving || event.touches.length !== 1) {
        touch = null;
        return;
      }
      var dx = event.touches[0].clientX - touch.x;
      var dy = event.touches[0].clientY - touch.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        touch = null;
        return;
      }
      if (open && dy < 0) {
        if (galleryCanScroll(event.target, -dy)) {
          touch = null;
          return;
        }
        touch = null;
        play(false);
      } else if (!open && dy > 40 && atTop(event.target)) {
        touch = null;
        play(true);
      } else if (!open && dy < 0) {
        touch = null;
      }
    }

    function onKeyDown(event) {
      if (!snaps || event.defaultPrevented || overlayOpen()) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      var target = event.target;
      if (target.closest && target.closest("input, textarea, select")) return;
      var space = event.key === " " && !target.closest("a, button, [role='button']");
      var down =
        event.key === "ArrowDown" ||
        event.key === "PageDown" ||
        (space && !event.shiftKey);
      var up =
        event.key === "ArrowUp" ||
        event.key === "PageUp" ||
        event.key === "Home" ||
        (space && event.shiftKey);
      if (open && event.key === "End") {
        jump(false);
        setLocked(false);
      } else if (open && down) {
        event.preventDefault();
        play(false);
      } else if (!open && up && atTop(target)) {
        event.preventDefault();
        play(true);
      }
    }

    function toTop() {
      if (moving || overlayOpen()) return;
      if (snaps && window.scrollY <= 0) {
        play(true);
        return;
      }
      openAtTop = snaps;
      window.scrollTo({ top: 0, behavior: motion.matches ? "auto" : "smooth" });
    }

    function onScroll() {
      if (!snaps || moving || overlayOpen()) return;
      var y = window.scrollY;
      if (open && y > 0) {
        /* Keyboard focus or find-in-page went below the hero. */
        jump(false);
        setLocked(false);
        window.scrollTo(0, Math.max(0, y - heroHeight));
      } else if (openAtTop && y <= 0) {
        play(true);
      }
    }

    /* —— Layout —— */
    var stopFree = null;

    function layout() {
      if (moving || overlayOpen()) return;
      heroHeight = hero.getBoundingClientRect().height;
      page.style.setProperty("--hero-height", heroHeight + "px");
      page.style.setProperty("--header-offset", header.offsetHeight + "px");
      var next =
        options.allowed() &&
        !motion.matches &&
        heroHeight > 0 &&
        header.offsetHeight + heroHeight <= root.clientHeight;
      if (next === snaps) return;
      var first = snaps === null;
      snaps = next;
      if (stopFree) stopFree();
      stopFree = null;
      var y = window.scrollY;

      if (snaps) {
        var state = window.history.state;
        var restored = first && !!(state && state.heroClosed);
        var hash = first && window.location.hash.length > 1;
        if (restored || hash || y > 0) {
          jump(false);
          setLocked(false);
          if (hash && !restored) {
            var target = document.getElementById(window.location.hash.slice(1));
            if (target) target.scrollIntoView();
          } else if (!restored) {
            window.scrollTo(0, Math.max(0, y - heroHeight));
          }
        } else {
          jump(true);
        }
        return;
      }

      var wasClosed = !open;
      place(true);
      setLocked(false);
      setDocked(false);
      if (wasClosed) window.scrollTo(0, y + heroHeight);
      if (options.onFree) stopFree = options.onFree(overlayOpen);
    }

    /* In-page links measure against the closed layout. */
    document.addEventListener(
      "click",
      function (event) {
        var link = event.target.closest && event.target.closest('a[href^="#"]');
        if (!link || !snaps || !open || moving) return;
        jump(false);
        setLocked(false);
      },
      true
    );
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", layout);
    if (typeof motion.addEventListener === "function") {
      motion.addEventListener("change", layout);
    }
    layout();
    if (typeof window.ResizeObserver === "function") {
      new window.ResizeObserver(layout).observe(hero);
    }
    return { toTop: toTop };
  }

  window.SnapHeader = { create: createSnapHeader };

  /* Home: the big mark shrinks into the header. */
  function initBrandScroll() {
    var page = qs(".page--home-2027");
    var main = qs(".page-main");
    var hero = qs("[data-home-hero]");
    var heroImg = qs("[data-brand-hero-img]");
    var header = qs("[data-site-header]");
    var slot = qs("[data-brand-slot]");
    var fly = qs("[data-brand-fly]");
    if (!page || !main || !hero || !heroImg || !header || !slot || !fly) return;
    var copy = qsa(".home-hero__tagline, .home-hero__intro", hero).concat(
      qsa("[data-header-title]", header)
    );

    function setDocked(docked) {
      page.classList.toggle("is-brand-docked", docked);
      slot.setAttribute("aria-hidden", docked ? "false" : "true");
      if (docked) {
        slot.setAttribute("role", "button");
        slot.setAttribute("aria-label", "Back to top");
        slot.tabIndex = 0;
      } else {
        slot.removeAttribute("role");
        slot.removeAttribute("aria-label");
        slot.removeAttribute("tabindex");
      }
    }

    function prepare(open, height) {
      var from = heroImg.getBoundingClientRect();
      var to = slot.getBoundingClientRect();
      var top = from.top + (open ? height : 0);
      fly.style.left = from.left + "px";
      fly.style.top = top + "px";
      fly.style.width = from.width + "px";
      fly.style.height = from.height + "px";
      var big = "translate3d(0, 0, 0) scale(1)";
      var small =
        "translate3d(" +
        (to.left - from.left) +
        "px, " +
        (to.top - top) +
        "px, 0) scale(" +
        to.width / from.width +
        ")";
      return function () {
        return [
          fly.animate(
            { transform: open ? [small, big] : [big, small] },
            { duration: MOVE_MS, easing: SNAP, fill: "both" }
          ),
        ].concat(
          copy.map(function (el) {
            return el.animate(
              { opacity: open ? [0, 1] : [1, 0] },
              open
                ? { duration: 260, delay: 240, easing: "ease-out", fill: "both" }
                : { duration: 110, easing: "ease-out", fill: "both" }
            );
          })
        );
      };
    }

    /* The hero scrolls normally: show the header mark once the big one has left. */
    function onFree(overlayOpen) {
      if (typeof window.IntersectionObserver !== "function") return null;
      var watcher = new window.IntersectionObserver(
        function (entries) {
          if (!overlayOpen()) setDocked(!entries[entries.length - 1].isIntersecting);
        },
        { rootMargin: "-" + header.offsetHeight + "px 0px 0px 0px" }
      );
      watcher.observe(heroImg);
      return function () {
        watcher.disconnect();
      };
    }

    var snap = createSnapHeader({
      page: page,
      header: header,
      panel: hero,
      mover: main,
      columns: ".home-col__scroll",
      allowed: function () {
        return true;
      },
      setDocked: setDocked,
      prepare: prepare,
      onFree: onFree,
    });

    function toTop() {
      if (page.classList.contains("is-brand-docked")) snap.toTop();
    }

    header.addEventListener("click", function (event) {
      if (event.target.closest("a, button, [data-theme-desktop], [data-theme-mobile]")) return;
      toTop();
    });
    slot.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      toTop();
    });
  }

  /* —— Mobile menu (full-page posts-style panel) —— */
  function initMobileMenu() {
    var toggle = qs("[data-menu-toggle]");
    var panel = qs("[data-menu-panel]");
    var page = qs(".page--home-2027, .page--case-2027");
    if (!toggle || !panel) return;

    var scrollY = 0;

    function setOpen(open) {
      panel.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      document.documentElement.classList.toggle("is-menu-open", open);
      document.body.classList.toggle("is-menu-open", open);
      if (page) page.classList.toggle("is-menu-open", open);
      if (open) {
        scrollY = window.scrollY || 0;
        document.body.style.top = "-" + scrollY + "px";
      } else {
        document.body.style.top = "";
        window.scrollTo(0, scrollY);
      }
    }

    toggle.addEventListener("click", function () {
      setOpen(!panel.classList.contains("is-open"));
    });

    qsa("a", panel).forEach(function (link) {
      link.addEventListener("click", function () {
        setOpen(false);
      });
    });

    window.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && panel.classList.contains("is-open")) {
        setOpen(false);
      }
    });
  }

  /* —— Media helpers —— */
  function mediaHtml(media, className) {
    if (!media) return "";
    if (media.type === "video") {
      return (
        '<video class="' +
        (className ? className + " " : "") +
        'home-feed__video" muted playsinline webkit-playsinline loop autoplay preload="none" poster="' +
        escapeHtml(media.poster || "") +
        '" data-src="' +
        escapeHtml(media.src || "") +
        '" aria-hidden="true"></video>'
      );
    }
    var img =
      '<img class="' +
      className +
      '" src="' +
      escapeHtml(media.src || media.poster || "") +
      '" alt="" loading="lazy" decoding="async">';
    if (!media.srcset) return img;
    return (
      '<picture><source type="image/webp" sizes="100vw" srcset="' +
      escapeHtml(media.srcset) +
      '">' +
      img +
      "</picture>"
    );
  }

  /* Snap cards: --snap-info-h = height of the hover text panel (media is pushed up by it) */
  var snapInfoObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(function (entries) {
          entries.forEach(function (entry) {
            var card = entry.target.parentElement;
            if (card) {
              card.style.setProperty("--snap-info-h", entry.target.offsetHeight + "px");
            }
          });
        })
      : null;

  function measureSnapInfo(root) {
    if (!snapInfoObserver) return;
    qsa(".snap-card__info", root).forEach(function (info) {
      if (info.dataset.measured) return;
      info.dataset.measured = "1";
      snapInfoObserver.observe(info);
    });
  }

  /* Feed videos go through the shared lazy loader (about-media.js): only near the
     viewport, two buffering at a time. */
  function hydrateVideos() {
    if (window.AboutMedia) window.AboutMedia.play();
  }

  function snapLayoutClass(item, index) {
    if (item.layout === "native") return "snap-card--wide";
    if (item.layout === "tall") return "snap-card--tall";
    if (item.layout === "half") return "snap-card--half";
    if (index === 0 || item.layout === "wide") return "snap-card--wide";
    return "snap-card--wide";
  }

  /* layout "native": frame at the media's own ratio, so nothing is cropped */
  function snapRatioStyle(item) {
    if (item.layout !== "native" || !item.media || !item.media.width || !item.media.height) return "";
    return (
      ' style="aspect-ratio:' + item.media.width + " / " + item.media.height +
      ";--snap-ratio:" + (item.media.width / item.media.height).toFixed(4) + '"'
    );
  }

  function renderSnap(item, index) {
    var visit = item.href
      ? '<a class="btn-contact snap-card__visit" href="' +
        escapeHtml(item.href) +
        '"' +
        (item.external ? ' target="_blank" rel="noopener noreferrer"' : "") +
        '><span class="btn-contact__label">' +
        escapeHtml(item.cta || "Visit site") +
        '</span><span class="snap-card__visit-icon" aria-hidden="true"></span></a>'
      : "";
    /* A text snap is live type, not a picture: the whole card links to its page */
    var isText = !!item.media && item.media.type === "text";
    return (
      '<article class="snap-card ' +
      snapLayoutClass(item, index) +
      (isText ? " snap-card--text" : "") +
      '"' +
      snapRatioStyle(item) +
      ">" +
      (isText
        ? '<a class="snap-card__media" href="' + escapeHtml(item.href) + '">' +
          (item.media.back
            ? '<span class="snap-card__back" aria-hidden="true">' + escapeHtml(item.media.back) + "</span>"
            : "") +
          "<span>" + escapeHtml(item.media.text) + "</span></a>"
        : '<div class="snap-card__media">' + mediaHtml(item.media, "") + "</div>") +
      '<div class="snap-card__info"><p class="snap-card__title">' +
      escapeHtml(item.title) +
      "</p>" +
      visit +
      "</div></article>"
    );
  }

  /* Without hover, a tap opens a card's hovered state; a tap elsewhere closes it. */
  /* Snaps: a click opens the preview (arrows go through all snaps). On touch the
     first tap shows the text panel, the next tap on the picture opens the preview. */
  function initSnapTap() {
    var noHover = window.matchMedia("(hover: none)");
    document.addEventListener("click", function (event) {
      if (event.target.closest(".snap-card__visit, a, button")) return;
      var card = event.target.closest(".snap-card");
      if (noHover.matches) {
        qsa(".snap-card.is-active").forEach(function (el) {
          if (el !== card) el.classList.remove("is-active");
        });
        if (card && !card.classList.contains("is-active")) {
          card.classList.add("is-active");
          return;
        }
      }
      if (!card || !window.ImageLightbox || !window.ImageLightbox.openGallery) return;
      if (card.classList.contains("snap-card--text")) return;
      var cards = qsa(".snap-card:not(.snap-card--text)", card.parentElement);
      window.ImageLightbox.openGallery(cards, cards.indexOf(card));
    });
  }

  /* Case covers: high-quality WebP sizes generated next to each PNG (name-1200w.webp …) */
  function coverSrcset(src, widths) {
    var path = String(src).split("?")[0];
    if (!/\.(png|jpe?g)$/i.test(path)) return "";
    var stem = path.replace(/\.(png|jpe?g)$/i, "");
    return (widths || [1200, 2000, 2800, 3600])
      .map(function (w) {
        return stem + "-" + w + "w.webp " + w + "w";
      })
      .join(", ");
  }

  function coverFromCase(meta) {
    var hero = meta.hero || {};
    if (meta.list && meta.list.cover) {
      return { type: "image", src: meta.list.cover };
    }
    if (hero.leadCover) {
      return { type: "image", src: hero.leadCover, srcset: coverSrcset(hero.leadCover, hero.coverWidths) };
    }
    if (hero.coverPoster) {
      return { type: "image", src: hero.coverPoster };
    }
    if (hero.cover && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(hero.cover)) {
      return { type: "image", src: hero.cover, srcset: coverSrcset(hero.cover, hero.coverWidths) };
    }
    if (hero.cover) {
      return {
        type: "video",
        src: hero.cover,
        poster: hero.coverPoster || "",
      };
    }
    return null;
  }

  function behanceChip(href) {
    return (
      '<span class="behance-chip" role="link" tabindex="0" data-behance-href="' +
      escapeHtml(href) +
      '" aria-label="Behance">' +
      behanceChipInner() +
      "</span>"
    );
  }

  function behanceChipInner() {
    return '<img class="behance-chip__icon" src="assets/brand/behance-badge.svg" alt="" width="28" height="46">';
  }

  function renderCase(entry) {
    var list = entry.list || {};
    var title = list.title || entry.title || "";
    var tags = ["Case"].concat(list.tags || []).slice(0, 5);
    var desc = list.description || (entry.hero && entry.hero.description) || "";
    var path = entry.path || "";
    var cover = coverFromCase(entry);
    var tagsHtml = tags
      .map(function (tag) {
        return "<span>" + escapeHtml(tag) + "</span>";
      })
      .join("");

    return (
      '<a class="case-row" href="' +
      escapeHtml(path) +
      '">' +
      (cover
        ? '<div class="case-row__cover" aria-hidden="true">' +
          mediaHtml(cover, "") +
          "</div>"
        : "") +
      '<div class="case-row__head">' +
      '<div class="case-row__title-row">' +
      '<h3 class="case-row__title">' +
      escapeHtml(title) +
      "</h3>" +
      (entry.behance ? behanceChip(entry.behance) : "") +
      "</div>" +
      '<p class="case-row__tags">' +
      tagsHtml +
      "</p>" +
      "</div>" +
      '<p class="case-row__desc">' +
      escapeHtml(desc) +
      "</p>" +
      "</a>"
    );
  }

  function formatHashtags(tags) {
    if (!tags || !tags.length) return "";
    return tags
      .slice(0, 3)
      .map(function (tag) {
        return String(tag || "")
          .trim()
          .replace(/^#+/, "");
      })
      .filter(Boolean)
      .join(" ");
  }

  function renderPost(item, options) {
    var title = (item && item.title) || "Post title";
    var tags = formatHashtags(item && item.hashtags);
    var slug = (item && item.slug) || "";
    var interactive = !options || options.interactive !== false;
    var open =
      '<div class="post-row__inner">' +
      '<div class="post-row__copy">' +
      '<div class="post-row__title-block">' +
      '<p class="post-row__title">' +
      escapeHtml(title) +
      "</p>" +
      "</div>" +
      (tags
        ? '<p class="post-row__meta">' + escapeHtml(tags) + "</p>"
        : "") +
      "</div>" +
      "</div>";

    if (!interactive) {
      return '<article class="post-row">' + open + "</article>";
    }

    return (
      '<button type="button" class="post-row" data-post-open="' +
      escapeHtml(slug) +
      '">' +
      open +
      "</button>"
    );
  }

  function isImageOnlyLine(line) {
    var trimmed = String(line || "").trim();
    if (!trimmed) return false;
    if (/^!\[.*\]\(.*\)\s*$/.test(trimmed)) return true;
    if (/^<img\b/i.test(trimmed)) return true;
    if (/^https?:\/\/\S+\.(png|jpe?g|gif|webp|svg)(\?\S*)?$/i.test(trimmed)) {
      return true;
    }
    if (/^(assets\/|\.?\/)?[\w./-]+\.(png|jpe?g|gif|webp|svg)\s*$/i.test(trimmed)) {
      return true;
    }
    return false;
  }

  function parsePostNote(raw, fallbackTitle) {
    var lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
    var title = "";
    var bodyLines = [];
    var i;

    for (i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (isImageOnlyLine(line)) continue;
      if (!title) {
        if (!String(line).trim()) continue;
        title = String(line).trim();
        continue;
      }
      bodyLines.push(line);
    }

    while (bodyLines.length && !String(bodyLines[0]).trim()) {
      bodyLines.shift();
    }
    while (
      bodyLines.length &&
      !String(bodyLines[bodyLines.length - 1]).trim()
    ) {
      bodyLines.pop();
    }

    var paragraphs = [];
    bodyLines.forEach(function (line) {
      if (isImageOnlyLine(line)) return;
      var trimmed = String(line).trim();
      if (!trimmed) return;
      if (/^____+$/.test(trimmed)) return;
      paragraphs.push(trimmed);
    });

    return {
      title: title || fallbackTitle || "Post",
      paragraphs: paragraphs,
    };
  }

  function loadText(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("Failed to load " + url);
      return res.text();
    });
  }

  function loadPosts() {
    return loadJson("assets/Posts/index.json").then(function (index) {
      return Promise.all(
        (index || []).map(function (entry) {
          var file = entry.file;
          var url = "assets/Posts/" + encodeURIComponent(file);
          return loadText(url).then(function (raw) {
            var parsed = parsePostNote(raw, file);
            return {
              slug: entry.slug || file,
              file: file,
              title: parsed.title,
              paragraphs: parsed.paragraphs,
              hashtags: (entry.hashtags || []).slice(0, 3),
            };
          });
        })
      );
    });
  }

  function initPostReader(posts) {
    var root = qs("[data-post-reader]");
    var panel = qs("[data-post-panel]");
    var scrollEl = qs("[data-post-scroll]");
    var titleEl = qs("[data-post-title]");
    var tagsEl = qs("[data-post-tags]");
    var bodyEl = qs("[data-post-body]");
    var othersEl = qs("[data-post-others]");
    var othersMobileEl = qs("[data-post-others-mobile]");
    var backBtn = qs("[data-post-back]");
    var scrim = qs("[data-post-scrim]");
    var page = qs(".page--home-2027");
    if (!root || !panel || !posts || !posts.length) return;

    var currentIndex = -1;
    var lastFocus = null;
    var open = false;
    var lockedScrollY = 0;

    function findIndex(slug) {
      for (var i = 0; i < posts.length; i += 1) {
        if (posts[i].slug === slug) return i;
      }
      return -1;
    }

    function renderBody(post) {
      if (!bodyEl) return;
      if (!post.paragraphs || !post.paragraphs.length) {
        bodyEl.innerHTML = "";
        return;
      }
      bodyEl.innerHTML = post.paragraphs
        .map(function (paragraph) {
          return "<p>" + escapeHtml(paragraph) + "</p>";
        })
        .join("");
    }

    function renderOthers(index) {
      var html = "";
      for (var i = 0; i < posts.length; i += 1) {
        if (i === index) continue;
        html += renderPost(posts[i], { interactive: true });
      }
      if (othersEl) othersEl.innerHTML = html;
      if (othersMobileEl) othersMobileEl.innerHTML = html;
    }

    function showPost(index, options) {
      if (index < 0 || index >= posts.length) return;
      var post = posts[index];
      currentIndex = index;
      if (titleEl) titleEl.textContent = post.title;
      if (tagsEl) tagsEl.textContent = formatHashtags(post.hashtags);
      renderBody(post);
      renderOthers(index);
      if (scrollEl && (!options || !options.keepScroll)) {
        scrollEl.scrollTop = 0;
      }
      if (othersEl) othersEl.scrollTop = 0;
      if (othersMobileEl) othersMobileEl.scrollLeft = 0;
      panel.setAttribute("aria-labelledby", "post-reader-title");
    }

    function setOpen(nextOpen) {
      open = nextOpen;
      if (nextOpen) {
        lockedScrollY = window.scrollY || window.pageYOffset || 0;
        document.body.style.top = "-" + lockedScrollY + "px";
        root.removeAttribute("hidden");
        if (page) page.classList.add("is-post-open");
        document.documentElement.classList.add("is-post-open");
        document.body.classList.add("is-post-open");
      } else {
        root.setAttribute("hidden", "");
        if (page) page.classList.remove("is-post-open");
        document.documentElement.classList.remove("is-post-open");
        document.body.classList.remove("is-post-open");
        document.body.style.top = "";
        window.scrollTo(0, lockedScrollY);
      }
    }

    function closeReader() {
      if (!open) return;
      setOpen(false);
      currentIndex = -1;
      if (lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus();
      }
      lastFocus = null;
    }

    function openReader(slug, trigger) {
      var index = findIndex(slug);
      if (index < 0) return;
      if (!open) {
        lastFocus = trigger || document.activeElement;
      }
      showPost(index);
      if (!open) setOpen(true);
      if (panel && typeof panel.focus === "function") {
        panel.focus();
      }
    }

    document.addEventListener("click", function (event) {
      var opener = event.target.closest("[data-post-open]");
      if (!opener) return;
      event.preventDefault();
      openReader(opener.getAttribute("data-post-open"), opener);
    });

    if (backBtn) {
      backBtn.addEventListener("click", function () {
        closeReader();
      });
    }

    if (scrim) {
      scrim.addEventListener("click", function () {
        closeReader();
      });
    }

    document.addEventListener("keydown", function (event) {
      if (!open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeReader();
      }
    });
  }

  function FeedController(options) {
    this.kind = options.kind;
    this.items = options.items || [];
    this.listEl = options.listEl;
    this.scrollEl = options.scrollEl;
    this.moreBtn = options.moreBtn;
    this.renderItem = options.renderItem;
    this.cursor = 0;
    this.bound = false;
  }

  FeedController.prototype.chunkSize = function () {
    if (this.kind === "snaps") return CHUNK_DESKTOP;
    /* Mobile: posts (horizontal strip) and cases load the full list once, no Load more */
    if ((this.kind === "posts" || this.kind === "cases") && isMobile()) {
      return this.items.length || CHUNK_MOBILE;
    }
    return isMobile() ? CHUNK_MOBILE : CHUNK_DESKTOP;
  };

  FeedController.prototype.hasMore = function () {
    return this.cursor < this.items.length;
  };

  FeedController.prototype.append = function (count) {
    if (!this.listEl) return;
    var end = Math.min(this.cursor + count, this.items.length);
    var html = "";
    for (var i = this.cursor; i < end; i += 1) {
      html += this.renderItem(this.items[i], i);
    }
    this.listEl.insertAdjacentHTML("beforeend", html);
    this.cursor = end;
    measureSnapInfo(this.listEl);
    hydrateVideos(this.listEl);
    this.syncMore();
  };

  FeedController.prototype.syncMore = function () {
    if (!this.moreBtn) return;
    var show =
      isMobile() &&
      this.kind !== "snaps" &&
      this.kind !== "posts" &&
      this.hasMore();
    if (show) {
      this.moreBtn.removeAttribute("hidden");
    } else {
      this.moreBtn.setAttribute("hidden", "");
    }
  };

  FeedController.prototype.reset = function () {
    this.cursor = 0;
    if (this.listEl) this.listEl.innerHTML = "";
    this.append(this.chunkSize());
  };

  FeedController.prototype.bindScroll = function () {
    var self = this;
    if (!this.scrollEl || this.bound) return;
    this.bound = true;

    this.scrollEl.addEventListener(
      "scroll",
      function () {
        if (isMobile() && self.kind !== "snaps") return;
        if (!self.hasMore()) return;
        var el = self.scrollEl;
        var nearEnd =
          el.scrollTop + el.clientHeight >= el.scrollHeight - 120;
        if (nearEnd) self.append(self.chunkSize());
      },
      { passive: true }
    );

    if (this.moreBtn) {
      this.moreBtn.addEventListener("click", function () {
        self.append(self.chunkSize());
      });
    }
  };

  function loadJson(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("Failed to load " + url);
      return res.json();
    });
  }

  function loadCases() {
    return loadJson("cases/index.json").then(function (index) {
      return Promise.all(
        index.map(function (entry) {
          return loadJson("cases/" + entry.folder + "/meta.json").then(
            function (meta) {
              return {
                slug: entry.slug,
                path: entry.path,
                folder: entry.folder,
                title: entry.title,
                list: meta.list || {},
                hero: meta.hero || {},
                behance: meta.behance || "",
              };
            }
          );
        })
      );
    });
  }

  function initFeeds() {
    var snapsList = qs('[data-feed-list="snaps"]');
    var casesList = qs('[data-feed-list="cases"]');
    var postsList = qs('[data-feed-list="posts"]');
    if (!snapsList || !casesList || !postsList) return;

    function settled(promise, fallback) {
      return promise.then(
        function (value) {
          return value;
        },
        function (error) {
          console.error(error);
          return fallback;
        }
      );
    }

    Promise.all([
      settled(loadJson("cases/snaps.json"), []),
      settled(loadCases(), []),
      settled(loadPosts(), []),
    ]).then(function (results) {
      var snaps = results[0] || [];
      var cases = results[1] || [];
      var posts = results[2] || [];

      var feeds = [
        new FeedController({
          kind: "snaps",
          items: snaps,
          listEl: snapsList,
          scrollEl: qs('[data-feed-scroll="snaps"]'),
          moreBtn: null,
          renderItem: renderSnap,
        }),
        new FeedController({
          kind: "cases",
          items: cases,
          listEl: casesList,
          scrollEl: qs('[data-feed-scroll="cases"]'),
          moreBtn: qs('[data-load-more="cases"]'),
          renderItem: function (item) {
            return renderCase(item);
          },
        }),
        new FeedController({
          kind: "posts",
          items: posts,
          listEl: postsList,
          scrollEl: qs('[data-feed-scroll="posts"]'),
          moreBtn: qs('[data-load-more="posts"]'),
          renderItem: function (item) {
            return renderPost(item);
          },
        }),
      ];

      feeds.forEach(function (feed) {
        feed.reset();
        feed.bindScroll();
      });

      initPostReader(posts);

      var resizeTimer;
      window.addEventListener("resize", function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          feeds.forEach(function (feed) {
            feed.syncMore();
          });
        }, 150);
      });
    });
  }

  /* Behance chips: open Behance without following the case link */
  function openBehance(event, chip) {
    event.preventDefault();
    event.stopPropagation();
    window.open(chip.getAttribute("data-behance-href"), "_blank", "noopener");
  }

  function initBehanceChips() {
    document.addEventListener("click", function (event) {
      var chip = event.target.closest && event.target.closest("[data-behance-href]");
      if (chip) openBehance(event, chip);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Enter") return;
      var chip = event.target.closest && event.target.closest("[data-behance-href]");
      if (chip) openBehance(event, chip);
    });
    /* Cases render after load, so watch for new chips. Observe the block
       that holds the chip: the chip itself starts outside its clip box. */
    var blockIo = typeof window.IntersectionObserver === "function"
      ? new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            qsa("[data-behance-href]", entry.target).forEach(function (chip) {
              chip.classList.add("is-inview");
            });
            blockIo.unobserve(entry.target);
          });
        }, { threshold: 0.2 })
      : null;
    var seen = new WeakSet();
    function scan(root) {
      if (!root.querySelectorAll) return;
      var chips = root.matches && root.matches("[data-behance-href]") ? [root] : [];
      chips = chips.concat(Array.prototype.slice.call(root.querySelectorAll("[data-behance-href]")));
      chips.forEach(function (chip) {
        var block = chip.closest(".case-row, .case-2027__intro");
        if (!block || seen.has(block)) return;
        seen.add(block);
        if (blockIo) blockIo.observe(block);
        else qsa("[data-behance-href]", block).forEach(function (c) { c.classList.add("is-inview"); });
      });
    }
    scan(document);
    document.addEventListener("cases:rendered", function () { scan(document); });
    if (typeof MutationObserver === "function") {
      new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
          Array.prototype.forEach.call(m.addedNodes, function (node) {
            if (node.nodeType === 1) scan(node);
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  /* Hovered case page cover and home footer desk drift a little toward the cursor */
  function initCoverFollow() {
    if (!window.matchMedia) return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var CELL = ".case-2027__cover, .folio-desk";
    var MEDIA = ".case-2027__cover-media, .folio-desk__img";

    function drift(cell, fx, fy) {
      var media = cell.querySelectorAll(MEDIA);
      for (var i = 0; i < media.length; i += 1) {
        media[i].style.setProperty("--fx", fx);
        media[i].style.setProperty("--fy", fy);
      }
    }

    document.addEventListener("pointermove", function (event) {
      if (!event.target || !event.target.closest) return;
      var cell = event.target.closest(CELL);
      if (!cell) return;
      var box = cell.getBoundingClientRect();
      if (!box.width || !box.height) return;
      var x = (event.clientX - box.left) / box.width - 0.5;
      var y = (event.clientY - box.top) / box.height - 0.5;
      drift(cell, (x * 4).toFixed(2) + "%", (y * 4).toFixed(2) + "%");
    }, { passive: true });
    /* Leaving eases the drift back to centre, so the zoom out has nothing to jump */
    document.addEventListener("pointerout", function (event) {
      if (!event.target || !event.target.closest) return;
      var cell = event.target.closest(CELL);
      if (!cell || (event.relatedTarget && cell.contains(event.relatedTarget))) return;
      drift(cell, "0%", "0%");
    }, { passive: true });
  }

  /* Footer desk: fetch only the current theme's picture; the other one on the first switch */
  function initFooterDesk() {
    var imgs = qsa("img[data-theme-src][data-src]");
    if (!imgs.length) return;
    var root = document.documentElement;
    function load() {
      var theme = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
      imgs.forEach(function (img) {
        if (!img.getAttribute("src") && img.getAttribute("data-theme-src") === theme) {
          img.setAttribute("src", img.getAttribute("data-src"));
        }
      });
    }
    load();
    if (typeof MutationObserver === "function") {
      new MutationObserver(load).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    }
  }

  function init() {
    initFooterDesk();
    initBehanceChips();
    initBrandScroll();
    initMobileMenu();
    initFeeds();
    initSnapTap();
    initCoverFollow();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
