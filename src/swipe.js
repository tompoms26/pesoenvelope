// Swipe-to-reveal: purong gesture math + isang "bukas na row" store. Walang React / DOM dito, kaya testable.
// Swipe pakanan (dx > 0) = ipakita ang EDIT sa kaliwa. Swipe pakaliwa (dx < 0) = ipakita ang DELETE sa kanan.

export const SWIPE_ACTION_WIDTH = 60; // lapad ng strip ng action (px)
export const SWIPE_INTENT_SLOP = 6; // px na galaw bago magpasya kung pahalang o patayo
export const SWIPE_OPEN_RATIO = 0.4; // gaano kalayo (ng lapad) ang kailangan para manatiling bukas

/**
 * Pahalang ba o patayo ang galaw? null = hindi pa sapat ang galaw.
 * Kapag pantay, "vertical" ang panalo para hindi maagaw ang pag-scroll ng page.
 */
export function swipeIntent(dx, dy, slop = SWIPE_INTENT_SLOP) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax > ay ? 'horizontal' : 'vertical';
}

/** Limitahan ang offset sa mga direksyong may action: +width (Edit) at -width (Delete). */
export function clampSwipeOffset(offset, { canEdit = false, canDelete = false, width = SWIPE_ACTION_WIDTH } = {}) {
  const max = canEdit ? width : 0;
  const min = canDelete ? -width : 0;
  return Math.min(max, Math.max(min, Number.isFinite(offset) ? offset : 0));
}

/** Saan titigil pagkabitaw: bukas sa Edit (+width), bukas sa Delete (-width), o sarado (0). */
export function snapSwipeOffset(offset, { canEdit = false, canDelete = false, width = SWIPE_ACTION_WIDTH, ratio = SWIPE_OPEN_RATIO } = {}) {
  const o = clampSwipeOffset(offset, { canEdit, canDelete, width });
  if (o >= width * ratio) return width;
  if (o <= -width * ratio) return -width;
  return 0;
}

/** Aling action ang nakikita sa offset na ito? */
export const swipeSide = (offset) => (offset > 0 ? 'edit' : offset < 0 ? 'delete' : null);

/* ---------- Isang row lang ang bukas sa isang pagkakataon ---------- */
let openId = null;
const listeners = new Set();

export const getOpenSwipeId = () => openId;
export const subscribeOpenSwipe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function setOpenSwipeId(id) {
  if (id === openId) return;
  openId = id;
  listeners.forEach((fn) => fn());
}
/** Isara ang row kung ito ang bukas (hindi ginagalaw ang ibang bukas na row). */
export function closeSwipe(id) {
  if (openId === id) setOpenSwipeId(null);
}
