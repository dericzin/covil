import { useEffect, useState } from "react";
import { LINK_CHAVE_STEAMGRIDDB } from "../../shared/cover-rules.ts";
import type { StartupState, VigiaState } from "../../shared/types.ts";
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
  const [detectar, setDetectar] = useState(true);
  const [soPartida, setSoPartida] = useState(true);
  const [bandeja, setBandeja] = useState(false);
  const [chave, setChave] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    void api.getSettings().then((s) => {
      setTemChave(s.steamGridDbKey);
      setCapaSozinha(s.autoCover);
      setDetectar(s.detectOutside);
      setSoPartida(s.onlyMatchTime);
      setBandeja(s.minimizeToTray);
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

        <section>
          <h3>Tempo de jogo</h3>
          <label className="config-linha caixa">
            <div>
              <strong>Contar jogo aberto fora do Covil</strong>
              <small>
                Jogo da biblioteca aberto pela Steam, por atalho ou pelo launcher da loja também conta, desde a hora em
                que abriu.
              </small>
            </div>
            <input
              type="checkbox"
              checked={detectar}
              onChange={(e) => {
                setDetectar(e.target.checked);
                void api.setDetectOutside(e.target.checked);
              }}
            />
          </label>
          <label className="config-linha caixa">
            <div>
              <strong>League of Legends: contar só a partida</strong>
              <small>
                O tempo no cliente (lobby, fila, seleção de campeão) não conta. Cada partida conta desde a tela de
                carregamento. Vale a partir da próxima vez que o jogo abrir.
              </small>
            </div>
            <input
              type="checkbox"
              checked={soPartida}
              onChange={(e) => {
                setSoPartida(e.target.checked);
                void api.setOnlyMatchTime(e.target.checked);
              }}
            />
          </label>
        </section>

        <JogosNovos onAviso={onAviso} />

        <section>
          <h3>Janela</h3>
          <label className="config-linha caixa">
            <div>
              <strong>Minimizar para a setinha</strong>
              <small>
                Ao minimizar, o Covil sai da barra de tarefas e fica nos ícones ao lado do relógio. Clica no ícone para
                abrir de novo. O X continua fechando.
              </small>
            </div>
            <input
              type="checkbox"
              checked={bandeja}
              onChange={(e) => {
                setBandeja(e.target.checked);
                void api.setMinimizeToTray(e.target.checked);
              }}
            />
          </label>
        </section>

        <Inicializacao onAviso={onAviso} bandeja={bandeja} />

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

function haQuanto(iso: string | null): string {
  if (!iso) return "ainda não conferiu";
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return min < 1 ? "conferiu agora há pouco" : min < 60 ? `conferiu há ${min} min` : `conferiu há ${Math.floor(min / 60)} h`;
}

/** Jogos novos: vigia das pastas de jogos e das lojas. */
function JogosNovos({ onAviso }: { onAviso: (texto: string, erro?: boolean) => void }) {
  const [estado, setEstado] = useState<VigiaState | null>(null);

  useEffect(() => {
    void api.getWatch().then(setEstado);
    return api.onWatchState(setEstado);
  }, []);

  async function adicionar(pasta?: string) {
    const p = pasta ?? (await api.pickFolder());
    if (!p) return;
    setEstado(await api.addWatchFolder(p));
  }

  async function conferir() {
    setEstado((e) => (e ? { ...e, conferindo: true } : e));
    await api.checkWatchNow();
    setEstado(await api.getWatch());
    onAviso("Conferido. O que for novo aparece sozinho.");
  }

  if (!estado) return null;
  const lojas = (["steam", "epic", "riot"] as const).filter((l) => estado.lojas[l]);
  const nomesDasLojas = { steam: "Steam", epic: "Epic Games", riot: "Riot" };

  return (
    <section>
      <h3>Jogos novos</h3>
      <div className="config-linha">
        <div>
          <strong id="vigia-ligada">Pôr jogos novos no Covil sozinho</strong>
          <small>
            {estado.ligada
              ? "Jogo que terminar de instalar entra sozinho, com capa. Na dúvida, vai para Achados novos."
              : "Desligado: jogo novo só entra escaneando ou adicionando na mão."}
          </small>
        </div>
        <Interruptor
          rotulo="vigia-ligada"
          ligado={estado.ligada}
          desabilitado={false}
          onMudar={(v) => void api.setWatchOn(v).then(setEstado)}
        />
      </div>
      <div className={`config-vigia${estado.ligada ? "" : " apagada"}`}>
        <p className="dica">
          {lojas.length
            ? `De olho na ${lojas.map((l) => nomesDasLojas[l]).join(", ").replace(/, ([^,]*)$/, " e $1")} e nestas pastas:`
            : "Nenhuma loja achada neste PC. De olho nestas pastas:"}
        </p>
        <ul className="vigia-pastas">
          {estado.pastas.length === 0 && <li className="dica">Nenhuma pasta ainda. Adiciona a pasta onde você instala jogos.</li>}
          {estado.pastas.map((p) => (
            <li key={p}>
              <span title={p}>{p}</span>
              <button type="button" className="btn" onClick={() => void api.removeWatchFolder(p).then(setEstado)}>
                Tirar
              </button>
            </li>
          ))}
          {estado.sugeridas.map((p) => (
            <li key={p} className="sugerida">
              <span title={p}>
                {p} <small>tem jogos seus aqui</small>
              </span>
              <button type="button" className="btn" onClick={() => void adicionar(p)}>
                Vigiar
              </button>
            </li>
          ))}
        </ul>
        <div className="vigia-acoes">
          <button type="button" className="btn" onClick={() => void adicionar()}>
            Adicionar pasta…
          </button>
          <span className="espaco" />
          <small className="dica">{estado.conferindo ? "Conferindo…" : haQuanto(estado.ultima)}</small>
          <button type="button" className="btn" disabled={!estado.ligada || estado.conferindo} onClick={() => void conferir()}>
            Conferir agora
          </button>
        </div>
      </div>
    </section>
  );
}

/** "Abrir o Covil quando o Windows iniciar": o estado vem sempre do registro do Windows. */
function Inicializacao({ onAviso, bandeja }: { onAviso: (texto: string, erro?: boolean) => void; bandeja: boolean }) {
  const [estado, setEstado] = useState<StartupState | null>(null);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    void api.getStartup().then(setEstado);
  }, []);

  async function gravar(ligado: boolean, minimizado: boolean) {
    setGravando(true);
    try {
      const novo = await api.setStartup(ligado, minimizado);
      setEstado(novo);
      if (novo.ligado !== ligado || (ligado && novo.minimizado !== minimizado)) {
        onAviso("O Windows não aceitou a mudança. Tenta de novo.", true);
      }
    } finally {
      setGravando(false);
    }
  }

  const disponivel = !!estado?.disponivel;
  const ligado = !!estado?.ligado;
  // Desligado, "Começar minimizado" mostra o padrão de quando ligar: minimizado.
  const minimizado = ligado ? !!estado?.minimizado : true;

  let detalhe: string;
  if (!estado) detalhe = "Conferindo…";
  else if (!disponivel) detalhe = "Só funciona no Covil instalado. No modo de desenvolvimento ficaria apontando para o Electron de teste.";
  else if (estado.desativadoNoWindows) detalhe = "Foi desativado no Gerenciador de Tarefas. Liga aqui para voltar.";
  else if (estado.outroCaminho && !ligado) detalhe = "Tem um atalho de outra instalação do Covil. Liga aqui para apontar para esta.";
  else detalhe = ligado ? "O Covil abre sozinho quando você entra no Windows." : "Fica fechado até você abrir.";

  return (
    <section>
      <h3>Inicialização</h3>
      <div className="config-linha">
        <div>
          <strong id="ini-ligado">Abrir o Covil quando o Windows iniciar</strong>
          <small>{detalhe}</small>
        </div>
        <Interruptor
          rotulo="ini-ligado"
          ligado={ligado}
          desabilitado={!disponivel || gravando}
          onMudar={(v) => void gravar(v, minimizado)}
        />
      </div>
      <div className={`config-linha dependente${ligado ? "" : " apagada"}`}>
        <div>
          <strong id="ini-minimizado">Começar minimizado</strong>
          <small>Abre {bandeja ? "na setinha" : "na barra de tarefas"}, sem roubar a tela.</small>
        </div>
        <Interruptor
          rotulo="ini-minimizado"
          ligado={minimizado}
          desabilitado={!disponivel || !ligado || gravando}
          onMudar={(v) => void gravar(true, v)}
        />
      </div>
    </section>
  );
}

function Interruptor(props: { rotulo: string; ligado: boolean; desabilitado: boolean; onMudar: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.ligado}
      aria-labelledby={props.rotulo}
      className={`interruptor${props.ligado ? " ligado" : ""}`}
      disabled={props.desabilitado}
      onClick={() => props.onMudar(!props.ligado)}
    >
      <span />
    </button>
  );
}
