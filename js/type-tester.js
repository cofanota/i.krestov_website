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
})();
