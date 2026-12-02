import { useEffect, useRef, useState } from "react";
import { IconeSeta } from "./Icones.tsx";

export interface Opcao<T extends string> {
  valor: T;
  rotulo: string;
}

interface Props<T extends string> {
  rotulo: string;
  valor: T;
  opcoes: Opcao<T>[];
  onEscolher: (v: T) => void;
  /** Destaca o botão quando algo diferente do padrão está escolhido. */
  ativo?: boolean;
}

/** Botão no estilo "Filtros | ▾" que abre uma lista de opções. */
export function Menu<T extends string>({ rotulo, valor, opcoes, onEscolher, ativo }: Props<T>) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("mousedown", fora);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("mousedown", fora);
      window.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <div className="menu" ref={ref}>
      <button
        className={ativo ? "menu-botao ativo" : "menu-botao"}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
      >
        <span className="menu-rotulo">{rotulo}</span>
        <span className="menu-seta">
          <IconeSeta tamanho={16} />
        </span>
      </button>
      {aberto && (
        <ul className="menu-lista" role="listbox">
          {opcoes.map((o) => (
            <li key={o.valor}>
              <button
                role="option"
                aria-selected={o.valor === valor}
                className={o.valor === valor ? "selecionada" : ""}
                onClick={() => {
                  onEscolher(o.valor);
                  setAberto(false);
                }}
              >
                {o.rotulo}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
