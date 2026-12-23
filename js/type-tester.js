(function () {
  var form = document.querySelector("[data-tester]");
  var sample = document.querySelector("[data-tester-sample]");
  if (!form || !sample) return;

  var f = form.elements;

  /* Browsers without plaintext-only editing */
  if (!sample.isContentEditable) sample.setAttribute("contenteditable", "true");

  var sized = false; /* until the size slider moves, CSS keeps the size responsive */

  function apply() {
    if (sized) sample.style.setProperty("--tester-size", f.size.value / 16 + "rem");
    sample.style.setProperty("--tester-leading", f.leading.value);
    sample.style.setProperty("--tester-tracking", f.tracking.value + "em");
    sample.style.textTransform = f.case.value;
    sample.dataset.style = f.style.value;
    f.sizeOut.value = f.size.value;
    f.leadingOut.value = Number(f.leading.value).toFixed(2);
    f.trackingOut.value = Number(f.tracking.value).toFixed(3);
  }

  /* Show the size the CSS picked for this screen */
  function syncSize() {
    if (sized) return;
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    f.size.value = Math.round((parseFloat(getComputedStyle(sample).fontSize) / rem) * 16);
    f.sizeOut.value = f.size.value;
  }

  syncSize();
  window.addEventListener("resize", syncSize, { passive: true });
  form.addEventListener("input", function (event) {
    if (event.target === f.size) sized = true;
    apply();
  });
  form.addEventListener("submit", function (event) { event.preventDefault(); });
  apply();

  /* Bad words: mask while typing, and the word at the caret after a short pause */
  var pause;

  function clean(final) {
    clearTimeout(pause);
    sample.normalize();
    var walker = document.createTreeWalker(sample, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    var selection = window.getSelection();
    var anchor = selection.anchorNode, anchorAt = selection.anchorOffset;
    var focus = selection.focusNode, focusAt = selection.focusOffset;
    var text = "", caret = -1;
    nodes.forEach(function (node, i) {
      if (i) text += "\n";
      if (!final && node === focus) caret = text.length + focusAt;
      text += node.data;
    });

    var masked = window.maskWords(text, caret);
    if (masked !== text) {
      var at = 0;
      nodes.forEach(function (node) {
        var next = masked.substr(at, node.length);
        at += node.length + 1;
        if (next !== node.data) node.data = next;
      });
      if (sample.contains(focus)) selection.setBaseAndExtent(anchor, anchorAt, focus, focusAt);
    }
    if (!final) pause = setTimeout(clean, 600, true);
  }

  sample.addEventListener("input", function (event) {
    if (!event.isComposing) return clean(false);
    clearTimeout(pause);
    pause = setTimeout(clean, 600, true);
  });
  sample.addEventListener("compositionend", function () { clean(false); });
  sample.addEventListener("blur", function () { clean(true); });
})();
