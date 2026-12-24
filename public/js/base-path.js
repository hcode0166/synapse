(function () {
  // Mount detection: shared-host subpath deploy lives under /synapse,
  // the dedicated server serves the app at the domain root. Hardcoding
  // /synapse on a root deploy rewrote /api/server-time to
  // /synapse/api/server-time, which returned SPA HTML instead of JSON
  // (server-time sync JSON parse error, first root request failing).
  var BASE = (location.pathname === '/synapse' || location.pathname.indexOf('/synapse/') === 0)
    ? '/synapse' : '';
  window.__SYNAPSE_BASE__ = BASE;

  var APP_ROOT_RE = /^\/(api|img|bg|fonts|css|js|dist|public|accreditation|uploads|admin313|healthz|catalog\.html|index\.html|sw\.js|manifest\.json|apple-touch-icon\.png)(?:[/?#]|$)/;

  function withBase(url) {
    if (!BASE) return url;
    if (typeof url !== 'string' || !url) return url;
    if (url === BASE || url.indexOf(BASE + '/') === 0 || url.indexOf(BASE + '?') === 0 || url.indexOf(BASE + '#') === 0) {
      return url;
    }
    if (url === '/' || url.indexOf('/#') === 0 || url.indexOf('/?') === 0) {
      return BASE + url;
    }
    if (APP_ROOT_RE.test(url)) {
      return BASE + url;
    }
    return url;
  }
  window.__synUrl = withBase;

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      if (typeof input === 'string') {
        input = withBase(input);
      } else if (input && typeof Request !== 'undefined' && input instanceof Request) {
        try {
          var u = new URL(input.url, location.origin);
          if (u.origin === location.origin) {
            var rewritten = withBase(u.pathname + u.search + u.hash);
            if (rewritten !== u.pathname + u.search + u.hash) {
              input = new Request(u.origin + rewritten, input);
            }
          }
        } catch (e) {}
      }
      return origFetch(input, init);
    };
  }

  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    var origXhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === 'string') args[1] = withBase(url);
      return origXhrOpen.apply(this, args);
    };
  }

  if (typeof window.open === 'function') {
    var origOpen = window.open.bind(window);
    window.open = function (url, target, features) {
      if (typeof url === 'string') url = withBase(url);
      return origOpen(url, target, features);
    };
  }

  if (window.history) {
    ['pushState', 'replaceState'].forEach(function (fn) {
      var orig = history[fn];
      if (typeof orig === 'function') {
        history[fn] = function (state, title, url) {
          if (typeof url === 'string') url = withBase(url);
          return orig.call(this, state, title, url);
        };
      }
    });
  }

  if (navigator.serviceWorker && typeof navigator.serviceWorker.register === 'function') {
    var origReg = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = function (scriptURL, options) {
      var u = typeof scriptURL === 'string' ? withBase(scriptURL) : scriptURL;
      var opts = Object.assign({}, options || {});
      if (!opts.scope) opts.scope = BASE ? BASE + '/' : '/';
      return origReg(u, opts);
    };
  }

  function fixEl(el) {
    if (!el || el.nodeType !== 1) return;
    ['src', 'href', 'poster', 'action'].forEach(function (attr) {
      var v = el.getAttribute && el.getAttribute(attr);
      if (v && v.charAt(0) === '/') {
        var nv = withBase(v);
        if (nv !== v) el.setAttribute(attr, nv);
      }
    });
  }

  function fixTree(node) {
    if (!node || node.nodeType !== 1) return;
    fixEl(node);
    if (node.querySelectorAll) {
      var list = node.querySelectorAll('[src^="/"],[href^="/"],[poster^="/"],[action^="/"]');
      for (var i = 0; i < list.length; i++) fixEl(list[i]);
    }
  }

  function patchProp(proto, prop) {
    if (!proto) return;
    var desc = Object.getOwnPropertyDescriptor(proto, prop);
    if (!desc || !desc.set || !desc.configurable) return;
    Object.defineProperty(proto, prop, {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (val) {
        return desc.set.call(this, typeof val === 'string' ? withBase(val) : val);
      }
    });
  }
  patchProp(window.HTMLImageElement && HTMLImageElement.prototype, 'src');
  patchProp(window.HTMLAnchorElement && HTMLAnchorElement.prototype, 'href');
  patchProp(window.HTMLScriptElement && HTMLScriptElement.prototype, 'src');
  patchProp(window.HTMLLinkElement && HTMLLinkElement.prototype, 'href');
  patchProp(window.HTMLSourceElement && HTMLSourceElement.prototype, 'src');
  patchProp(window.HTMLMediaElement && HTMLMediaElement.prototype, 'src');
  patchProp(window.HTMLVideoElement && HTMLVideoElement.prototype, 'poster');

  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    var low = String(name).toLowerCase();
    if ((low === 'src' || low === 'href' || low === 'poster' || low === 'action') && typeof value === 'string' && value.charAt(0) === '/') {
      value = withBase(value);
    }
    return origSetAttr.call(this, name, value);
  };

  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) fixTree(added[j]);
        }
      }
    });
    if (document.documentElement) {
      mo.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="/"]') : null;
    if (a) fixEl(a);
  }, true);
})();
