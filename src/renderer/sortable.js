// Pointer-based vertical drag-to-reorder. Moves DOM nodes live as the item crosses its neighbours.
//   sortable(container, { items: '.row', handle: '.grip' | null, enabled: () => bool, onEnd: (ids) => {} })

export function sortable(container, { items, handle = null, enabled = () => true, onEnd }) {
  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !enabled()) return;
    const grab = handle ? e.target.closest(handle) : e.target.closest(items);
    if (!grab || !container.contains(grab)) return;
    const el = grab.closest(items);
    if (!el) return;
    if (handle) e.preventDefault();

    const siblings = () => [...container.querySelectorAll(items)];
    const startOrder = siblings()
      .map((x) => x.dataset.id)
      .join(',');
    let anchorY = e.clientY;
    let dragging = false;
    let lastY = e.clientY;
    let scrollTimer = null;

    const layoutTop = (node) => node.offsetTop;
    const update = () => {
      el.style.transform = `translateY(${lastY - anchorY}px)`;
      const list = siblings();
      const i = list.indexOf(el);
      const mid = layoutTop(el) + (lastY - anchorY) + el.offsetHeight / 2;
      const next = list[i + 1];
      const prev = list[i - 1];
      if (next && mid > layoutTop(next) + next.offsetHeight / 2) swap(next, 'before');
      else if (prev && mid < layoutTop(prev) + prev.offsetHeight / 2) swap(prev, 'after');
    };
    const swap = (other, where) => {
      const before = layoutTop(el);
      if (where === 'before') other.parentNode.insertBefore(other, el);
      else other.parentNode.insertBefore(el, other);
      anchorY += layoutTop(el) - before;
      el.style.transform = `translateY(${lastY - anchorY}px)`;
    };
    const autoscroll = () => {
      const r = container.getBoundingClientRect();
      const edge = 28;
      let dy = 0;
      if (lastY < r.top + edge) dy = -8;
      else if (lastY > r.bottom - edge) dy = 8;
      if (dy && container.scrollHeight > container.clientHeight) {
        const before = container.scrollTop;
        container.scrollTop += dy;
        anchorY -= container.scrollTop - before;
        update();
      }
    };

    const onMove = (ev) => {
      lastY = ev.clientY;
      if (!dragging) {
        if (Math.abs(lastY - e.clientY) < 4) return;
        dragging = true;
        el.classList.add('is-dragging');
        container.classList.add('is-sorting');
        scrollTimer = setInterval(autoscroll, 16);
      }
      update();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      clearInterval(scrollTimer);
      if (!dragging) return;
      el.style.transform = '';
      el.classList.remove('is-dragging');
      container.classList.remove('is-sorting');
      // Swallow the click that follows a drag.
      const swallow = (c) => {
        c.stopPropagation();
        c.preventDefault();
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
      const ids = siblings().map((x) => x.dataset.id);
      if (ids.join(',') !== startOrder) onEnd(ids);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}
