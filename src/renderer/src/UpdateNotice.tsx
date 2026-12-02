import { useEffect, useState } from "react";
import type { UpdateState } from "../../shared/types.ts";

const api = window.launcher;

/** Aviso de versão nova no rodapé da barra lateral. Some quando não há nada. */
export function UpdateNotice() {
  const [estado, setEstado] = useState<UpdateState>({ fase: "nada" });

  useEffect(() => {
    void api.updateState().then(setEstado);
    return api.onUpdateState(setEstado);
  }, []);

  if (estado.fase === "nada") return null;

  return (
    <div className="atualizacao" role="status">
      {estado.fase === "disponivel" && (
        <>
          <strong>Versão {estado.versao} chegou!</strong>
          <button type="button" className="atualizacao-botao" onClick={() => void api.downloadUpdate()}>
            Baixar
          </button>
        </>
      )}
      {estado.fase === "baixando" && (
        <>
          <strong>Baixando a {estado.versao}…</strong>
          <div className="atualizacao-barra" aria-label={`${estado.pct}% baixado`}>
            <span style={{ width: `${estado.pct}%` }} />
          </div>
        </>
      )}
      {estado.fase === "pronta" && (
        <>
          <strong>A {estado.versao} está pronta.</strong>
          <span>Sua biblioteca continua igual.</span>
          <button type="button" className="atualizacao-botao" onClick={() => void api.installUpdate()}>
            Reiniciar e atualizar
          </button>
        </>
      )}
      {estado.fase === "erro" && (
        <>
          <strong>{estado.mensagem}</strong>
          <button type="button" className="atualizacao-botao" onClick={() => void api.downloadUpdate()}>
            Tentar de novo
          </button>
        </>
      )}
    </div>
  );
}
