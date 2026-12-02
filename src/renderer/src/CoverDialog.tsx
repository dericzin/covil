import { useCallback, useEffect, useState } from "react";
import type { CoverOption, CoverSource, Game } from "../../shared/types.ts";
import { Arco, IconeBusca } from "./Icones.tsx";
import { Modal } from "./Modal.tsx";

const api = window.launcher;

const FONTES: Record<CoverSource, string> = {
  "steam-local": "No PC · Steam",
  pasta: "Na pasta do jogo",
  steamgriddb: "SteamGridDB",
  steam: "Steam",
};

interface Props {
  game: Game;
  onFechar: () => void;
  onConfigurar: () => void;
}

/** Grade de capas achadas pelo nome do jogo: o usuário escolhe uma. */
export function CoverDialog({ game, onFechar, onConfigurar }: Props) {
  const [termo, setTermo] = useState("");
  const [opcoes, setOpcoes] = useState<CoverOption[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [buscando, setBuscando] = useState(true);
  const [aplicando, setAplicando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [temChave, setTemChave] = useState(true);

  const buscar = useCallback(
    async (consulta?: string) => {
      setBuscando(true);
      setErro(null);
      try {
        const r = await api.searchCovers(game.id, consulta);
        setTermo(r.query);
        setOpcoes(r.options);
        setAvisos(r.warnings);
      } catch {
        setAvisos(["Deu ruim na busca. Tenta de novo."]);
      } finally {
        setBuscando(false);
      }
    },
    [game.id],
  );

  useEffect(() => {
    void buscar();
    void api.getSettings().then((s) => setTemChave(s.steamGridDbKey));
  }, [buscar]);

  async function escolher(o: CoverOption) {
    setAplicando(o.id);
    setErro(null);
    const r = await api.applyCover(game.id, o.id);
    setAplicando(null);
    if (r.ok) onFechar();
    else setErro(r.error);
  }

  return (
    <Modal titulo={`Capa de ${game.name}`} onFechar={onFechar} largo>
      <div className="capas">
        <form
          className="capas-busca"
          onSubmit={(e) => {
            e.preventDefault();
            void buscar(termo);
          }}
        >
          <label className="busca">
            <IconeBusca />
            <input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Nome do jogo"
              aria-label="Nome do jogo para buscar a capa"
              spellCheck={false}
            />
          </label>
          <button type="submit" className="btn" disabled={buscando || !termo.trim()}>
            Buscar
          </button>
        </form>

        {(avisos.length > 0 || erro) && (
          <div className="capas-avisos">
            {erro && <p className="erro">{erro}</p>}
            {avisos.map((a) => (
              <p key={a}>{a}</p>
            ))}
          </div>
        )}

        {buscando ? (
          <div className="carregando capas-vazio" role="status">
            <Arco largura={56} respirando />
            <span>Caçando capas…</span>
          </div>
        ) : opcoes.length === 0 ? (
          <div className="vazio vazio-pequeno capas-vazio">
            <Arco largura={56} apagado />
            <p>Nada de capa para “{termo}”. Tenta o nome em inglês ou mais curto.</p>
          </div>
        ) : (
          <div className="capas-grade">
            {opcoes.map((o) => (
              <button
                key={o.id}
                type="button"
                className={aplicando === o.id ? "capa-opcao aplicando" : "capa-opcao"}
                disabled={!!aplicando}
                title={`${o.title} · ${FONTES[o.source]}`}
                onClick={() => void escolher(o)}
              >
                <img src={o.preview} alt={o.title} loading="lazy" draggable={false} />
                <span className={`capa-fonte fonte-${o.source}`}>{FONTES[o.source]}</span>
                {o.source === "steam" && <span className="capa-titulo">{o.title}</span>}
              </button>
            ))}
          </div>
        )}

        <div className="rodape capas-rodape">
          {!temChave ? (
            <small className="dica">
              Com uma chave da SteamGridDB aparecem mais opções, inclusive de jogos que não estão na Steam.{" "}
              <button type="button" className="btn link" onClick={onConfigurar}>
                Colocar chave
              </button>
            </small>
          ) : (
            <small className="dica">Clica numa capa para usar. Ela fica salva no PC.</small>
          )}
          <span className="espaco" />
          <button type="button" className="btn" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  );
}
