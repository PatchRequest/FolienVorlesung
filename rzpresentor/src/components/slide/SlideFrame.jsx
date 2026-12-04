import { useEffect } from 'react';
import useAutoFit from '../../lib/useAutoFit';

// Slides are laid out in a fixed design space; callers scale the frame to the
// size they need with a CSS transform passed in `style`.
export const SLIDE_WIDTH = 960;
export const SLIDE_HEIGHT = 540;

/**
 * One slide in its fixed-size frame: auto-fitted content plus the footer.
 *
 * `children` are layered between the content and the footer (e.g. the
 * presenter's annotation canvas). `onSettled(index)` fires once the slide's
 * images and fonts are loaded and its final scale is applied.
 */
export default function SlideFrame({ html, settings, index, total, style, slideStyle, onSettled, children }) {
  const { ref, fitStyle, settled } = useAutoFit([html, settings.style]);

  useEffect(() => {
    if (settled && onSettled) onSettled(index);
  }, [settled, onSettled, index]);

  return (
    <div className="slide-frame" style={style}>
      <div
        ref={ref}
        className={`slide slide-style-${settings.style}`}
        style={{ ...slideStyle, ...fitStyle }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {children}
      {settings.pageNumbers === true && (
        <div className="slide-footer">
          <span>{settings.footer}</span>
          <span>{index + 1} / {total}</span>
        </div>
      )}
    </div>
  );
}
