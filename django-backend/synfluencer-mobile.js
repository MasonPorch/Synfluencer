/**
 * SYNFLUENCER — MOBILE ENHANCEMENT SCRIPT
 * File: synfluencer-mobile.js
 *
 * HOW TO USE:
 * Add this ONCE, just before </body> on every page:
 *   <script src="synfluencer-mobile.js" defer></script>
 *
 * What it does:
 *   1. Fixes iOS Safari's broken 100vh (Dynamic Island / toolbar)
 *   2. Injects the hamburger button + mobile nav drawer (if not present)
 *   3. Handles drawer open/close/outside-tap
 *   4. Sends active-page signal to mobile bottom nav
 *   5. Prevents focus-zoom on inputs below 16px (safety net)
 */

(function () {
  'use strict';

  /* ──────────────────────────────────────────────
     1. REAL VIEWPORT HEIGHT FIX (iOS Safari)
     Replaces the unreliable 100vh unit.
     In CSS, use: calc(var(--real-vh, 1vh) * 100)
     instead of: 100vh
  ────────────────────────────────────────────── */
  function setVh() {
    document.documentElement.style.setProperty(
      '--real-vh',
      (window.innerHeight * 0.01) + 'px'
    );
  }
  setVh();
  window.addEventListener('resize', setVh, { passive: true });
  window.addEventListener('orientationchange', function () {
    // Delay slightly to let the browser settle after rotation
    setTimeout(setVh, 150);
  });


  /* ──────────────────────────────────────────────
     2. HAMBURGER + MOBILE DRAWER
     Creates and injects the nav drawer if it
     doesn't already exist in the page HTML.
  ────────────────────────────────────────────── */
  function initMobileNav() {
    const nav = document.querySelector('.nav');
    if (!nav) return;

    // Don't double-inject
    if (document.querySelector('.nav-hamburger')) return;

    // ── Build hamburger button ──
    const burger = document.createElement('button');
    burger.className = 'nav-hamburger';
    burger.setAttribute('aria-label', 'Open navigation menu');
    burger.setAttribute('aria-expanded', 'false');
    burger.innerHTML = '<span></span><span></span><span></span>';
    nav.appendChild(burger);

    // ── Collect nav links from the existing .nav-links list ──
    const existingLinks = nav.querySelector('.nav-links');
    let drawerLinksHTML = '';

    if (existingLinks) {
      const links = existingLinks.querySelectorAll('a, [data-panel]');
      links.forEach(function (el) {
        const href = el.getAttribute('href') || '#';
        const icon = el.dataset.icon || '→';
        drawerLinksHTML += `<a href="${href}">${el.textContent.trim()}</a>`;
      });
    } else {
      // Fallback: common Synfluencer pages
      drawerLinksHTML = `
        <a href="/portal">Portal</a>
        <a href="/studio">Studio</a>
        <a href="/command">Command</a>
        <a href="/profile">Profile</a>
      `;
    }

    // ── Get CTA buttons from .nav-right ──
    const navRight = nav.querySelector('.nav-right');
    let ctaHTML = '';
    if (navRight) {
      const hotBtn = navRight.querySelector('.btn-hot');
      if (hotBtn) {
        ctaHTML = hotBtn.outerHTML;
      }
    }

    // ── Build overlay ──
    const overlay = document.createElement('div');
    overlay.className = 'mob-drawer-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);

    // ── Build drawer ──
    const drawer = document.createElement('nav');
    drawer.className = 'mob-drawer';
    drawer.setAttribute('aria-label', 'Mobile navigation');
    drawer.innerHTML = `
      ${drawerLinksHTML}
      <div class="mob-drawer-divider"></div>
      <div class="mob-drawer-cta">
        ${ctaHTML || '<a href="/portal" class="btn-hot">Get Started →</a>'}
      </div>
    `;
    document.body.appendChild(drawer);

    // ── Toggle logic ──
    let isOpen = false;

    function openDrawer() {
      isOpen = true;
      burger.classList.add('open');
      burger.setAttribute('aria-expanded', 'true');
      overlay.classList.add('open');
      drawer.classList.add('open');
      document.body.style.overflow = 'hidden'; // prevent body scroll
    }

    function closeDrawer() {
      isOpen = false;
      burger.classList.remove('open');
      burger.setAttribute('aria-expanded', 'false');
      overlay.classList.remove('open');
      drawer.classList.remove('open');
      document.body.style.overflow = '';
    }

    burger.addEventListener('click', function () {
      isOpen ? closeDrawer() : openDrawer();
    });

    overlay.addEventListener('click', closeDrawer);

    // Close drawer when a link is tapped
    drawer.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', closeDrawer);
    });

    // Close on Escape key
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen) closeDrawer();
    });
  }


  /* ──────────────────────────────────────────────
     3. ACTIVE PAGE HIGHLIGHTING
     Adds 'active' class to current page links
     in the nav and mobile bottom nav.
  ────────────────────────────────────────────── */
  function setActiveNavLinks() {
    const path = window.location.pathname.replace(/\/$/, '') || '/';
    document.querySelectorAll(
      '.nav-links a, .mob-drawer a, .mob-nav-btn, #mobile-nav a'
    ).forEach(function (link) {
      const href = (link.getAttribute('href') || '').replace(/\/$/, '');
      if (href && path.endsWith(href)) {
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }


  /* ──────────────────────────────────────────────
     4. PREVENT INPUT ZOOM ON iOS (Safety net)
     Ensures any dynamically added inputs also
     have font-size ≥ 16px to prevent Safari
     from zooming in on focus.
  ────────────────────────────────────────────── */
  function preventInputZoom() {
    if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) return;

    const style = document.createElement('style');
    style.textContent = 'input,select,textarea{font-size:max(16px,1em)!important}';
    document.head.appendChild(style);
  }


  /* ──────────────────────────────────────────────
     5. TOUCH DELAY REMOVAL (iOS < 13)
     300ms tap delay fix for older iPhones.
     Modern iOS with meta viewport does this
     automatically, but this is the safety net.
  ────────────────────────────────────────────── */
  function removeTouchDelay() {
    // Only needed on touch devices
    if (!('ontouchstart' in window)) return;
    document.documentElement.style.touchAction = 'manipulation';
  }


  /* ──────────────────────────────────────────────
     6. NAV SCROLL BEHAVIOR
     Adds 'nav-scrolled' class to .nav when
     the user scrolls past the nav height.
     (Already in synfluencer.js but included here
      as a standalone fallback.)
  ────────────────────────────────────────────── */
  function initNavScroll() {
    const nav = document.querySelector('.nav');
    if (!nav) return;

    // Don't re-init if main synfluencer.js already handles this
    if (window.__synfNavScroll) return;
    window.__synfNavScroll = true;

    const threshold = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--nav-h') || '58'
    );

    function onScroll() {
      nav.classList.toggle('nav-scrolled', window.scrollY > threshold * 0.5);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll(); // run once on load
  }


  /* ──────────────────────────────────────────────
     INIT — run everything when DOM is ready
  ────────────────────────────────────────────── */
  function init() {
    initMobileNav();
    setActiveNavLinks();
    preventInputZoom();
    removeTouchDelay();
    initNavScroll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
