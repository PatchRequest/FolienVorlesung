import { useRef, useEffect, useState } from 'react';

// Content may shrink to at most this fraction of its natural size.
const MIN_SCALE = 0.4;
// The search for the best scale stops once it is this close to it.
const SCALE_PRECISION = 0.01;
// offsetTop/offsetHeight are rounded to whole pixels.
const ROUNDING_TOLERANCE_PX = 1;

const UNSCALED = { scale: 1, bottomPadding: 0 };

// The inline styles that lay an element out for a scale. A box that is later
// shrunk by `scale` has to be laid out 1/scale times as large to fill the same
// space. The same goes for its bottom padding: it keeps the content clear of
// what the surrounding frame draws there (the slide footer), which does not
// shrink with the content, so it must keep its size on screen.
function layoutForScale(scale, bottomPadding) {
  return {
    width: `${100 / scale}%`,
    height: `${100 / scale}%`,
    paddingBottom: `${bottomPadding / scale}px`,
  };
}

// Whether the element's content stays out of its bottom padding when the
// element is laid out for the given scale.
function fitsAtScale(el, scale, bottomPadding) {
  Object.assign(el.style, layoutForScale(scale, bottomPadding));

  // Layout coordinates relative to the element (it is the children's
  // offsetParent), unaffected by any transform on it or its ancestors.
  let contentBottom = 0;
  for (const child of el.children) {
    contentBottom = Math.max(contentBottom, child.offsetTop + child.offsetHeight);
  }
  return contentBottom + bottomPadding / scale <= el.clientHeight + ROUNDING_TOLERANCE_PX;
}

// Finds the largest scale (<= 1) at which the element's content fits it.
// Returns that scale and the element's own (unscaled) bottom padding.
//
// The scale cannot be computed from one measurement: a larger layout box
// reflows the content. Text needs fewer lines, percentage-sized images grow
// with the box. So the layout is tried at candidate scales instead. Shrinking
// only ever makes more room relative to the content, which makes the largest
// fitting scale a binary search.
function measureFit(el) {
  // The inline layout styles are owned by React (fitStyle); put them back
  // afterwards, as a re-measure that yields the same result triggers no
  // re-render to restore them.
  const { width, height, paddingBottom } = el.style;
  el.style.paddingBottom = '';
  const bottomPadding = parseFloat(getComputedStyle(el).paddingBottom);
  try {
    if (fitsAtScale(el, 1, bottomPadding)) return { scale: 1, bottomPadding };
    if (!fitsAtScale(el, MIN_SCALE, bottomPadding)) return { scale: MIN_SCALE, bottomPadding };

    let fitting = MIN_SCALE;
    let overflowing = 1;
    while (overflowing - fitting > SCALE_PRECISION) {
      const candidate = (fitting + overflowing) / 2;
      if (fitsAtScale(el, candidate, bottomPadding)) fitting = candidate;
      else overflowing = candidate;
    }
    return { scale: fitting, bottomPadding };
  } finally {
    Object.assign(el.style, { width, height, paddingBottom });
  }
}

function whenLoaded(img) {
  if (img.complete) return Promise.resolve();
  return new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  });
}

/**
 * Scales an element's content down until it fits the element's height.
 *
 * `settled` turns true once the scale is final: the element is laid out, its
 * images and fonts have loaded and the content was measured with them in
 * place. Until then the scale is a first estimate, so the content is never
 * shown unscaled for longer than necessary.
 */
export default function useAutoFit(deps = []) {
  const ref = useRef(null);
  const [fit, setFit] = useState(UNSCALED);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const el = ref.current;
    setSettled(false);
    if (!el) return undefined;

    let cancelled = false;
    // Keep the previous state object when nothing changed, to skip a re-render.
    const applyFit = (next) => setFit((prev) => (
      prev.scale === next.scale && prev.bottomPadding === next.bottomPadding ? prev : next
    ));

    // An element without a layout box (e.g. inside display:none) cannot be
    // measured; wait until it gets one.
    const hasLayout = () => el.clientHeight > 0;
    let layoutObserver = null;
    const laidOut = new Promise((resolve) => {
      if (hasLayout()) {
        resolve();
        return;
      }
      layoutObserver = new ResizeObserver(() => {
        if (!hasLayout()) return;
        layoutObserver.disconnect();
        resolve();
      });
      layoutObserver.observe(el);
    });

    // First estimate. Measuring forces layout, which also makes the browser
    // start loading the fonts the content uses, so fonts.ready below really
    // waits for them.
    if (hasLayout()) applyFit(measureFit(el));

    const images = Array.from(el.querySelectorAll('img'), whenLoaded);
    Promise.all([laidOut, ...images]).then(() => document.fonts.ready).then(() => {
      if (cancelled) return;
      applyFit(measureFit(el));
      setSettled(true);
    });

    return () => {
      cancelled = true;
      layoutObserver?.disconnect();
    };
  }, deps);

  const fitStyle = fit.scale < 1 ? {
    transformOrigin: 'top left',
    transform: `scale(${fit.scale})`,
    ...layoutForScale(fit.scale, fit.bottomPadding),
  } : {};

  return { ref, fitScale: fit.scale, fitStyle, settled };
}
