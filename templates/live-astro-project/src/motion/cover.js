(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('[data-motion="draw"]').forEach(function (box) {
    box.dataset.undrawn = '';
    new IntersectionObserver(function (seen, sight) {
      var now = seen[seen.length - 1];
      if (now.intersectionRatio > 0.3 || now.intersectionRect.height > innerHeight / 4) { sight.disconnect(); delete box.dataset.undrawn; }
    }, { threshold: Array.from({ length: 41 }, function (_, n) { return n / 40; }) }).observe(box);
  });
  document.querySelectorAll('[data-motion="uncover"]').forEach(function (box) {
    var picture = box.querySelector('img');
    if (!picture || picture.complete) return;
    box.dataset.waiting = 'held';
    ['load', 'error'].forEach(function (end) { picture.addEventListener(end, function () { delete box.dataset.waiting; }, { once: true }); });
    new IntersectionObserver(function (seen, sight) {
      if (!seen[0].isIntersecting) return;
      sight.disconnect(); setTimeout(function () { if (box.dataset.waiting) box.dataset.waiting = 'late'; }, 4000);
    }).observe(box);
  });
})();
