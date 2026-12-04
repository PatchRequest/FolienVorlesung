import SlideFrame from '../slide/SlideFrame';

export default function SlidePreview({ html, settings, index, total, scale = 1 }) {
  return (
    <SlideFrame
      html={html}
      settings={settings}
      index={index}
      total={total}
      style={{
        transform: `scale(${scale})`, transformOrigin: 'top left',
        boxShadow: 'var(--shadow-lg)', borderRadius: 'var(--radius)',
        overflow: 'hidden',
      }}
    />
  );
}
