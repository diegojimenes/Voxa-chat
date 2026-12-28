'use strict';

(function () {
  var THEME_KEY = 'voxa-site-theme';
  var root = document.documentElement;
  var themeToggle = document.getElementById('theme-toggle');

  function getStoredTheme() {
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch (_err) {
      // Ignore storage access errors in restricted browsing contexts.
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  }

  function applyTheme(theme, persist) {
    var next = theme === 'light' ? 'light' : 'dark';
    root.dataset.theme = next;
    if (themeToggle) {
      var label = next === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro';
      themeToggle.setAttribute('aria-label', label);
      themeToggle.setAttribute('title', label);
    }
    if (persist) {
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch (_err) {
        // Ignore storage write errors.
      }
    }
  }

  applyTheme(getStoredTheme(), false);

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var current = root.dataset.theme === 'light' ? 'light' : 'dark';
      applyTheme(current === 'dark' ? 'light' : 'dark', true);
    });
  }

  // --- Documentation Tabs, Hash Sync & Search ---

  var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-doc-tab]'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('[data-doc-panel]'));
  var searchInput = document.getElementById('docs-search');
  var emptyNotice = document.getElementById('docs-empty');
  var docsSection = document.getElementById('documentacao');

  var validTabIds = {};
  tabs.forEach(function (tab) {
    var id = tab.getAttribute('data-doc-tab');
    if (id) {
      validTabIds[id] = true;
    }
  });

  function activateDocTab(tabId, updateHash) {
    if (!validTabIds[tabId]) {
      return;
    }

    tabs.forEach(function (tab) {
      var isSelected = tab.getAttribute('data-doc-tab') === tabId;
      tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      tab.setAttribute('tabindex', isSelected ? '0' : '-1');
    });

    panels.forEach(function (panel) {
      var matches = panel.getAttribute('data-doc-panel') === tabId;
      panel.hidden = !matches;
    });

    if (updateHash && window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', '#docs/' + tabId);
    }
  }

  function syncFromHash(scrollToDocs) {
    var hash = window.location.hash || '';
    if (hash.indexOf('#docs/') === 0) {
      var targetId = hash.slice(6);
      if (validTabIds[targetId]) {
        activateDocTab(targetId, false);
        if (scrollToDocs && docsSection) {
          docsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () {
      var tabId = tab.getAttribute('data-doc-tab');
      if (tabId) {
        activateDocTab(tabId, true);
      }
    });

    tab.addEventListener('keydown', function (event) {
      var visibleTabs = tabs.filter(function (item) {
        return !item.hidden;
      });
      var currentPos = visibleTabs.indexOf(tab);
      if (currentPos === -1 || visibleTabs.length === 0) {
        return;
      }

      var nextIndex = -1;
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        nextIndex = (currentPos + 1) % visibleTabs.length;
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        nextIndex = (currentPos - 1 + visibleTabs.length) % visibleTabs.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = visibleTabs.length - 1;
      }

      if (nextIndex !== -1) {
        event.preventDefault();
        var nextTab = visibleTabs[nextIndex];
        var nextId = nextTab.getAttribute('data-doc-tab');
        nextTab.focus();
        if (nextId) {
          activateDocTab(nextId, true);
        }
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        var activeId = tabs[index].getAttribute('data-doc-tab');
        if (activeId) {
          activateDocTab(activeId, true);
        }
      }
    });
  });

  window.addEventListener('hashchange', function () {
    syncFromHash(true);
  });

  syncFromHash(false);

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      var query = (searchInput.value || '').trim().toLowerCase();
      var firstVisibleId = null;
      var activeStillVisible = false;

      tabs.forEach(function (tab) {
        var tabId = tab.getAttribute('data-doc-tab');
        var panel = panels.find(function (item) {
          return item.getAttribute('data-doc-panel') === tabId;
        });

        var haystack = ((tab.textContent || '') + ' ' + (panel ? panel.textContent || '' : '')).toLowerCase();
        var matches = query === '' || haystack.indexOf(query) !== -1;

        tab.hidden = !matches;
        if (matches) {
          if (!firstVisibleId) {
            firstVisibleId = tabId;
          }
          if (tab.getAttribute('aria-selected') === 'true') {
            activeStillVisible = true;
          }
        }
      });

      if (emptyNotice) {
        emptyNotice.hidden = firstVisibleId !== null;
      }

      if (!activeStillVisible && firstVisibleId) {
        activateDocTab(firstVisibleId, false);
      }
    });
  }

  // --- Copy Code Buttons ---

  function fallbackCopyText(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } catch (_err) {
      // Ignore copy fallback failure.
    }
    document.body.removeChild(area);
  }

  var copyButtons = Array.prototype.slice.call(document.querySelectorAll('.voxa-copy-btn'));
  copyButtons.forEach(function (btn) {
    var defaultLabel = btn.textContent || 'Copiar';
    var timerId = null;

    btn.addEventListener('click', function () {
      var block = btn.closest('.voxa-code-block');
      var codeEl = block ? block.querySelector('pre code') : null;
      var text = codeEl ? (codeEl.textContent || '').trim() : '';
      if (!text) {
        return;
      }

      var onCopied = function () {
        btn.textContent = 'Copiado!';
        if (timerId) {
          window.clearTimeout(timerId);
        }
        timerId = window.setTimeout(function () {
          btn.textContent = defaultLabel;
        }, 2000);
      };

      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(onCopied, function () {
          fallbackCopyText(text);
          onCopied();
        });
      } else {
        fallbackCopyText(text);
        onCopied();
      }
    });
  });
})();
