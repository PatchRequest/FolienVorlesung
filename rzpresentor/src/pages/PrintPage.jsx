import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { parsePresentation } from '../lib/slideParser';
import SlideFrame, { SLIDE_WIDTH, SLIDE_HEIGHT } from '../components/slide/SlideFrame';

// One PDF page per slide, exactly the size of the slide design space.
const PAGE_CSS = `@page { size: ${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px; margin: 0; }`;

/**
 * Print view of a public presentation: all slides stacked, one per page.
 * Print it from the browser or with scripts/export-pdf.js.
 *
 * The root element's data-state tells automated exporters when to print:
 *   loading   — content, images or fonts are still pending
 *   ready     — every slide has its final layout
 *   not-found — no public presentation with this slug
 */
export default function PrintPage() {
  const { slug } = useParams();
  const [presentation, setPresentation] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [settledSlides, setSettledSlides] = useState(() => new Set());

  useEffect(() => {
    let cancelled = false;
    setPresentation(null);
    setNotFound(false);
    setSettledSlides(new Set());

    api.get(`/api/public/presentations/${slug}`)
      .then((p) => {
        if (!cancelled) setPresentation({ title: p.title, ...parsePresentation(p.content) });
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      });

    return () => { cancelled = true; };
  }, [slug]);

  // The document title becomes the title of the exported PDF.
  useEffect(() => {
    if (!presentation) return undefined;
    const previousTitle = document.title;
    document.title = presentation.title;
    return () => { document.title = previousTitle; };
  }, [presentation]);

  const markSettled = useCallback((index) => {
    setSettledSlides((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
  }, []);

  if (notFound) {
    return <div className="print-deck" data-state="not-found">Presentation not found</div>;
  }
  if (!presentation) {
    return <div className="print-deck" data-state="loading" />;
  }

  const { slides, settings } = presentation;
  const ready = settledSlides.size === slides.length;

  return (
    <div className="print-deck" data-state={ready ? 'ready' : 'loading'}>
      <style>{PAGE_CSS}</style>
      {slides.map((slide) => (
        <div key={slide.index} className="print-page">
          <SlideFrame
            html={slide.html}
            settings={settings}
            index={slide.index}
            total={slides.length}
            onSettled={markSettled}
          />
        </div>
      ))}
    </div>
  );
}
