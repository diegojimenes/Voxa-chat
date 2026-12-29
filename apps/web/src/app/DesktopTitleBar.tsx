import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

export function DesktopTitleBar() {
  if (!isTauri()) return null;

  const window = getCurrentWindow();
  return (
    <header className="voxa-desktop-titlebar" data-tauri-drag-region aria-label="Barra da janela Zunir">
      <div className="voxa-desktop-titlebar__brand" data-tauri-drag-region>
        <img
          src="/brand/zunir-mark.png"
          alt=""
          className="voxa-desktop-titlebar__logo"
          draggable={false}
        />
        <span data-tauri-drag-region>Zunir</span>
      </div>
      <div className="voxa-desktop-titlebar__controls">
        <button type="button" aria-label="Minimizar" title="Minimizar" onClick={() => void window.minimize()}>
          <span className="voxa-titlebar-minimize" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Maximizar ou restaurar" title="Maximizar ou restaurar" onClick={() => void window.toggleMaximize()}>
          <span className="voxa-titlebar-maximize" aria-hidden="true" />
        </button>
        <button type="button" className="voxa-desktop-titlebar__close" aria-label="Fechar" title="Fechar" onClick={() => void window.close()}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </header>
  );
}
