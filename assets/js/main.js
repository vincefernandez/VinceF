/* Vincent Fernandez — Portfolio interactions (vanilla JS, no dependencies) */
(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Nav: scrolled state + scroll progress */
  const nav = $('.nav');
  const bar = $('.progress-bar');
  const onScroll = () => {
    const y = window.scrollY;
    if (nav) nav.classList.toggle('scrolled', y > 20);
    if (bar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Mobile menu */
  const toggle = $('.nav-toggle');
  if (toggle) {
    const setOpen = (open) => {
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      document.body.style.overflow = open ? 'hidden' : '';
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    $$('.nav-links a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /* Active nav link by section */
  const links = $$('.nav-links a[href^="#"]');
  const sections = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => spy.observe(s));
  }

  /* Count-up numbers */
  const countUp = (el) => {
    if (el.dataset.counted) return;
    el.dataset.counted = '1';
    const end = parseInt(el.dataset.count, 10) || 0;
    if (reduceMotion) { el.textContent = end.toLocaleString(); return; }
    const dur = 1400;
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min((t - t0) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(end * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /* Reveal on scroll */
  const revealables = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        $$('[data-count]', en.target).forEach(countUp);
        if (en.target.matches('[data-count]')) countUp(en.target);
        io.unobserve(en.target);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    revealables.forEach((el) => io.observe(el));
  } else {
    revealables.forEach((el) => el.classList.add('in'));
    $$('[data-count]').forEach(countUp);
  }

  /* Rotating role words (typewriter) */
  const rot = $('.rotator');
  if (rot && !reduceMotion) {
    const words = rot.dataset.words.split('|');
    let w = 0, i = words[0].length, deleting = true;
    const step = () => {
      const word = words[w];
      if (deleting) {
        i--;
        rot.textContent = word.slice(0, i);
        if (i === 0) { deleting = false; w = (w + 1) % words.length; }
        setTimeout(step, 45);
      } else {
        const next = words[w];
        i++;
        rot.textContent = next.slice(0, i);
        if (i === next.length) { deleting = true; setTimeout(step, 2200); }
        else setTimeout(step, 85);
      }
    };
    setTimeout(step, 2600);
  }

  /* Spotlight follow on skill cards */
  $$('.skill-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });

  /* Copy email */
  $$('.copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const label = $('span', btn);
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.classList.add('copied');
        if (label) label.textContent = 'Copied!';
      } catch {
        if (label) label.textContent = btn.dataset.copy;
      }
      setTimeout(() => { btn.classList.remove('copied'); if (label) label.textContent = 'Copy email'; }, 2000);
    });
  });

  /* Project videos: play only while on screen; respect reduced motion */
  const vids = $$('video');
  vids.forEach((v) => {
    v.addEventListener('click', () => (v.paused ? v.play() : v.pause()));
    if (reduceMotion) v.setAttribute('controls', '');
  });
  if (!reduceMotion && 'IntersectionObserver' in window) {
    const vio = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) en.target.play().catch(() => {});
        else en.target.pause();
      });
    }, { threshold: 0.35 });
    vids.forEach((v) => vio.observe(v));
  }

  /* Footer year */
  const yr = $('#year');
  if (yr) yr.textContent = new Date().getFullYear();
})();
