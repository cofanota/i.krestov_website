/* Masks profanity, slurs, sexual and violent words the way Google does: "f***".
   maskWords(text, caret) keeps the length. A whole word that still ends at the
   caret is left alone, since it may become a harmless one ("ass" > "asset"). */
(function () {
  /* Blocked anywhere, also inside longer words */
  var ANYWHERE = "fuck fuk fvck fcuk phuck motherf bullshit blowjob handjob porn masturbat faggot asshole";
  /* Blocked at the start of a word, with any ending */
  var STARTS = "cunt nigger bitch whore slut rapist jihad molest pedoph murder terroris dumbass shithead dickhead";
  /* Blocked as whole words, plural included */
  var WORDS =
    "kill killed killer killing shit shitty shitting fck ass asses arse arsehole bastard cock dick pussy pussies twat wank wanker " +
    "prick tit titty titties boob cum cumming jizz dildo penis penises vagina anal anus orgasm milf hentai sex " +
    "horny rape raped raper raping pedo incest suicide behead " +
    "nigga fag retard retarded tranny trannies kike spic chink gook paki coon dyke nazi hitler";
  /* Harmless words the repeated-letter rule would catch */
  var ALLOWED = /^(annals?|annus|assess|shiitakes?)$/;

  var LOOKALIKE = {
    a: "a@4*", b: "b8", e: "e3*", g: "g9", i: "i1!|*", l: "l1|",
    o: "o0*", s: "s$5", t: "t7+", u: "uv*"
  };

  function letter(c) { return "[" + (LOOKALIKE[c] || c) + "]"; }

  /* "kill" also matches "kiiilll" */
  function solid(word) {
    return word.replace(/(.)\1*/g, function (run, c) {
      return letter(c) + "{" + run.length + ",20}";
    });
  }

  /* "k i l l", "k.i.l.l" */
  function spaced(word) {
    return word.split("").map(letter).join("[^\\p{L}\\p{N}]{1,3}");
  }

  function any(list, build) { return "(?:" + list.split(" ").map(build).join("|") + ")"; }

  var EDGE = "(^|[^\\p{L}\\p{N}])";
  var END = "(?![\\p{L}\\p{N}])";
  var anywhere = new RegExp("()(" + any(ANYWHERE, solid) + "\\p{L}*)", "gu");
  var starts = new RegExp(EDGE + "(" + any(STARTS, solid) + "\\p{L}*)", "gu");
  var words = new RegExp(
    EDGE + "(" + any(WORDS, solid) + "[s$]?|" + any(ANYWHERE + " " + STARTS + " " + WORDS, spaced) + ")" + END, "gu");

  /* Lowercase without accents, one character for one, so positions stay the same */
  function fold(text) {
    return text.replace(/[^\x00-\x60\x7b-\x7f]/g, function (c) {
      var plain = c.normalize("NFD").charAt(0).toLowerCase();
      return plain.length === 1 ? plain : c;
    });
  }

  window.maskWords = function (text, caret) {
    var plain = fold(text.toLowerCase().length === text.length ? text.toLowerCase() : text);
    [anywhere, starts, words].forEach(function (pattern) {
      plain.replace(pattern, function (match, edge, word, at) {
        var from = at + edge.length;
        var to = from + word.length;
        if (!/[a-z]/.test(word) || ALLOWED.test(word)) return;
        if (pattern === words && to === caret) return;
        text = text.slice(0, from + 1) + text.slice(from + 1, to).replace(/\S/g, "*") + text.slice(to);
      });
    });
    return text;
  };
})();
