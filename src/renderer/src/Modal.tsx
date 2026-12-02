import { useEffect, type ReactNode } from "react";

interface Props {
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  largo?: boolean;
}

export function Modal({ titulo, onFechar, children, largo }: Props) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  return (
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className={largo ? "modal largo" : "modal"} role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="modal-topo">
          <h2>{titulo}</h2>
          <button className="fechar" aria-label="Fechar" onClick={onFechar}>
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
