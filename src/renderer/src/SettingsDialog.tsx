import { useEffect, useState } from "react";
import { LINK_CHAVE_STEAMGRIDDB } from "../../shared/cover-rules.ts";
import { Modal } from "./Modal.tsx";

const api = window.launcher;

interface Props {
  onFechar: () => void;
  onAviso: (texto: string, erro?: boolean) => void;
  /** Jogos sem capa, para o botão de buscar todas. */
  semCapa: number;
  buscandoCapas: boolean;
  onBuscarCapas: () => void;
}

export function SettingsDialog({ onFechar, onAviso, semCapa, buscandoCapas, onBuscarCapas }: Props) {
  const [temChave, setTemChave] = useState(false);
  const [capaSozinha, setCapaSozinha] = useState(true);
  const [chave, setChave] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void api.getSettings().then((s) => {
      setTemChave(s.steamGridDbKey);
      setCapaSozinha(s.autoCover);
    });
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro(null);
    try {
      const r = await api.setSteamGridDbKey(chave);
      if (!r.ok) return setErro(r.error);
      setTemChave(true);
      setChave("");
      onAviso("Chave da SteamGridDB salva. Mais capas na área!");
    } finally {
      setSalvando(false);
    }
  }

  async function apagar() {
    await api.setSteamGridDbKey("");
    setTemChave(false);
    onAviso("Chave da SteamGridDB apagada deste PC.");
  }

  return (
    <Modal titulo="Configurações" onFechar={onFechar} estreito>
      <div className="config">
        <section>
          <h3>Capas</h3>
          <p className="dica">
            O Covil procura primeiro no PC (arte que a Steam já baixou e imagens na pasta do jogo) e depois na loja da
            Steam, sem precisar de nada. A SteamGridDB é opcional: tem capas de quase tudo, inclusive de jogos fora da
            Steam, mas pede uma chave grátis.
          </p>
          <label className="config-linha caixa">
            <div>
              <strong>Buscar capa sozinho ao adicionar</strong>
              <small>Jogo novo ganha capa na hora, mas só quando o nome bate certinho. Na dúvida, fica para você escolher.</small>
            </div>
            <input
              type="checkbox"
              checked={capaSozinha}
              onChange={(e) => {
                setCapaSozinha(e.target.checked);
                void api.setAutoCover(e.target.checked);
              }}
            />
          </label>
          <div className="config-linha">
            <div>
              <strong>Buscar capas para todos</strong>
              <small>
                {semCapa === 0
                  ? "Todo jogo já tem capa."
                  : `${semCapa === 1 ? "1 jogo" : `${semCapa} jogos`} sem capa. Pega a melhor de cada um; dá para trocar depois.`}
              </small>
            </div>
            <button type="button" className="btn primario" disabled={semCapa === 0 || buscandoCapas} onClick={onBuscarCapas}>
              {buscandoCapas ? "Buscando…" : "Buscar"}
            </button>
          </div>
        </section>

        <section>
          <h3>Chave da SteamGridDB</h3>
          {temChave ? (
            <div className="config-linha">
              <div>
                <strong className="ok">Chave salva</strong>
                <small>Fica só neste PC, cifrada pelo Windows.</small>
              </div>
              <button type="button" className="btn" onClick={() => void apagar()}>
                Apagar chave
              </button>
            </div>
          ) : (
            <ol className="config-passos">
              <li>
                Entra (ou cria conta) na SteamGridDB e gera a chave em{" "}
                <button type="button" className="btn link" onClick={() => void api.openExternal(LINK_CHAVE_STEAMGRIDDB)}>
                  steamgriddb.com/profile/preferences/api
                </button>
                .
              </li>
              <li>Copia a chave e cola aqui embaixo.</li>
            </ol>
          )}
          <form className="com-botao" onSubmit={salvar}>
            <input
              className="config-chave"
              type="password"
              value={chave}
              onChange={(e) => setChave(e.target.value)}
              placeholder={temChave ? "Colar outra chave" : "Cola a chave aqui"}
              aria-label="Chave da SteamGridDB"
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" className="btn" disabled={salvando || !chave.trim()}>
              {salvando ? "Conferindo…" : "Salvar"}
            </button>
          </form>
          {erro && <p className="erro">{erro}</p>}
        </section>

        <div className="rodape">
          <span className="espaco" />
          <button type="button" className="btn" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  );
}
