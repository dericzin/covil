import { useEffect, useState } from "react";
import type { Achado } from "../../shared/types.ts";
import { formatarTamanho } from "../../shared/format.ts";
import { Modal } from "./Modal.tsx";
import { Icone, Nota, relativo } from "./FullScanPage.tsx";

const api = window.launcher;

const DE_ONDE: Record<Achado["source"], string> = {
  pasta: "pasta de jogos",
  steam: "Steam",
  epic: "Epic Games",
  riot: "Riot",
};

interface Props {
  achados: Achado[];
  onFechar: () => void;
  onAviso: (texto: string, erro?: boolean) => void;
}

/** "Achados novos": apareceram nas pastas de jogos, mas não deu para ter certeza. */
export function FindsDialog({ achados, onFechar, onAviso }: Props) {
  // Nome e .exe editáveis, por achado.
  const [escolhas, setEscolhas] = useState<Record<string, { nome: string; exe: string }>>({});
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setEscolhas((atual) => {
      const novo: typeof atual = {};
      for (const a of achados) novo[a.key] = atual[a.key] ?? { nome: a.name, exe: a.exes[0] ?? "" };
      return novo;
    });
  }, [achados]);

  useEffect(() => {
    if (!achados.length) onFechar();
  }, [achados, onFechar]);

  async function importar(lista: Achado[]) {
    setOcupado(true);
    try {
      const n = await api.importFinds(
        lista.map((a) => ({ key: a.key, name: escolhas[a.key]?.nome ?? a.name, exePath: escolhas[a.key]?.exe ?? a.exes[0]! })),
      );
      onAviso(n === 1 ? "1 jogo novo no Covil." : n ? `${n} jogos novos no Covil.` : "Esse já tava no Covil.", n === 0);
    } finally {
      setOcupado(false);
    }
  }

  async function recusar(a: Achado) {
    await api.rejectFinds([a.key]);
    onAviso(`Beleza, ${escolhas[a.key]?.nome ?? a.name} não aparece mais.`);
  }

  return (
    <Modal titulo="Achados novos" onFechar={onFechar} largo>
      <div className="achados">
        <p className="dica">
          Apareceram nas pastas que o Covil vigia, mas não tenho certeza que são jogos. Confere o nome e o executável e
          decide.
        </p>
        <div className="vr-lista">
          {achados.map((a) => {
            const e = escolhas[a.key] ?? { nome: a.name, exe: a.exes[0] ?? "" };
            const mudar = (m: Partial<typeof e>) => setEscolhas((x) => ({ ...x, [a.key]: { ...e, ...m } }));
            return (
              <div key={a.key} className="vr-linha achado-linha">
                <Icone exe={e.exe} nome={e.nome} />
                <div className="vr-nome">
                  <input value={e.nome} onChange={(ev) => mudar({ nome: ev.target.value })} aria-label="Nome do jogo" />
                  <small title={a.folder}>
                    {a.sizeBytes > 0 && <b>{formatarTamanho(a.sizeBytes)}</b>}
                    <b>{DE_ONDE[a.source]}</b>
                    <span className="vr-caminho">
                      <bdi>{a.folder}</bdi>
                    </span>
                  </small>
                </div>
                <select
                  value={e.exe}
                  onChange={(ev) => mudar({ exe: ev.target.value })}
                  title={e.exe}
                  aria-label="Executável"
                  disabled={a.exes.length < 2}
                >
                  {a.exes.map((exe) => (
                    <option key={exe} value={exe}>
                      {relativo(exe, a.folder)}
                    </option>
                  ))}
                </select>
                <Nota c={a} />
                <div className="achado-acoes">
                  <button className="btn primario" disabled={ocupado || !e.nome.trim()} onClick={() => void importar([a])}>
                    Pôr no Covil
                  </button>
                  <button className="btn" disabled={ocupado} onClick={() => void recusar(a)} title="Some daqui e não volta">
                    Não é jogo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="rodape">
          <span className="dica">"Não é jogo" vale também para o Escanear o PC.</span>
          <span className="espaco" />
          <button className="btn" onClick={onFechar}>
            Depois eu vejo
          </button>
          {achados.length > 1 && (
            <button className="btn primario" disabled={ocupado} onClick={() => void importar(achados)}>
              Pôr todos ({achados.length})
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
