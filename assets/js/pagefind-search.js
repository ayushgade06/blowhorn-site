(function () {
  var modal = null;
  var container = null;
  var loaded = false;
  var loading = false;
  var pendingCallback = null;
  var lastFocused = null;
  var FOCUSABLE_SELECTOR =
    'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
    'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function ensureRefs() {
    if (!modal) modal = document.getElementById('pagefind-search-modal');
    if (!container) container = document.getElementById('pagefind-search-container');
    return Boolean(modal && container);
  }

  function isElementVisible(el) {
    if (!el || el.hidden) return false;
    if (typeof el.hasAttribute === 'function' && el.hasAttribute('disabled')) return false;
    if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
    if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
    return true;
  }

  function getFocusableElements() {
    if (!modal || typeof modal.querySelectorAll !== 'function') return [];
    var candidates = modal.querySelectorAll(FOCUSABLE_SELECTOR);
    var visible = [];
    for (var i = 0; i < candidates.length; i++) {
      if (isElementVisible(candidates[i])) visible.push(candidates[i]);
    }
    return visible;
  }

  function focusInput() {
    if (!container) return;
    var input = container.querySelector('input[type="text"], input[type="search"]');
    if (input) {
      input.focus();
      if (typeof input.select === 'function') input.select();
    }
  }

  // Down and Up step through the search field and the results.
  function moveThroughResults(e) {
    var stops = Array.prototype.slice.call(
      modal.querySelectorAll('.pagefind-ui__search-input, .pagefind-ui__result-link')
    );
    var current = stops.indexOf(document.activeElement);
    var next = current < 0 ? null : stops[current + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  }

  function isEditable(el) {
    return Boolean(el && typeof el.closest === 'function' &&
      el.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function loadPagefind(callback) {
    pendingCallback = callback;
    if (loaded) {
      pendingCallback = null;
      if (typeof callback === 'function') callback();
      return;
    }
    if (loading) return;
    loading = true;

    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/pagefind/pagefind-ui.css';
    document.head.appendChild(link);

    var script = document.createElement('script');
    script.src = '/pagefind/pagefind-ui.js';
    script.onload = function () {
      loaded = true;
      loading = false;
      if (typeof window.PagefindUI === 'function') {
        container.innerHTML = '';
        new window.PagefindUI({
          element: '#pagefind-search-container',
          pageSize: 10,
          showSubResults: true,
          resetStyles: false
        });
      }
      var cb = pendingCallback;
      pendingCallback = null;
      if (typeof cb === 'function') cb();
    };
    script.onerror = function () {
      loading = false;
      pendingCallback = null;
      if (container) {
        container.innerHTML = '<p class="pagefind-modal__error" role="alert">Search couldn\'t load. Close this and try again.</p>';
      }
    };
    document.head.appendChild(script);
  }

  function openModal() {
    if (!ensureRefs()) return;
    if (modal.hidden) {
      lastFocused = document.activeElement || null;
    }
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    // Move focus inside the dialog right away so keyboard users are not
    // left on the opener while Pagefind loads (or if it fails to load).
    // focusInput() moves focus to the search input once Pagefind is ready.
    var closeButton = modal.querySelector('[data-pagefind-close]');
    if (closeButton && typeof closeButton.focus === 'function') closeButton.focus();
    loadPagefind(function () {
      setTimeout(function () {
        if (modal && !modal.hidden) focusInput();
      }, 20);
    });
  }

  function closeModal() {
    if (!ensureRefs() || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    var opener = lastFocused;
    lastFocused = null;
    if (opener && typeof opener.focus === 'function') {
      opener.focus();
    }
  }

  function trapFocus(e) {
    var focusables = getFocusableElements();
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    var active = document.activeElement;
    var inside = modal.contains ? modal.contains(active) : focusables.indexOf(active) !== -1;
    if (!inside) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
    if (e.shiftKey) {
      if (active === first) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (ensureRefs() && !modal.hidden) {
        closeModal();
      } else {
        openModal();
      }
      return;
    }
    if (!ensureRefs()) return;
    // "/" opens search on pages that show a search box (the docs).
    if (modal.hidden) {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditable(e.target) &&
          document.querySelector('[data-pagefind-open]')) {
        e.preventDefault();
        openModal();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
    } else if (e.key === 'Tab') {
      trapFocus(e);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      moveThroughResults(e);
    }
  });

  document.addEventListener('click', function (e) {
    if (!ensureRefs()) return;
    if (!e.target || typeof e.target.closest !== 'function') return;
    if (e.target.closest('[data-pagefind-open]')) {
      e.preventDefault();
      openModal();
    } else if (!modal.hidden && e.target.closest('[data-pagefind-close]')) {
      closeModal();
    } else if (!modal.hidden && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      // A result on this page only changes the hash, so close the dialog and
      // leave focus alone: refocusing the opener would scroll back to it.
      var link = e.target.closest('.pagefind-ui__result-link');
      if (link && link.pathname === window.location.pathname) {
        lastFocused = null;
        closeModal();
      }
    }
  });
})();
