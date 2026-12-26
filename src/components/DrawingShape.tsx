import { DrawingShapeId } from '../types';

export const DRAWING_SHAPE_OPTIONS: { id: DrawingShapeId; labelBn: string; labelEn: string }[] = [
  { id: 'rectangle', labelBn: 'চতুর্ভুজ / আয়ত', labelEn: 'Rectangle' },
  { id: 'balloon', labelBn: 'বেলুন', labelEn: 'Balloon' },
  { id: 'flower', labelBn: 'ফুল', labelEn: 'Flower' },
  { id: 'kite', labelBn: 'ঘুড়ি', labelEn: 'Kite' },
  { id: 'mango', labelBn: 'আম', labelEn: 'Mango' },
  { id: 'circle', labelBn: 'বৃত্ত', labelEn: 'Circle' },
  { id: 'triangle', labelBn: 'ত্রিভুজ', labelEn: 'Triangle' },
  { id: 'star', labelBn: 'তারা', labelEn: 'Star' },
  { id: 'house', labelBn: 'ঘর', labelEn: 'House' },
  { id: 'fish', labelBn: 'মাছ', labelEn: 'Fish' },
  { id: 'tree', labelBn: 'গাছ', labelEn: 'Tree' },
];

interface DrawingShapeProps {
  shape: DrawingShapeId;
  className?: string;
}

export default function DrawingShape({ shape, className = 'h-32 w-full' }: DrawingShapeProps) {
  const strokeProps = {
    fill: 'none',
    stroke: '#111827',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <svg viewBox="0 0 160 120" className={className} role="img" aria-label={shape}>
      {shape === 'rectangle' && <rect x="20" y="20" width="120" height="80" {...strokeProps} />}
      {shape === 'circle' && <circle cx="80" cy="60" r="42" {...strokeProps} />}
      {shape === 'triangle' && <polygon points="80,14 134,104 26,104" {...strokeProps} />}
      {shape === 'balloon' && (
        <g {...strokeProps}>
          <path d="M80 12 C48 12, 34 38, 42 64 C48 84, 70 92, 80 94 C90 92, 112 84, 118 64 C126 38, 112 12, 80 12 Z" />
          <polygon points="75,95 85,95 80,101" />
          <path d="M80 101 C72 108, 92 110, 82 117" />
        </g>
      )}
      {shape === 'flower' && (
        <g {...strokeProps}>
          <ellipse cx="80" cy="30" rx="16" ry="20" />
          <ellipse cx="110" cy="54" rx="20" ry="16" />
          <ellipse cx="98" cy="88" rx="16" ry="20" transform="rotate(-35 98 88)" />
          <ellipse cx="62" cy="88" rx="16" ry="20" transform="rotate(35 62 88)" />
          <ellipse cx="50" cy="54" rx="20" ry="16" />
          <circle cx="80" cy="60" r="14" fill="#ffffff" />
        </g>
      )}
      {shape === 'kite' && (
        <g {...strokeProps}>
          <polygon points="80,10 124,48 80,108 36,48" />
          <line x1="80" y1="10" x2="80" y2="108" strokeWidth="1.2" />
          <line x1="36" y1="48" x2="124" y2="48" strokeWidth="1.2" />
        </g>
      )}
      {shape === 'mango' && (
        <g {...strokeProps}>
          <path d="M78 24 C106 16, 130 40, 122 72 C116 96, 94 108, 72 104 C50 100, 38 78, 44 54 C48 36, 62 28, 78 24 Z" />
          <path d="M78 24 C78 14, 72 10, 68 8" />
          <path d="M72 22 C54 14, 34 26, 28 46 C46 44, 62 34, 72 22 Z" />
        </g>
      )}
      {shape === 'star' && (
        <polygon
          points="80,12 95,46 132,49 104,73 112,108 80,89 48,108 56,73 28,49 65,46"
          {...strokeProps}
        />
      )}
      {shape === 'house' && (
        <g {...strokeProps}>
          <polygon points="80,16 128,54 32,54" />
          <rect x="40" y="54" width="80" height="54" />
          <rect x="70" y="76" width="20" height="32" />
          <rect x="48" y="66" width="16" height="16" />
          <rect x="96" y="66" width="16" height="16" />
        </g>
      )}
      {shape === 'fish' && (
        <g {...strokeProps}>
          <path d="M26 60 C46 28, 96 28, 118 60 C96 92, 46 92, 26 60 Z" />
          <polygon points="116,60 142,38 142,82" />
          <circle cx="48" cy="54" r="3" />
          <path d="M64 42 C58 54, 58 66, 64 78" strokeWidth="1.3" />
        </g>
      )}
      {shape === 'tree' && (
        <g {...strokeProps}>
          <path d="M72 108 L72 72 L88 72 L88 108 Z" />
          <path d="M48 72 C32 68, 30 46, 48 40 C50 20, 74 14, 88 22 C106 16, 124 30, 118 46 C132 52, 128 72, 108 72 Z" />
        </g>
      )}
    </svg>
  );
}
