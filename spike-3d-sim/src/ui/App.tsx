import { useEffect } from 'react';
import { Scene } from '../scene/Scene';
import { installSimDebugApi } from '../sim/store';
import { BlocklyPanel } from './BlocklyPanel';
import { Console } from './Console';
import { Toolbar } from './Toolbar';

export default function App() {
  useEffect(() => {
    installSimDebugApi();
  }, []);

  return (
    <div className="app-shell">
      <Toolbar />
      {/* True sibling panels — no overlay spanning the editor. GUARD §6.7 */}
      <div className="panels">
        <section className="panel panel-editor" aria-label="Редактор">
          <BlocklyPanel />
          <Console />
        </section>
        <section className="panel panel-scene" aria-label="3D сцена">
          <Scene />
        </section>
      </div>
    </div>
  );
}
