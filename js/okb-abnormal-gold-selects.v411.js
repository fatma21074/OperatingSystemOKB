/* OKB v411 — Gold-only visual menu for two OKB Abnormal filters.
   The native select remains authoritative: all existing change handlers,
   option values, dynamic branch loading, and data queries remain unchanged. */
(function () {
  'use strict';
  var root = document.documentElement;
  var controls = [];
  function isGold() { return root.getAttribute('data-okb-skin') === 'gold'; }
  function closeAll(except) {
    controls.forEach(function (c) { if (c !== except) c.close(); });
  }
  function enhance(id) {
    var original = document.getElementById(id);
    if (!original || original.dataset.goldAbnormalEnhanced === '1') return;
    var wrapper = document.createElement('span');
    wrapper.className = 'okb-abnormal-gold-select';
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'okb-abnormal-gold-toggle';
    toggle.setAttribute('aria-haspopup', 'listbox');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', original.getAttribute('aria-label') || (id === 'storesReportStatus' ? 'حالة الأوردر' : 'الفرع'));
    var value = document.createElement('span');
    value.className = 'okb-abnormal-gold-value';
    var arrow = document.createElement('span');
    arrow.className = 'okb-abnormal-gold-chevron';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '⌄';
    toggle.appendChild(value);
    toggle.appendChild(arrow);
    var list = document.createElement('div');
    list.className = 'okb-abnormal-gold-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', toggle.getAttribute('aria-label'));
    list.hidden = true;
    original.parentNode.insertBefore(wrapper, original);
    wrapper.appendChild(original);
    wrapper.appendChild(toggle);
    wrapper.appendChild(list);
    original.dataset.goldAbnormalEnhanced = '1';
    var api = {
      close: function () {
        list.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        wrapper.classList.remove('is-open');
      }
    };
    function sync() {
      var selected = original.options[original.selectedIndex];
      value.textContent = selected ? selected.textContent : '';
    }
    function build() {
      sync();
      list.replaceChildren();
      Array.prototype.forEach.call(original.options, function (option, index) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'okb-abnormal-gold-option';
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(index === original.selectedIndex));
        btn.textContent = option.textContent;
        btn.disabled = option.disabled;
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          original.selectedIndex = index;
          original.dispatchEvent(new Event('change', { bubbles: true }));
          sync();
          api.close();
          toggle.focus();
        });
        list.appendChild(btn);
      });
    }
    toggle.addEventListener('click', function () {
      if (!isGold() || original.disabled) return;
      if (!list.hidden) { api.close(); return; }
      closeAll(api);
      build();
      list.hidden = false;
      wrapper.classList.add('is-open');
      toggle.setAttribute('aria-expanded', 'true');
    });
    toggle.addEventListener('keydown', function (e) {
      if (!isGold()) return;
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (list.hidden) toggle.click();
        var chosen = list.querySelector('[aria-selected="true"]') || list.querySelector('.okb-abnormal-gold-option:not(:disabled)');
        if (chosen) chosen.focus();
      }
    });
    list.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); api.close(); toggle.focus(); return; }
      var items = Array.prototype.filter.call(list.querySelectorAll('.okb-abnormal-gold-option'), function (x) { return !x.disabled; });
      var i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (items.length) items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      } else if (e.key === 'Home' && items.length) { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End' && items.length) { e.preventDefault(); items[items.length - 1].focus(); }
    });
    original.addEventListener('change', sync);
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(sync).observe(original, { childList: true, subtree: true, characterData: true });
    }
    sync();
    controls.push(api);
  }
  function init() {
    enhance('storesReportStatus');
    enhance('storesReportBranch');
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.okb-abnormal-gold-select')) closeAll();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAll(); });
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () { if (!isGold()) closeAll(); }).observe(root, { attributes: true, attributeFilter: ['data-okb-skin'] });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
