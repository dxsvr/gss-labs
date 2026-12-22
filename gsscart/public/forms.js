// Sends forms marked data-json as JSON (Content-Type: application/json) instead of
// the browser's default urlencoded body. Without JavaScript the form still works
// as a normal post, because the server accepts both.
(function () {
  document.querySelectorAll('form[data-json]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var button = form.querySelector('button');
      var box = form.querySelector('.form-error') || document.querySelector('.form-error');
      if (button) button.disabled = true;
      fetch(form.action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Client': 'web' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (res.ok && res.data.redirect) { window.location.href = res.data.redirect; return; }
          if (box) { box.textContent = res.data.error || 'Something went wrong. Please try again.'; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); }
          if (button) button.disabled = false;
        })
        .catch(function () {
          if (box) { box.textContent = 'Could not reach the server. Please try again.'; box.hidden = false; }
          if (button) button.disabled = false;
        });
    });
  });
})();
