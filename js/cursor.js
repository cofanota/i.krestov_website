(function () {
  var ZOOMABLE_SELECTOR = [
    ".cases__gallery .about__figure img",
    ".cases__gallery .about__thumb",
  ].join(", ");

  var SCALE_BTN_SELECTOR = ".case-detail__scale-btn";
  var ZOOM_ITEM_SELECTOR = ".case-detail__gallery-item, .case-split__zoom";

  var lightboxEl = null;
  var lightboxImg = null;
  var lightboxVideo = null;
  var lightboxGroup = null;
  var lightboxViewport = null;
  var galleryItems = [];
  var galleryIndex = -1;
  var zoomEnabled = false;

  function createLightbox() {
    lightboxEl = document.createElement("div");
    lightboxEl.className = "image-lightbox";
    lightboxEl.hidden = true;
    lightboxEl.setAttribute("role", "dialog");
    lightboxEl.setAttribute("aria-modal", "true");
    lightboxEl.setAttribute("aria-label", "Image preview");
    lightboxEl.innerHTML =
      '<button type="button" class="image-lightbox__backdrop" aria-label="Close image preview"></button>' +
      '<button type="button" class="image-lightbox__close" aria-label="Close image preview">' +
      '<span class="image-lightbox__close-icon" aria-hidden="true"></span>' +
      "</button>" +
      '<figure class="image-lightbox__dialog">' +
      '<div class="image-lightbox__frame">' +
      '<div class="image-lightbox__viewport">' +
      '<img class="image-lightbox__img" alt="">' +
      '<video class="image-lightbox__video" hidden muted playsinline webkit-playsinline loop></video>' +
      '<div class="image-lightbox__group" hidden></div>' +
      "</div>" +
      '<nav class="image-lightbox__nav" hidden aria-label="Gallery navigation">' +
      '<button type="button" class="case-detail__gallery-btn case-detail__gallery-btn--prev image-lightbox__nav-btn" aria-label="Previous image">' +
      '<span class="case-detail__gallery-btn-icon case-detail__gallery-btn-icon--prev" aria-hidden="true"></span>' +
      "</button>" +
      '<button type="button" class="case-detail__gallery-btn case-detail__gallery-btn--next image-lightbox__nav-btn" aria-label="Next image">' +
      '<span class="case-detail__gallery-btn-icon case-detail__gallery-btn-icon--next" aria-hidden="true"></span>' +
      "</button>" +
      "</nav>" +
      "</div>" +
      "</figure>";

    document.body.appendChild(lightboxEl);
    lightboxImg = lightboxEl.querySelector(".image-lightbox__img");
    lightboxVideo = lightboxEl.querySelector(".image-lightbox__video");
    lightboxGroup = lightboxEl.querySelector(".image-lightbox__group");
    lightboxViewport = lightboxEl.querySelector(".image-lightbox__viewport");

    lightboxEl.querySelector(".image-lightbox__backdrop").addEventListener("click", closeLightbox);
    lightboxEl.querySelector(".image-lightbox__close").addEventListener("click", closeLightbox);
    lightboxEl.querySelector(".case-detail__gallery-btn--prev").addEventListener("click", function (event) {
      event.stopPropagation();
      showGalleryRelative(-1);
    });
    lightboxEl.querySelector(".case-detail__gallery-btn--next").addEventListener("click", function (event) {
      event.stopPropagation();
      showGalleryRelative(1);
    });
    lightboxEl.addEventListener("click", function (event) {
      if (event.target.closest(".image-lightbox__frame, .image-lightbox__close, .image-lightbox__nav")) {
        return;
      }
      closeLightbox();
    });
  }

  function stopLightboxVideo() {
    if (!lightboxVideo) {
      return;
    }

    lightboxVideo.pause();
    lightboxVideo.removeAttribute("src");
    lightboxVideo.load();
    lightboxVideo.hidden = true;
  }

  function clearLightboxGroup() {
    if (lightboxGroup) {
      lightboxGroup.hidden = true;
      lightboxGroup.innerHTML = "";
    }
    if (lightboxViewport) {
      lightboxViewport.classList.remove("is-group");
    }
  }

  function renderLightboxGroup(srcs) {
    if (!lightboxGroup || !lightboxViewport) {
      return;
    }

    lightboxGroup.innerHTML = srcs
      .map(function (src) {
        var safeSrc = String(src)
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;");
        return (
          '<div class="case-phone">' +
          '<img class="case-phone__img" alt="" src="' +
          safeSrc +
          '">' +
          "</div>"
        );
      })
      .join("");
    lightboxGroup.hidden = false;
    lightboxViewport.classList.add("is-group");
  }

  function getGalleryItemData(item) {
    var video = item.querySelector("video");
    if (video) {
      return {
        type: "video",
        src: video.dataset.src || video.currentSrc || video.src,
        poster: video.getAttribute("poster") || "",
        alt: video.getAttribute("aria-label") || "",
        sliceCount: 1,
        sliceIndex: 0,
      };
    }

    var groupImgs = item.querySelectorAll(".case-phone__img");
    if (groupImgs.length > 1) {
      return {
        type: "group",
        srcs: Array.prototype.map.call(groupImgs, function (img) {
          return img.currentSrc || img.src;
        }),
        alt: "",
        sliceCount: 1,
        sliceIndex: 0,
      };
    }

    var img = item.querySelector("img");
    if (!img) {
      return null;
    }

    return {
      type: "image",
      src: img.currentSrc || img.src,
      alt: img.alt || "",
      sliceCount: parseInt(item.dataset.sliceCount, 10) || 1,
      sliceIndex: parseInt(item.dataset.sliceIndex, 10) || 0,
    };
  }

  /* Case page: the gallery is every zoomable picture or video on the page, except
     a picture that shares its row with a results slider (it opens on its own). */
  function isSliderRow(container) {
    var pair = container.closest(".case-2027__rail-pair");
    return !!(pair && pair.querySelector(".case-score"));
  }

  function caseGalleryEls(caseEl, container) {
    if (isSliderRow(container)) {
      return [container];
    }
    return Array.prototype.filter.call(caseEl.querySelectorAll(ZOOM_ITEM_SELECTOR), function (el) {
      return !isSliderRow(el);
    });
  }

  function collectGalleryItems(els) {
    var items = [];

    Array.prototype.forEach.call(els, function (item) {
      var data = getGalleryItemData(item);
      if (data) {
        items.push(data);
      }
    });

    return items;
  }

  function resetLightboxImageLayout() {
    if (!lightboxImg || !lightboxViewport) {
      return;
    }

    lightboxViewport.classList.remove("is-sliced");
    lightboxViewport.style.removeProperty("width");
    lightboxImg.style.removeProperty("width");
    lightboxImg.style.removeProperty("height");
    lightboxImg.style.removeProperty("transform");
  }

  function fitLightboxSlice(item) {
    if (!lightboxImg || !lightboxViewport || !item || item.sliceCount <= 1) {
      resetLightboxImageLayout();
      return;
    }

    if (!lightboxImg.naturalWidth || !lightboxImg.naturalHeight) {
      return;
    }

    var maxHeight = Math.min(window.innerHeight * 0.9, lightboxImg.naturalHeight);
    var fullWidth = Math.round((lightboxImg.naturalWidth / lightboxImg.naturalHeight) * maxHeight);
    var sliceWidth = Math.round(fullWidth / item.sliceCount);
    var offset = sliceWidth * item.sliceIndex;

    lightboxViewport.classList.add("is-sliced");
    lightboxImg.style.height = maxHeight + "px";
    lightboxImg.style.width = fullWidth + "px";
    lightboxImg.style.transform = "translateX(-" + offset + "px)";
    lightboxViewport.style.width = sliceWidth + "px";
  }

  function updateLightboxNav() {
    if (!lightboxEl) {
      return;
    }

    var nav = lightboxEl.querySelector(".image-lightbox__nav");
    var prevBtn = lightboxEl.querySelector(".case-detail__gallery-btn--prev");
    var nextBtn = lightboxEl.querySelector(".case-detail__gallery-btn--next");
    var hasGallery = galleryItems.length > 1;

    if (nav) {
      nav.hidden = !hasGallery;
    }
    /* The gallery loops, so both arrows stay live */
    if (prevBtn) {
      prevBtn.disabled = !hasGallery;
    }
    if (nextBtn) {
      nextBtn.disabled = !hasGallery;
    }
  }

  function updateLightboxLabel(item) {
    if (!lightboxEl) {
      return;
    }

    var label = item && item.type === "video" ? "Video preview" : "Image preview";
    if (item && item.alt) {
      label += ": " + item.alt;
    }
    if (galleryItems.length > 1 && galleryIndex >= 0) {
      label += " (" + (galleryIndex + 1) + " of " + galleryItems.length + ")";
    }
    lightboxEl.setAttribute("aria-label", label);
  }

  function showGalleryItem(index) {
    if (!lightboxEl || !lightboxImg || index < 0 || index >= galleryItems.length) {
      return;
    }

    galleryIndex = index;
    var item = galleryItems[index];

    resetLightboxImageLayout();
    clearLightboxGroup();

    if (item.type === "group") {
      stopLightboxVideo();
      lightboxImg.hidden = true;
      renderLightboxGroup(item.srcs || []);
      updateLightboxNav();
      updateLightboxLabel(item);
      return;
    }

    if (item.type === "video") {
      lightboxImg.onload = null;
      lightboxImg.removeAttribute("src");
      lightboxImg.hidden = true;
      if (lightboxVideo) {
        lightboxVideo.hidden = false;
        if (item.poster) {
          lightboxVideo.setAttribute("poster", item.poster);
        } else {
          lightboxVideo.removeAttribute("poster");
        }
        lightboxVideo.dataset.src = item.src;
        if (window.AboutMedia && typeof window.AboutMedia.playOne === "function") {
          window.AboutMedia.playOne(lightboxVideo);
        } else {
          if (lightboxVideo.getAttribute("src") !== item.src) {
            lightboxVideo.setAttribute("src", item.src);
            lightboxVideo.load();
          }
          var playPromise = lightboxVideo.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(function () {});
          }
        }
      }
    } else {
      stopLightboxVideo();
      lightboxImg.hidden = false;
      lightboxImg.alt = item.alt || "Enlarged preview";

      var targetSrc = item.src;
      var sameSrc = lightboxImg.getAttribute("src") === targetSrc || lightboxImg.src === targetSrc;

      function applyItem() {
        fitLightboxSlice(item);
      }

      if (sameSrc) {
        lightboxImg.onload = null;
        applyItem();
      } else {
        lightboxImg.onload = applyItem;
        lightboxImg.src = targetSrc;
        if (lightboxImg.complete) {
          applyItem();
        }
      }
    }

    updateLightboxNav();
    updateLightboxLabel(item);
  }

  function showGalleryRelative(delta) {
    if (galleryItems.length <= 1) {
      return;
    }

    var count = galleryItems.length;
    showGalleryItem((galleryIndex + delta + count) % count);
  }

  function revealLightbox() {
    if (!lightboxEl) {
      return;
    }

    lightboxEl.hidden = false;
    document.body.classList.add("image-lightbox-open");
    lightboxEl.querySelector(".image-lightbox__close").focus();
  }

  function openLightbox(image) {
    if (!lightboxEl || !lightboxImg) {
      return;
    }

    galleryItems = [];
    galleryIndex = -1;
    resetLightboxImageLayout();
    clearLightboxGroup();
    stopLightboxVideo();

    lightboxImg.hidden = false;
    lightboxImg.onload = null;
    lightboxImg.src = image.currentSrc || image.src;
    lightboxImg.alt = image.alt || "Enlarged preview";
    updateLightboxNav();
    updateLightboxLabel({ alt: lightboxImg.alt });
    revealLightbox();
  }

  function openGalleryLightbox(els, startIndex) {
    if (!lightboxEl || !lightboxImg || !els) {
      return;
    }

    galleryItems = collectGalleryItems(els);
    if (!galleryItems.length) {
      return;
    }

    showGalleryItem(Math.min(Math.max(startIndex, 0), galleryItems.length - 1));
    revealLightbox();
  }

  function closeLightbox() {
    if (!lightboxEl) {
      return;
    }

    lightboxEl.hidden = true;
    lightboxImg.onload = null;
    lightboxImg.removeAttribute("src");
    lightboxImg.hidden = false;
    stopLightboxVideo();
    resetLightboxImageLayout();
    clearLightboxGroup();
    galleryItems = [];
    galleryIndex = -1;
    updateLightboxNav();
    document.body.classList.remove("image-lightbox-open");
  }

  function onClick(event) {
    if (!zoomEnabled) {
      return;
    }

    var scaleBtn = event.target.closest(SCALE_BTN_SELECTOR);
    /* Case page: a click on the picture or video itself opens the preview too */
    var mediaHit =
      !scaleBtn &&
      !event.target.closest("a, button, [role='button']") &&
      event.target.closest(".case-2027 .case-split__zoom");
    if (scaleBtn || mediaHit) {
      var container = (scaleBtn || mediaHit).closest(ZOOM_ITEM_SELECTOR);
      var caseEl = container && container.closest(".case-2027");
      var gallery =
        !caseEl &&
        container &&
        (container.closest(".case-detail__gallery") || container.closest(".case-split"));
      var image = container ? container.querySelector("img") : null;
      var video = container ? container.querySelector("video") : null;
      if (image || video || (container && container.querySelector(".case-phone"))) {
        event.preventDefault();
        event.stopPropagation();
        container.classList.remove("is-scale-visible");
        var els = caseEl
          ? caseGalleryEls(caseEl, container)
          : gallery
            ? gallery.querySelectorAll(ZOOM_ITEM_SELECTOR)
            : null;
        if (els) {
          openGalleryLightbox(els, Array.prototype.indexOf.call(els, container));
        } else if (image) {
          openLightbox(image);
        }
      }
      return;
    }

    var zoomTarget = event.target.closest(ZOOMABLE_SELECTOR);
    if (!zoomTarget) {
      return;
    }

    if (zoomTarget instanceof HTMLImageElement) {
      event.preventDefault();
      openLightbox(zoomTarget);
      return;
    }

    var nestedImage = zoomTarget.querySelector("img");
    if (nestedImage) {
      event.preventDefault();
      openLightbox(nestedImage);
    }
  }

  function onKeyDown(event) {
    if (!lightboxEl || lightboxEl.hidden) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeLightbox();
      return;
    }

    if (galleryItems.length <= 1) {
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      showGalleryRelative(1);
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showGalleryRelative(-1);
    }
  }

  function enableZoom() {
    if (zoomEnabled) {
      return;
    }

    zoomEnabled = true;

    if (!lightboxEl) {
      createLightbox();
    }

    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
  }

  window.ImageLightbox = {
    open: openLightbox,
    /* els: elements holding one picture or video each; index: the one to show first */
    openGallery: function (els, index) {
      if (!lightboxEl) {
        createLightbox();
      }
      openGalleryLightbox(els, index);
    },
    close: closeLightbox,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enableZoom);
  } else {
    enableZoom();
  }
})();
