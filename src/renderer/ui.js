// Small UI helpers shared by the views.

const $ = (sel) => document.querySelector(sel);

export function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function cssMs(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000 || 0;
}

export function toast(message) {
  for (const old of document.querySelectorAll('.toast')) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('data-hit', '');
  el.textContent = message;
  $('#layer').appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => {
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

// In-app confirm dialog. Resolves true/false.
export function confirmDialog({ title, message = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-backdrop';
    wrap.setAttribute('data-hit', '');
    wrap.innerHTML = `
      <div class="dialog" role="alertdialog" aria-modal="true">
        <div class="dialog-title"></div>
        <div class="dialog-message"></div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" data-act="cancel"></button>
          <button class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-act="ok"></button>
        </div>
      </div>`;
    wrap.querySelector('.dialog-title').textContent = title;
    wrap.querySelector('.dialog-message').textContent = message;
    wrap.querySelector('[data-act=cancel]').textContent = cancel;
    wrap.querySelector('[data-act=ok]').textContent = ok;
    const finish = (v) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
      if (e.key === 'Enter') {
        e.stopPropagation();
        finish(true);
      }
    };
    wrap.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act) finish(act === 'ok');
      else if (e.target === wrap) finish(false);
    });
    document.addEventListener('keydown', onKey, true);
    $('#layer').appendChild(wrap);
    wrap.querySelector('[data-act=ok]').focus();
  });
}
