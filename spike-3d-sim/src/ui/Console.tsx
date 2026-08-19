import { useSimStore } from '../sim/store';

/** Dev IR inspector (SPEC §3). */
export function Console() {
  const ir = useSimStore((s) => s.ir);
  const debugIR = useSimStore((s) => s.debugIR);
  if (!debugIR) return null;

  return (
    <aside className="console">
      <div className="console-title">debugIR</div>
      <pre>{ir ? JSON.stringify(ir, null, 2) : '— загрузите пример —'}</pre>
    </aside>
  );
}
