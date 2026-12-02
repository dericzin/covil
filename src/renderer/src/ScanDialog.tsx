import { useState } from "react";
import type { ScanResult } from "../../shared/types.ts";
import { Modal } from "./Modal.tsx";

const api = window.launcher;

interface Linha {
  marcado: boolean;
  nome: string;
  exe: string;
}

interface Props {
  onFechar: () => void;
  onAdicionados: (n: number) => void;
}

function relativo(exe: string, pasta: string): string {
  return exe.startsWith(pasta) ? exe.slice(pasta.length).replace(/^[\\/]/, "") : exe;
}

export function ScanDialog({ onFechar, onAdicionados }: Props) {
  const [resultado, setResultado] = useState<ScanResult | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [adicionando, setAdicionando] = useState(false);

  async function escolherPasta() {
    const pasta = await api.pickFolder();
    if (!pasta) return;
    setCarregando(true);
    setResultado(null);
    try {
      const r = await api.scanFolder(pasta);
      setResultado(r);
      setLinhas(r.candidates.map((c) => ({ marcado: true, nome: c.suggestedName, exe: c.exes[0]! })));
    } finally {
      setCarregando(false);
    }
  }

  function mudar(i: number, parte: Partial<Linha>) {
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...parte } : l)));
  }

  const marcados = linhas.filter((l) => l.marcado && l.nome.trim());

  async function adicionar() {
    setAdicionando(true);
    try {
      const criados = await api.addGames(marcados.map((l) => ({ name: l.nome, exePath: l.exe })));
      onAdicionados(criados.length);
    } finally {
      setAdicionando(false);
    }
  }

  return (
    <Modal titulo="Escanear pasta" onFechar={onFechar} largo>
      <div className="escanear">
        <div className="escanear-topo">
          <p>
            Escolha a pasta onde ficam seus jogos (ex.: <code>D:\Jogos</code>). Cada subpasta vira um jogo;
            instaladores, desinstaladores e redistribuíveis são ignorados.
          </p>
          <button className="btn" onClick={() => void escolherPasta()} disabled={carregando}>
            {resultado ? "Escolher outra pasta" : "Escolher pasta"}
          </button>
        </div>

        {carregando && <p className="dica">Procurando executáveis…</p>}

        {resultado && !carregando && (
          <>
            <p className="dica">
              {resultado.root} ·{" "}
              {linhas.length === 0
                ? "nenhum jogo novo encontrado (os que já estão na biblioteca não aparecem)."
                : `${linhas.length} jogo(s) novo(s) encontrado(s). Confira o nome e o executável.`}
            </p>
            {linhas.length > 0 && (
              <div className="lista-escaneada">
                <label className="caixa todos">
                  <input
                    type="checkbox"
                    checked={linhas.every((l) => l.marcado)}
                    onChange={(e) => setLinhas((ls) => ls.map((l) => ({ ...l, marcado: e.target.checked })))}
                  />
                  Marcar todos
                </label>
                {resultado.candidates.map((c, i) => {
                  const l = linhas[i]!;
                  return (
                    <div key={c.folder} className={l.marcado ? "linha-escaneada" : "linha-escaneada desmarcada"}>
                      <input
                        type="checkbox"
                        aria-label={`Adicionar ${l.nome}`}
                        checked={l.marcado}
                        onChange={(e) => mudar(i, { marcado: e.target.checked })}
                      />
                      <input
                        className="nome"
                        value={l.nome}
                        onChange={(e) => mudar(i, { nome: e.target.value })}
                        aria-label="Nome do jogo"
                      />
                      <select value={l.exe} onChange={(e) => mudar(i, { exe: e.target.value })} title={l.exe}>
                        {c.exes.map((exe) => (
                          <option key={exe} value={exe}>
                            {relativo(exe, c.folder)}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className="rodape">
          <span className="espaco" />
          <button className="btn" onClick={onFechar}>
            Cancelar
          </button>
          <button
            className="btn primario"
            disabled={!marcados.length || adicionando}
            onClick={() => void adicionar()}
          >
            Adicionar {marcados.length || ""} {marcados.length === 1 ? "jogo" : "jogos"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
