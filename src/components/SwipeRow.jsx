import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  SWIPE_ACTION_WIDTH,
  swipeIntent,
  clampSwipeOffset,
  snapSwipeOffset,
  getOpenSwipeId,
  setOpenSwipeId,
  closeSwipe,
  subscribeOpenSwipe,
} from '../swipe';

/**
 * Swipe-to-reveal na row.
 *  - Swipe PAKANAN  -> lumalabas ang bilog na EDIT sa kaliwa (kung may `onEdit`).
 *  - Swipe PAKALIWA -> lumalabas ang bilog na DELETE sa kanan (kung may `onDelete`).
 * Ang laman ng row ay dumudulas lang (hindi sumisikip), kaya nababasa pa rin ang label.
 *
 * Gumagamit ng Pointer Events: iisang code para sa touch (mobile) AT mouse / pen (desktop drag).
 * Isang row lang ang bukas sa isang pagkakataon (shared store sa ../swipe). Tap sa labas, Escape,
 * o pag-swipe ng ibang row = sasara. Keyboard: focus ang row, tapos Arrow Right / Left / Escape.
 *
 * Ang calculations ay nasa ../swipe (pure, may unit tests). Walang financial logic dito.
 */
export default function SwipeRow({
  id,
  children,
  onEdit,
  onDelete,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  label,
  disabled = false,
  className = '',
}) {
  const W = SWIPE_ACTION_WIDTH;
  const canEdit = typeof onEdit === 'function' && !disabled;
  const canDelete = typeof onDelete === 'function' && !disabled;
  const interactive = canEdit || canDelete;
  const opts = { canEdit, canDelete, width: W };

  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const offsetRef = useRef(0);
  const rootRef = useRef(null);
  const gesture = useRef({ active: false, pointerId: null, startX: 0, startY: 0, startOffset: 0, intent: null, moved: false });
  const openId = useSyncExternalStore(subscribeOpenSwipe, getOpenSwipeId, () => null);

  const apply = useCallback((value) => {
    offsetRef.current = value;
    setOffset(value);
  }, []);

  const close = useCallback(() => {
    apply(0);
    closeSwipe(id);
  }, [apply, id]);

  // Ibang row ang nabuksan (o na-clear ang store): isara ito, maliban kung ito mismo ang hinihila.
  useEffect(() => {
    if (openId !== id && !gesture.current.active && offsetRef.current !== 0) apply(0);
  }, [openId, id, apply]);

  // Kapag nawalan ng action (hal. nag-edit mode): isara.
  useEffect(() => {
    if (!interactive && offsetRef.current !== 0) close();
  }, [interactive, close]);

  // Tap sa labas / Escape habang bukas = isara.
  useEffect(() => {
    if (offset === 0) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [offset, close]);

  // Unmount (hal. na-delete ang row): huwag mag-iwan ng "bukas" na id.
  useEffect(() => () => closeSwipe(id), [id]);

  const onPointerDown = (e) => {
    if (!interactive || !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Huwag agawin ang pag-type / pag-select sa loob ng inputs.
    if (e.target.closest && e.target.closest('input, textarea, select, [data-no-swipe]')) return;
    gesture.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: offsetRef.current,
      intent: null,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.intent) {
      const intent = swipeIntent(dx, dy);
      if (!intent) return;
      if (intent === 'vertical') {
        g.active = false; // pag-scroll ng page ito, hindi swipe
        return;
      }
      g.intent = 'horizontal';
      g.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* ok lang kung hindi supported */
      }
      setDragging(true);
      if (getOpenSwipeId() !== id) setOpenSwipeId(null); // isara ang ibang bukas habang hinihila ito
    }
    apply(clampSwipeOffset(g.startOffset + dx, opts));
  };

  const finish = (e, cancelled) => {
    const g = gesture.current;
    if (!g.active || e.pointerId !== g.pointerId) return;
    g.active = false;
    if (g.intent !== 'horizontal') return;
    setDragging(false);
    const target = cancelled ? snapSwipeOffset(g.startOffset, opts) : snapSwipeOffset(offsetRef.current, opts);
    apply(target);
    if (target === 0) closeSwipe(id);
    else setOpenSwipeId(id);
  };

  // Pagkatapos ng drag, huwag mag-click-through. Kapag bukas ang row, ang tap sa laman ay pagsara lang.
  const onClickCapture = (e) => {
    if (gesture.current.moved) {
      gesture.current.moved = false;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (offsetRef.current !== 0) {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  };

  const onKeyDown = (e) => {
    if (!interactive || e.target !== e.currentTarget) return;
    const o = offsetRef.current;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (o < 0) close();
      else if (canEdit) {
        apply(W);
        setOpenSwipeId(id);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (o > 0) close();
      else if (canDelete) {
        apply(-W);
        setOpenSwipeId(id);
      }
    } else if (e.key === 'Escape') {
      close();
    }
  };

  const hint = interactive
    ? `${label ? `${label}. ` : ''}${canEdit ? 'Arrow Right: edit. ' : ''}${canDelete ? 'Arrow Left: delete.' : ''}`.trim()
    : label;

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={hint}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={onKeyDown}
      className={`swipe-row ${className}`}
      data-swipe-id={id}
      data-swipe-state={offset > 0 ? 'edit' : offset < 0 ? 'delete' : 'closed'}
    >
      {canEdit && (
        <div className="swipe-layer swipe-layer-left" style={{ width: Math.max(0, offset), visibility: offset > 0 ? 'visible' : 'hidden' }}>
          <div className="swipe-slot" style={{ width: W }}>
            <button
              type="button"
              className="swipe-action swipe-action-edit"
              aria-label={editLabel}
              title={editLabel}
              tabIndex={offset > 0 ? 0 : -1}
              onClick={() => {
                close();
                onEdit();
              }}
            >
              <Pencil size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {canDelete && (
        <div className="swipe-layer swipe-layer-right" style={{ width: Math.max(0, -offset), visibility: offset < 0 ? 'visible' : 'hidden' }}>
          <div className="swipe-slot" style={{ width: W }}>
            <button
              type="button"
              className="swipe-action swipe-action-delete"
              aria-label={deleteLabel}
              title={deleteLabel}
              tabIndex={offset < 0 ? 0 : -1}
              onClick={() => {
                close();
                onDelete();
              }}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div
        className={`swipe-content ${dragging ? 'is-dragging' : 'swipe-anim'}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onClickCapture={onClickCapture}
        onDragStart={(e) => e.preventDefault()}
      >
        {children}
      </div>
    </div>
  );
}
