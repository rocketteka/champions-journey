import { useSimStore } from '../sim/store';

export function Toolbar() {
  const status = useSimStore((s) => s.status);
  const error = useSimStore((s) => s.error);
  const loadExample = useSimStore((s) => s.loadExample);
  const play = useSimStore((s) => s.play);
  const stop = useSimStore((s) => s.stop);
  const reset = useSimStore((s) => s.reset);

  return (
    <header className="toolbar">
      <div className="toolbar-brand">SPIKE 3D Sim</div>
      <div className="toolbar-actions">
        {/* Permanent canary — SPEC §7 Stage 1 */}
        <button type="button" className="btn btn-example" onClick={loadExample}>
          Загрузить пример
        </button>
        <button type="button" className="btn btn-play" onClick={play} title="Запуск">
          ▶
        </button>
        <button type="button" className="btn btn-stop" onClick={stop} title="Стоп">
          ■
        </button>
        <button type="button" className="btn btn-reset" onClick={reset} title="Сброс">
          ⟲
        </button>
      </div>
      <div className="toolbar-status" data-status={status}>
        {error ? error : status}
      </div>
    </header>
  );
}
