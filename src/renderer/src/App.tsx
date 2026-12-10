import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Achado, Chegada, CoverBatchEvent, FaseDoJogo, Game } from "../../shared/types.ts";
import { textoDeChegada } from "../../shared/vigia-rules.ts";
import { FindsDialog } from "./FindsDialog.tsx";
import { nomeSugeridoParaExe } from "../../shared/scan-rules.ts";
import { version } from "../../../package.json";
import { GameCard, GameRow, type AcoesDoJogo } from "./GameCard.tsx";
import { EditDialog } from "./EditDialog.tsx";
import { RemoveDialog, UninstallDialog } from "./UninstallDialog.tsx";
import { ScanDialog } from "./ScanDialog.tsx";
import { FullScanPage } from "./FullScanPage.tsx";
import { Menu } from "./Menu.tsx";
import { UpdateNotice } from "./UpdateNotice.tsx";
import { SettingsDialog } from "./SettingsDialog.tsx";
import {
  IconeAtualizar,
  IconeBusca,
  IconeControle,
  IconeEngrenagem,
  IconeImagem,
  IconeRadar,
  IconePresente,
  IconeEstrela,
  IconeGrade,
  IconeLista,
  IconeMais,
  IconeOrdenar,
  IconePasta,
  IconeRaio,
  IconeRelogio,
  Arco,
  Logo,
} from "./Icones.tsx";

type Filtro = "todos" | "favoritos" | "recentes" | "rodando";
type Ordem = "nome" | "recentes" | "tempo" | "adicionados";
type Visao = "grade" | "lista";

const api = window.launcher;

const TITULOS: Record<Filtro, string> = {
  todos: "Todos os jogos",
  favoritos: "Favoritos",
  recentes: "Jogados recentemente",
  rodando: "Jogando agora",
};

const ORDENS: { valor: Ordem; rotulo: string }[] = [
  { valor: "nome", rotulo: "Nome (A–Z)" },
  { valor: "recentes", rotulo: "Jogados por último" },
  { valor: "tempo", rotulo: "Mais tempo de jogo" },
  { valor: "adicionados", rotulo: "Adicionados por último" },
];

const LETRAS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];

/** Letra do índice A–Z: a inicial sem acento, ou "#" para número e símbolo. */
function letraDe(nome: string): string {
  const c = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

/** Desinstala pelo desinstalador ou pela loja; sem nenhum, a pasta vai para a Lixeira. */
function temDesinstalador(g: Game): boolean {
  return !!g.uninstallerPath || !!g.launchVia;
}

function lerVisao(): Visao {
  return localStorage.getItem("visao") === "lista" ? "lista" : "grade";
}

interface MenuDeContexto {
  game: Game;
  x: number;
  y: number;
}

export function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [carregou, setCarregou] = useState(false);
  const [rodando, setRodando] = useState<string[]>([]);
  /** LoL: no cliente ou em partida. */
  const [fases, setFases] = useState<Record<string, FaseDoJogo>>({});
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ordem, setOrdem] = useState<Ordem>("nome");
  /** Letra escolhida no índice A–Z: mostra só os jogos dela. null: todos. */
  const [letra, setLetra] = useState<string | null>(null);
  const [visao, setVisao] = useState<Visao>(lerVisao);
  const [editando, setEditando] = useState<string | null>(null);
  const [desinstalando, setDesinstalando] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const guardado = useRef<Game | undefined>(undefined);
  const [escaneando, setEscaneando] = useState(false);
  const [tela, setTela] = useState<"biblioteca" | "varredura">("biblioteca");
  const [varredura, setVarredura] = useState({ varrendo: false, achados: 0 });
  const avisar = useCallback((texto: string, erro?: boolean) => setAviso({ texto, erro }), []);
  const [contexto, setContexto] = useState<MenuDeContexto | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const conteudo = useRef<HTMLElement>(null);
  const [configurando, setConfigurando] = useState(false);
  /** Jogos novos duvidosos (vigia). */
  const [achados, setAchados] = useState<Achado[]>([]);
  const [vendoAchados, setVendoAchados] = useState(false);
  /** Jogos que a vigia pôs sozinha: aviso com Desfazer. */
  const [chegada, setChegada] = useState<Chegada[] | null>(null);
  /** "Buscar capas para todos" em andamento. */
  const [lote, setLote] = useState<Extract<CoverBatchEvent, { type: "progress" }> | null>(null);

  const recarregar = useCallback(() => {
    void api.listGames().then((g) => {
      setGames(g);
      setCarregou(true);
    });
    void api.runningGames().then(setRodando);
    void api.gamePhases().then(setFases);
  }, []);

  useEffect(() => {
    recarregar();
    const a = api.onLibraryChanged(setGames);
    const b = api.onRunningChanged((ids, f) => {
      setRodando(ids);
      setFases(f);
    });
    return () => {
      a();
      b();
    };
  }, [recarregar]);

  useEffect(() => localStorage.setItem("visao", visao), [visao]);

  useEffect(() => {
    const a = api.onFindsChanged(setAchados);
    const b = api.onArrivals((novos) => setChegada((atual) => [...(atual ?? []), ...novos]));
    return () => {
      a();
      b();
    };
  }, []);

  // Achado que entrou por outro caminho (escaneando, à mão) sai da lista.
  useEffect(() => {
    void api.listFinds().then(setAchados);
  }, [games]);

  useEffect(() => {
    if (!chegada) return;
    const t = setTimeout(() => setChegada(null), 12000);
    return () => clearTimeout(t);
  }, [chegada]);

  async function desfazerChegada() {
    const lista = chegada ?? [];
    setChegada(null);
    for (const c of lista) await api.removeGame(c.id).catch(() => {});
    setAviso({ texto: lista.length === 1 ? `Tirei ${lista[0]!.name} do Covil.` : `Tirei os ${lista.length} do Covil.` });
  }

  useEffect(
    () =>
      api.onAutoCovers((nomes) => {
        setAviso({
          texto:
            nomes.length === 1
              ? `Achamos a capa de ${nomes[0]}.`
              : `Achamos a capa de ${nomes.length} jogos.`,
        });
      }),
    [],
  );

  useEffect(
    () =>
      api.onCoverBatchEvent((ev) => {
        if (ev.type === "progress") return setLote(ev);
        setLote(null);
        const achou =
          ev.found === 0 ? "Nenhuma capa nova" : ev.found === 1 ? "Capa nova em 1 jogo" : `Capas novas em ${ev.found} jogos`;
        const faltou = ev.missing.length
          ? ` Sem capa: ${ev.missing.slice(0, 3).join(", ")}${ev.missing.length > 3 ? ` e mais ${ev.missing.length - 3}` : ""}. Dá para buscar à mão em Editar.`
          : "";
        setAviso({ texto: `${ev.canceled ? "Parei. " : ""}${achou}.${faltou}`, erro: ev.found === 0 && !ev.canceled });
      }),
    [],
  );

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.erro ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  useEffect(() => {
    if (!contexto) return;
    const fechar = () => setContexto(null);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    window.addEventListener("click", fechar);
    window.addEventListener("keydown", tecla);
    window.addEventListener("blur", fechar);
    return () => {
      window.removeEventListener("click", fechar);
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("blur", fechar);
    };
  }, [contexto]);

  const contagem = useMemo(
    () => ({
      todos: games.length,
      favoritos: games.filter((g) => g.favorite).length,
      recentes: games.filter((g) => g.lastPlayedAt).length,
      rodando: rodando.length,
    }),
    [games, rodando],
  );

  const semLetra = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    let lista = games.filter((g) => !termo || g.name.toLowerCase().includes(termo));
    if (filtro === "favoritos") lista = lista.filter((g) => g.favorite);
    if (filtro === "recentes") lista = lista.filter((g) => g.lastPlayedAt);
    if (filtro === "rodando") lista = lista.filter((g) => rodando.includes(g.id));
    const porNome = (a: Game, b: Game) => a.name.localeCompare(b.name, "pt-BR");
    const ordemEfetiva: Ordem = filtro === "recentes" ? "recentes" : ordem;
    return [...lista].sort((a, b) => {
      if (ordemEfetiva === "recentes") {
        return (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") || porNome(a, b);
      }
      if (ordemEfetiva === "tempo") return b.playSeconds - a.playSeconds || porNome(a, b);
      if (ordemEfetiva === "adicionados") return b.addedAt.localeCompare(a.addedAt) || porNome(a, b);
      return porNome(a, b);
    });
  }, [games, rodando, busca, filtro, ordem]);

  // O índice filtra em vez de rolar: com poucos jogos tudo cabe na tela e rolar não mudaria nada.
  const letrasComJogo = useMemo(() => new Set(semLetra.map((g) => letraDe(g.name))), [semLetra]);
  // Letra que ficou sem jogo (busca, outro filtro) deixa de valer.
  const letraAtiva = letra && letrasComJogo.has(letra) ? letra : null;
  const visiveis = useMemo(
    () => (letraAtiva ? semLetra.filter((g) => letraDe(g.name) === letraAtiva) : semLetra),
    [semLetra, letraAtiva],
  );

  // Trocar de seção na barra lateral volta a mostrar todas as letras.
  useEffect(() => setLetra(null), [filtro]);

  function escolherLetra(l: string) {
    setLetra((atual) => (atual === l ? null : l));
    conteudo.current?.scrollTo({ top: 0 });
  }

  const adicionarManual = useCallback(async () => {
    const exe = await api.pickExe();
    if (!exe) return;
    const criados = await api.addGames([{ name: nomeSugeridoParaExe(exe), exePath: exe }]);
    if (!criados.length) {
      setAviso({ texto: "Esse jogo já tá no Covil.", erro: true });
      return;
    }
    setEditando(criados[0]!.id);
  }, []);

  const semCapa = useMemo(() => games.filter((g) => !g.cover).length, [games]);

  function buscarCapasParaTodos() {
    if (semCapa === 0) return setAviso({ texto: "Todo jogo já tem capa." });
    setLote({ type: "progress", done: 0, total: semCapa, name: "", found: 0 });
    void api.startCoverBatch();
  }

  const jogar = useCallback(async (g: Game) => {
    const r = await api.launch(g.id);
    if (r.ok) setAviso({ texto: `Bora jogar! Abrindo ${g.name}…` });
    else setAviso({ texto: r.error, erro: true });
  }, []);

  function acoes(g: Game): AcoesDoJogo {
    return {
      onJogar: () => void jogar(g),
      onEditar: () => setEditando(g.id),
      onFavoritar: () => void api.updateGame(g.id, { favorite: !g.favorite }),
      onMenu: (x, y) => setContexto({ game: g, x, y }),
    };
  }

  const jogoEditado = editando ? games.find((g) => g.id === editando) : undefined;
  // O diálogo de desinstalar guarda o jogo: ele some da lista antes do diálogo fechar.
  const jogoDesinstalado = desinstalando ? (games.find((g) => g.id === desinstalando) ?? guardado.current) : undefined;
  if (jogoDesinstalado) guardado.current = jogoDesinstalado;
  const jogoRemovido = removendo ? games.find((g) => g.id === removendo) : undefined;

  const itensDoMenu: { filtro: Filtro; rotulo: string; icone: React.ReactNode }[] = [
    { filtro: "todos", rotulo: "Biblioteca", icone: <IconeControle /> },
    { filtro: "favoritos", rotulo: "Favoritos", icone: <IconeEstrela /> },
    { filtro: "recentes", rotulo: "Recentes", icone: <IconeRelogio /> },
    { filtro: "rodando", rotulo: "Jogando agora", icone: <IconeRaio /> },
  ];

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <Logo tamanho={48} />
          <span>Covil</span>
        </div>
        <nav className="lateral-nav">
          {itensDoMenu.map((item) => (
            <button
              key={item.filtro}
              className={tela === "biblioteca" && filtro === item.filtro ? "nav-item ativo" : "nav-item"}
              aria-current={tela === "biblioteca" && filtro === item.filtro ? "page" : undefined}
              onClick={() => {
                setFiltro(item.filtro);
                setTela("biblioteca");
              }}
            >
              {item.icone}
              <span>{item.rotulo}</span>
              {contagem[item.filtro] > 0 && item.filtro !== "todos" && (
                <em className={item.filtro === "rodando" ? "nav-contador ciano-forte" : "nav-contador"}>
                  {contagem[item.filtro]}
                </em>
              )}
            </button>
          ))}
          <hr />
          <button className="nav-item" onClick={() => void adicionarManual()}>
            <IconeMais />
            <span>Adicionar jogo</span>
          </button>
          <button className="nav-item" onClick={() => setEscaneando(true)}>
            <IconePasta />
            <span>Escanear pasta</span>
          </button>
          <button
            className={tela === "varredura" ? "nav-item ativo" : "nav-item"}
            aria-current={tela === "varredura" ? "page" : undefined}
            onClick={() => setTela("varredura")}
          >
            <IconeRadar />
            <span>Escanear o PC</span>
            {(varredura.varrendo || varredura.achados > 0) && (
              <em className={varredura.varrendo ? "nav-contador ciano pulsando" : "nav-contador"}>
                {varredura.achados}
              </em>
            )}
          </button>
          {achados.length > 0 && (
            <button className="nav-item" onClick={() => setVendoAchados(true)} title="Jogos novos que não entraram sozinhos">
              <IconePresente />
              <span>Achados novos</span>
              <em className="nav-contador ambar">{achados.length}</em>
            </button>
          )}
          <button className="nav-item" onClick={() => setConfigurando(true)}>
            <IconeEngrenagem />
            <span>Configurações</span>
          </button>
        </nav>
        <UpdateNotice />
        <footer className="lateral-rodape">Versão {version}</footer>
      </aside>

      <div className="principal">
        <FullScanPage visivel={tela === "varredura"} onAviso={avisar} onStatus={setVarredura} />
        {tela === "biblioteca" && (
        <>
        <header className="topo">
          <label className="busca">
            <IconeBusca />
            <input
              type="search"
              placeholder="Buscar no Covil"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <Menu
            rotulo="Mostrar"
            valor={filtro}
            ativo={filtro !== "todos"}
            opcoes={(Object.keys(TITULOS) as Filtro[]).map((f) => ({ valor: f, rotulo: TITULOS[f] }))}
            onEscolher={setFiltro}
          />
          <Menu rotulo="Ordenar" valor={ordem} ativo={ordem !== "nome"} opcoes={ORDENS} onEscolher={setOrdem} />
        </header>

        <div className="titulo">
          <h1>{TITULOS[filtro]}</h1>
          {letraAtiva && (
            <button className="chip chip-letra" title="Mostrar todas as letras" onClick={() => setLetra(null)}>
              {letraAtiva} ✕
            </button>
          )}
          <span className="chip">{visiveis.length}</span>
          <button className="pilula" onClick={() => void adicionarManual()}>
            Adicionar jogo
          </button>
          <div className="titulo-ferramentas">
            <button
              className={visao === "lista" ? "icone-botao ligado" : "icone-botao"}
              title="Lista"
              aria-label="Ver em lista"
              onClick={() => setVisao("lista")}
            >
              <IconeLista />
            </button>
            <button
              className={visao === "grade" ? "icone-botao ligado" : "icone-botao"}
              title="Grade"
              aria-label="Ver em grade"
              onClick={() => setVisao("grade")}
            >
              <IconeGrade />
            </button>
            <button
              className="icone-botao"
              title="Ordenar: alternar entre nome e jogados por último"
              aria-label="Alternar ordenação"
              onClick={() => setOrdem((o) => (o === "nome" ? "recentes" : "nome"))}
            >
              <IconeOrdenar />
            </button>
            <button
              className={lote ? "icone-botao ligado" : "icone-botao"}
              title={semCapa ? `Buscar capas para todos (${semCapa} sem capa)` : "Todo jogo já tem capa"}
              aria-label="Buscar capas para todos"
              disabled={!!lote}
              onClick={buscarCapasParaTodos}
            >
              <IconeImagem />
            </button>
            <button className="icone-botao" title="Escanear pasta" aria-label="Escanear pasta" onClick={() => setEscaneando(true)}>
              <IconePasta />
            </button>
            <button className="icone-botao" title="Atualizar" aria-label="Atualizar" onClick={recarregar}>
              <IconeAtualizar />
            </button>
          </div>
        </div>

        {games.length > 0 && (
          <nav className="indice" aria-label="Índice alfabético">
            {LETRAS.map((l) => {
              const tem = letrasComJogo.has(l);
              const ativa = l === letraAtiva;
              return (
                <button
                  key={l}
                  disabled={!tem}
                  className={ativa ? "ativa" : undefined}
                  aria-pressed={ativa}
                  title={!tem ? `Nenhum jogo com ${l}` : ativa ? "Mostrar todas as letras" : `Só os jogos com ${l}`}
                  onClick={() => escolherLetra(l)}
                >
                  {l}
                </button>
              );
            })}
          </nav>
        )}

        <main className="conteudo" ref={conteudo}>
          {!carregou ? (
            <div className="carregando" role="status">
              <Arco largura={72} respirando />
              <span>Abrindo o Covil…</span>
            </div>
          ) : games.length === 0 ? (
            <div className="vazio">
              <Arco largura={96} />
              <h2>Seu Covil tá vazio</h2>
              <p>Bora encher: escaneia o PC, aponta uma pasta de jogos ou adiciona um .exe na mão.</p>
              <div className="vazio-acoes">
                <button className="btn" onClick={() => setTela("varredura")}>
                  Escanear o PC
                </button>
                <button className="btn" onClick={() => setEscaneando(true)}>
                  Escanear pasta
                </button>
                <button className="pilula" onClick={() => void adicionarManual()}>
                  Adicionar jogo
                </button>
              </div>
            </div>
          ) : visiveis.length === 0 ? (
            <div className="vazio vazio-pequeno">
              <Arco largura={56} apagado />
              <p>
                {busca
                  ? `Nada de “${busca}” por aqui.`
                  : filtro === "rodando"
                    ? "Nenhum jogo aberto. Bora jogar?"
                    : filtro === "favoritos"
                      ? "Sem favoritos ainda. Clica na estrela de um jogo."
                      : filtro === "recentes"
                        ? "Nada jogado ainda. Escolhe um e bora."
                        : "Nada por aqui ainda."}
              </p>
            </div>
          ) : (
            <div className={visao === "grade" ? "grade" : "lista"}>
              {visiveis.map((g) => {
                const Comp = visao === "grade" ? GameCard : GameRow;
                return (
                  <div key={g.id} className="item">
                    <Comp game={g} rodando={rodando.includes(g.id)} fase={fases[g.id]} {...acoes(g)} />
                  </div>
                );
              })}
            </div>
          )}
        </main>
        </>
        )}
      </div>

      {contexto && (
        <ul className="contexto" style={{ left: contexto.x, top: contexto.y }} role="menu">
          <li>
            <button
              role="menuitem"
              disabled={rodando.includes(contexto.game.id)}
              onClick={() => void jogar(contexto.game)}
            >
              Jogar
            </button>
          </li>
          <li>
            <button role="menuitem" onClick={() => setEditando(contexto.game.id)}>
              Editar
            </button>
          </li>
          <li>
            <button
              role="menuitem"
              onClick={() => void api.updateGame(contexto.game.id, { favorite: !contexto.game.favorite })}
            >
              {contexto.game.favorite ? "Tirar dos favoritos" : "Favoritar"}
            </button>
          </li>
          <li>
            <button role="menuitem" onClick={() => void api.openFolder(contexto.game.id)}>
              Abrir pasta do jogo
            </button>
          </li>
          <li role="separator">
            <hr />
          </li>
          <li>
            <button
              role="menuitem"
              className="perigo"
              disabled={rodando.includes(contexto.game.id)}
              title={
                !temDesinstalador(contexto.game)
                  ? "Sem desinstalador: manda a pasta do jogo para a Lixeira"
                  : "Roda o desinstalador do jogo e apaga os arquivos do PC"
              }
              onClick={() => setDesinstalando(contexto.game.id)}
            >
              Desinstalar…
              {rodando.includes(contexto.game.id) ? (
                <small>Fecha o jogo antes</small>
              ) : !temDesinstalador(contexto.game) ? (
                <small>Manda a pasta para a Lixeira</small>
              ) : null}
            </button>
          </li>
          <li>
            <button
              role="menuitem"
              title="Só tira da lista do Covil; os arquivos ficam no PC"
              onClick={() => setRemovendo(contexto.game.id)}
            >
              Remover da biblioteca…
              <small>Os arquivos ficam no PC</small>
            </button>
          </li>
        </ul>
      )}

      {jogoEditado && !jogoDesinstalado && !jogoRemovido && (
        <EditDialog
          game={jogoEditado}
          rodando={rodando.includes(jogoEditado.id)}
          onFechar={() => setEditando(null)}
          onRemover={() => setRemovendo(jogoEditado.id)}
          onDesinstalar={() => setDesinstalando(jogoEditado.id)}
          onConfigurar={() => {
            setEditando(null);
            setConfigurando(true);
          }}
        />
      )}
      {jogoDesinstalado && (
        <UninstallDialog
          game={jogoDesinstalado}
          onAviso={avisar}
          onFechar={() => {
            setDesinstalando(null);
            setEditando(null);
          }}
          onEditar={() => {
            setDesinstalando(null);
            setEditando(jogoDesinstalado.id);
          }}
        />
      )}
      {jogoRemovido && (
        <RemoveDialog
          game={jogoRemovido}
          onFechar={() => setRemovendo(null)}
          onRemovido={() => {
            setRemovendo(null);
            setEditando(null);
            setAviso({ texto: `${jogoRemovido.name} saiu do Covil. Os arquivos continuam no PC.` });
          }}
          onDesinstalar={() => {
            setRemovendo(null);
            setDesinstalando(jogoRemovido.id);
          }}
        />
      )}
      {escaneando && (
        <ScanDialog
          onFechar={() => setEscaneando(false)}
          onAdicionados={(n) => {
            setEscaneando(false);
            setAviso({ texto: n === 1 ? "1 jogo novo no Covil." : `${n} jogos novos no Covil.` });
          }}
        />
      )}
      {configurando && (
        <SettingsDialog
          onFechar={() => setConfigurando(false)}
          onAviso={avisar}
          semCapa={semCapa}
          buscandoCapas={!!lote}
          onBuscarCapas={() => {
            setConfigurando(false);
            buscarCapasParaTodos();
          }}
        />
      )}
      {lote && (
        <div className="lote-capas" role="status">
          <div className="lote-capas-texto">
            <strong>Buscando capas… {Math.min(lote.done + 1, lote.total)} de {lote.total}</strong>
            <span>{lote.name || "Começando"}</span>
          </div>
          <div className="atualizacao-barra" aria-label={`${lote.done} de ${lote.total}`}>
            <span style={{ width: `${lote.total ? (lote.done / lote.total) * 100 : 0}%` }} />
          </div>
          <div className="lote-capas-rodape">
            <small>{lote.found === 1 ? "1 capa nova" : `${lote.found} capas novas`}</small>
            <button type="button" className="btn" onClick={() => void api.cancelCoverBatch()}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {vendoAchados && achados.length > 0 && (
        <FindsDialog achados={achados} onFechar={() => setVendoAchados(false)} onAviso={avisar} />
      )}
      {chegada && chegada.length > 0 && (
        <div className="aviso chegada" role="status">
          <span>{textoDeChegada(chegada.map((c) => c.name))}</span>
          <button className="btn link" onClick={() => void desfazerChegada()}>
            Desfazer
          </button>
          <button className="fechar" aria-label="Fechar aviso" onClick={() => setChegada(null)}>
            ×
          </button>
        </div>
      )}
      {aviso && !chegada && (
        <div className={aviso.erro ? "aviso erro" : "aviso"} role="status">
          {aviso.texto}
        </div>
      )}
    </div>
  );
}
