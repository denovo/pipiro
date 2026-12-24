// A recognised hold owns the rest of this pointer sequence. It only borrows
// the local die for a static pose; no turn, fullscreen or audio is requested.
export function setupHold(buttons, { enabled, show, restore }) {
  let timer, held = false, arrow, suppress;

  function cancel() {
    clearTimeout(timer);
    if (held) restore();
    held = false;
    if (arrow) suppress = arrow.button;
    arrow = null;
  }

  function begin(direction) {
    clearTimeout(timer);
    if (direction) timer = setTimeout(() => { held = show(direction); }, 280);
  }

  for (const button of buttons) {
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppress = null;
      if (enabled() && button.getAttribute('aria-disabled') === 'false') {
        arrow = { button, id: event.pointerId, x: event.clientX, y: event.clientY };
        button.setPointerCapture(event.pointerId);
        begin(button.dataset.direction);
      }
    });
    button.addEventListener('pointermove', event => {
      if (arrow?.id === event.pointerId && Math.max(Math.abs(event.clientX - arrow.x), Math.abs(event.clientY - arrow.y)) > 9) cancel();
    });
    button.addEventListener('pointerup', event => {
      if (arrow?.id !== event.pointerId) return;
      if (!held) arrow = null;
      cancel();
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => { if (arrow?.id === event.pointerId) cancel(); });
    }
    button.addEventListener('click', event => {
      if (event.detail && suppress === button) event.stopImmediatePropagation();
      suppress = null;
    });
  }
  return { begin, cancel, get held() { return held; } };
}
