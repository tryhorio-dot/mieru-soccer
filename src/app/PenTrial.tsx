import { useEffect, useRef, useState } from 'react';
import type { Drawing } from '../domain/pen';
import { initialStats, PenProbe } from '../board/input/pen-probe';
import type { ProbeOptions, ProbeStats } from '../board/input/pen-probe';
import { penJa as t } from '../i18n/pen-ja';

function Surface({
  drawing,
  desynchronized,
  options,
  report,
  controlRef,
}: {
  drawing: Drawing;
  desynchronized: boolean;
  options: ProbeOptions;
  report: (stats: ProbeStats) => void;
  controlRef: React.RefObject<PenProbe | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!canvas.current || !overlay.current) return;
    let probe: PenProbe;
    try {
      probe = new PenProbe(
        canvas.current,
        overlay.current,
        drawing,
        { pressure: true, predictions: true, touch: false, eraser: false },
        desynchronized,
        report,
      );
    } catch {
      let mounted = true;
      queueMicrotask(() => {
        if (mounted) setFailed(true);
      });
      return () => {
        mounted = false;
      };
    }
    controlRef.current = probe;
    return () => {
      probe.dispose();
      controlRef.current = null;
    };
  }, [drawing, desynchronized, report, controlRef]);
  useEffect(() => {
    controlRef.current?.setOptions(options);
  }, [options, controlRef]);
  return (
    <div className="pen-surface">
      {failed ? (
        <p role="alert">{t.canvasError}</p>
      ) : (
        <>
          <canvas ref={canvas} aria-label={t.padLabel} role="img" />
          <canvas ref={overlay} className="pen-overlay" aria-hidden="true" />
        </>
      )}
    </div>
  );
}
export function PenTrial() {
  const [desynchronized, setDesynchronized] = useState(true);
  const [options, setOptions] = useState<ProbeOptions>({
    pressure: true,
    predictions: true,
    touch: false,
    eraser: false,
  });
  const [stats, setStats] = useState(initialStats);
  const [drawing] = useState<Drawing>(() => ({ strokes: [] }));
  const controlRef = useRef<PenProbe | null>(null);
  const [copyResult, setCopyResult] = useState('');
  const value = (flag: boolean | null) =>
    flag === null ? t.unknown : flag ? t.yes : t.no;
  const summary = [
    t.title,
    t.reportVersion,
    t.pointerType + ': ' + (stats.pointerType || t.waiting),
    t.pressure + ': ' + stats.pressure.toFixed(3),
    t.pressureRange +
      ': ' +
      (stats.minPressure?.toFixed(3) ?? t.waiting) +
      ' ~ ' +
      (stats.maxPressure?.toFixed(3) ?? t.waiting),
    t.penButtons + ': ' + stats.penButtons.join(', '),
    t.buttons + ': ' + stats.buttons,
    t.tilt + ': ' + stats.tiltX + ' / ' + stats.tiltY,
    t.hover + ': ' + stats.hover,
    t.rejected + ': ' + stats.rejected,
    t.canceled + ': ' + stats.canceled,
    t.coalesced +
      ': ' +
      value(stats.coalescedSupported) +
      ' / ' +
      stats.coalesced,
    t.predicted +
      ': ' +
      value(stats.predictedSupported) +
      ' / ' +
      stats.predicted,
    t.lowLatencyActual + ': ' + value(stats.desynchronized),
    t.pressureOption + ': ' + value(options.pressure),
    t.predictionsOption + ': ' + value(options.predictions),
    t.touchOption + ': ' + value(options.touch),
    t.lowLatencyOption + ': ' + value(desynchronized),
  ].join('\n');
  const toggle = (key: keyof ProbeOptions) =>
    setOptions((previous) => ({ ...previous, [key]: !previous[key] }));
  return (
    <section className="pen-trial" id="pen-trial" aria-labelledby="pen-title">
      <div className="pen-heading">
        <div>
          <p className="eyebrow">{t.eyebrow}</p>
          <h2 id="pen-title">{t.title}</h2>
        </div>
        <span className="stage">{t.reportVersion}</span>
      </div>
      <p>{t.intro}</p>
      <p className="pen-notice">{t.noSave}</p>
      <div className="pen-controls">
        <label>
          <input
            type="checkbox"
            checked={options.pressure}
            onChange={() => toggle('pressure')}
          />
          {t.pressureOption}
        </label>
        <label>
          <input
            type="checkbox"
            checked={options.predictions}
            onChange={() => toggle('predictions')}
          />
          {t.predictionsOption}
        </label>
        <label>
          <input
            type="checkbox"
            checked={desynchronized}
            onChange={() => setDesynchronized(!desynchronized)}
          />
          {t.lowLatencyOption}
        </label>
        <label>
          <input
            type="checkbox"
            checked={options.touch}
            onChange={() => toggle('touch')}
          />
          {t.touchOption}
        </label>
        <button
          className="secondary"
          aria-label={t.eraserOption}
          aria-pressed={options.eraser}
          onClick={() => toggle('eraser')}
        >
          {t.eraserOption}
        </button>
        <button
          className="secondary"
          aria-label={t.clear}
          onClick={() => {
            if (window.confirm(t.clearConfirm)) controlRef.current?.clear();
          }}
        >
          {t.clear}
        </button>
      </div>
      <Surface
        key={String(desynchronized)}
        drawing={drawing}
        desynchronized={desynchronized}
        options={options}
        report={setStats}
        controlRef={controlRef}
      />
      <p className="pen-hint">{t.padHint}</p>
      <details className="pen-diagnostics" open>
        <summary>{t.diagnostics}</summary>
        <dl className="pen-values">
          <div>
            <dt>{t.pointerType}</dt>
            <dd data-testid="pointer-type">{stats.pointerType || t.waiting}</dd>
          </div>
          <div>
            <dt>{t.pressure}</dt>
            <dd data-testid="pressure">{stats.pressure.toFixed(3)}</dd>
          </div>
          <div>
            <dt>{t.pressureRange}</dt>
            <dd>
              {stats.minPressure?.toFixed(3) ?? t.waiting} ~{' '}
              {stats.maxPressure?.toFixed(3) ?? t.waiting}
            </dd>
          </div>
          <div>
            <dt>{t.buttons}</dt>
            <dd data-testid="buttons">{stats.buttons}</dd>
          </div>
          <div>
            <dt>{t.tilt}</dt>
            <dd>
              {stats.tiltX} / {stats.tiltY}
            </dd>
          </div>
          <div>
            <dt>{t.hover}</dt>
            <dd data-testid="hover">{stats.hover}</dd>
          </div>
          <div>
            <dt>{t.rejected}</dt>
            <dd data-testid="rejected">{stats.rejected}</dd>
          </div>
          <div>
            <dt>{t.canceled}</dt>
            <dd data-testid="canceled">{stats.canceled}</dd>
          </div>
          <div>
            <dt>{t.strokes}</dt>
            <dd data-testid="strokes">{stats.strokes}</dd>
          </div>
          <div>
            <dt>{t.actionLabel}</dt>
            <dd data-testid="action">{t.actions[stats.action]}</dd>
          </div>
          <div>
            <dt>{t.lowLatencyActual}</dt>
            <dd>{value(stats.desynchronized)}</dd>
          </div>
          <div>
            <dt>{t.coalesced}</dt>
            <dd>
              {value(stats.coalescedSupported)} / {stats.coalesced}
            </dd>
          </div>
          <div>
            <dt>{t.predicted}</dt>
            <dd>
              {value(stats.predictedSupported)} / {stats.predicted}
            </dd>
          </div>
        </dl>
        <p>
          {t.penButtons}:{' '}
          <span data-testid="pen-buttons">
            {stats.penButtons.join(', ') || t.waiting}
          </span>
        </p>
        <p>{t.capabilityNote}</p>
        <label className="pen-report">
          {t.reportLabel}
          <textarea
            aria-label={t.reportLabel}
            readOnly
            value={summary}
            rows={7}
          />
        </label>
        <button
          className="secondary"
          aria-label={t.copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary);
              setCopyResult(t.copied);
            } catch {
              setCopyResult(t.copyFailed);
            }
          }}
        >
          {t.copy}
        </button>
        <span role="status" className="pen-copy-status">
          {copyResult}
        </span>
      </details>
      <section className="pen-checks" aria-labelledby="pen-check-title">
        <h3 id="pen-check-title">{t.checkTitle}</h3>
        <ol>
          {t.checks.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>
    </section>
  );
}
