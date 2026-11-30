import {
  annotationBounds,
  annotationPath,
  curvePoint,
  textHeight,
} from '../../domain/board/annotations';
import type { Annotation } from '../../domain/board/annotations';
import type { Viewport } from '../../domain/board/viewport';
import { screenBounds } from '../../domain/board/navigation';
export function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  annotations: readonly Annotation[],
  view: Viewport,
  selectedId: string | null,
) {
  ctx.clearRect(0, 0, view.widthPx, view.heightPx);
  ctx.save();
  const clip = screenBounds(view);
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  ctx.translate(view.originX, view.originY);
  if (view.rotated) {
    ctx.translate(view.widthM * view.scale, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.scale(view.scale, view.scale);
  for (const a of annotations) {
    ctx.save();
    ctx.strokeStyle = a.color;
    ctx.fillStyle = a.color;
    ctx.lineWidth = a.widthM;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (a.type === 'freehand') {
      for (let i = 0; i < a.points.length; i++) {
        const p = a.points[i],
          prev = a.points[Math.max(0, i - 1)];
        ctx.lineWidth = a.widthM * (a.pressure ? 0.4 + 0.9 * p.pressure : 1);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        if (i === 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (a.type === 'text') {
      ctx.font = String(textHeight(a.size)) + 'px system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(a.text, a.pos.x, a.pos.y);
    } else {
      ctx.beginPath();
      if (a.type === 'arrow' && a.style === 'dribble') {
        const count = 100,
          length = Math.hypot(a.end.x - a.start.x, a.end.y - a.start.y);
        for (let i = 0; i <= count; i++) {
          const t = i / count,
            p = curvePoint(a, t),
            q = curvePoint(a, Math.min(1, t + 0.005)),
            r = curvePoint(a, Math.max(0, t - 0.005));
          const dx = q.x - r.x,
            dy = q.y - r.y,
            d = Math.hypot(dx, dy) || 1,
            offset =
              Math.sin(t * Math.PI * 2 * Math.max(2, length / 2)) *
              a.widthM *
              1.8 *
              Math.sin(Math.PI * t);
          const x = p.x - (dy / d) * offset,
            y = p.y + (dx / d) * offset;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        if (a.type === 'arrow' && a.style === 'pass')
          ctx.setLineDash([1.6, 0.9]);
        const points = annotationPath(a);
        points.forEach((p, i) => {
          if (!i) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
      }
      if (
        a.type === 'polygon' ||
        ((a.type === 'ellipse' || a.type === 'rect') && a.filled)
      ) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.fill();
        ctx.restore();
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (a.type === 'arrow') {
        const prev = curvePoint(a, 0.98),
          angle = Math.atan2(a.end.y - prev.y, a.end.x - prev.x),
          head = Math.max(a.widthM * 4, 8 / view.scale);
        ctx.beginPath();
        ctx.moveTo(a.end.x, a.end.y);
        ctx.lineTo(
          a.end.x - head * Math.cos(angle - 0.5),
          a.end.y - head * Math.sin(angle - 0.5),
        );
        ctx.lineTo(
          a.end.x - head * Math.cos(angle + 0.5),
          a.end.y - head * Math.sin(angle + 0.5),
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    if (a.id === selectedId) {
      const b = annotationBounds(a),
        pad = 5 / view.scale;
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / view.scale;
      ctx.setLineDash([5 / view.scale, 4 / view.scale]);
      ctx.strokeRect(
        b.left - pad,
        b.top - pad,
        b.right - b.left + pad * 2,
        b.bottom - b.top + pad * 2,
      );
      if (a.type === 'arrow' && a.control) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(a.control.x, a.control.y, 9 / view.scale, 0, Math.PI * 2);
        ctx.fillStyle = '#145c43';
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
