import { useCallback, useEffect, useMemo, useState } from "react";
import type { Game } from "../../shared/types.ts";
import { nomeSugeridoParaExe } from "../../shared/scan-rules.ts";
import { GameCard } from "./GameCard.tsx";
import { EditDialog } from "./EditDialog.tsx";
import { ScanDialog } from "./ScanDialog.tsx";

type Filtro = "todos" | "favoritos" | "recentes";
type Ordem = "nome" | "recentes" | "tempo";

const api = window.launcher;

export function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [rodando, setRodando] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ordem, setOrdem] = useState<Ordem>("nome");
  const [editando, setEditando] = useState<string | null>(null);
  const [escaneando, setEscaneando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  useEffect(() => {
    void api.listGames().then(setGames);
    void api.runningGames().then(setRodando);
    const a = api.onLibraryChanged(setGames);
    const b = api.onRunningChanged(setRodando);
    return () => {
      a();
      b();
    };
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.erro ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    let lista = games.filter((g) => !termo || g.name.toLowerCase().includes(termo));
    if (filtro === "favoritos") lista = lista.filter((g) => g.favorite);
    if (filtro === "recentes") lista = lista.filter((g) => g.lastPlayedAt);
    const porNome = (a: Game, b: Game) => a.name.localeCompare(b.name, "pt-BR");
    const ordemEfetiva: Ordem = filtro === "recentes" ? "recentes" : ordem;
    return [...lista].sort((a, b) => {
      if (ordemEfetiva === "recentes") {
        return (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") || porNome(a, b);
      }
      if (ordemEfetiva === "tempo") return b.playSeconds - a.playSeconds || porNome(a, b);
      return porNome(a, b);
    });
  }, [games, busca, filtro, ordem]);

  const adicionarManual = useCallback(async () => {
    const exe = await api.pickExe();
    if (!exe) return;
    const criados = await api.addGames([{ name: nomeSugeridoParaExe(exe), exePath: exe }]);
    if (!criados.length) {
      setAviso({ texto: "Esse executável já está na biblioteca.", erro: true });
      return;
    }
    setEditando(criados[0]!.id);
  }, []);

  const jogar = useCallback(async (g: Game) => {
    const r = await api.launch(g.id);
    if (r.ok) setAviso({ texto: `Abrindo ${g.name}…` });
    else setAviso({ texto: r.error, erro: true });
  }, []);

  const jogoEditado = editando ? games.find((g) => g.id === editando) : undefined;

  return (
    <div className="app">
      <header className="topo">
        <h1>Biblioteca</h1>
        <input
          className="busca"
          type="search"
          placeholder="Buscar jogo…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <div className="acoes">
          <button className="btn" onClick={() => setEscaneando(true)}>
            Escanear pasta
          </button>
          <button className="btn primario" onClick={() => void adicionarManual()}>
            + Adicionar jogo
          </button>
        </div>
      </header>

      <nav className="barra">
        <div className="abas" role="tablist">
          {(
            [
              ["todos", `Todos (${games.length})`],
              ["favoritos", `Favoritos (${games.filter((g) => g.favorite).length})`],
              ["recentes", "Recentes"],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              role="tab"
              aria-selected={filtro === valor}
              className={filtro === valor ? "aba ativa" : "aba"}
              onClick={() => setFiltro(valor)}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {rodando.length > 0 && (
          <span className="rodando-agora">
            ● Rodando: {rodando.map((id) => games.find((g) => g.id === id)?.name).join(", ")}
          </span>
        )}
        {filtro !== "recentes" && (
          <label className="ordem">
            Ordenar por
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
              <option value="nome">Nome</option>
              <option value="recentes">Jogados por último</option>
              <option value="tempo">Tempo de jogo</option>
            </select>
          </label>
        )}
      </nav>

      <main className="conteudo">
        {games.length === 0 ? (
          <div className="vazio">
            <h2>Sua biblioteca está vazia</h2>
            <p>Adicione um jogo apontando o executável, ou escaneie a pasta onde seus jogos estão.</p>
            <div className="acoes">
              <button className="btn" onClick={() => setEscaneando(true)}>
                Escanear pasta
              </button>
              <button className="btn primario" onClick={() => void adicionarManual()}>
                + Adicionar jogo
              </button>
            </div>
          </div>
        ) : visiveis.length === 0 ? (
          <div className="vazio">
            <p>Nenhum jogo encontrado{busca ? ` para “${busca}”` : ""}.</p>
          </div>
        ) : (
          <div className="grade">
            {visiveis.map((g) => (
              <GameCard
                key={g.id}
                game={g}
                rodando={rodando.includes(g.id)}
                onJogar={() => void jogar(g)}
                onEditar={() => setEditando(g.id)}
                onFavoritar={() => void api.updateGame(g.id, { favorite: !g.favorite })}
                onAbrirPasta={() => void api.openFolder(g.id)}
              />
            ))}
          </div>
        )}
      </main>

      {jogoEditado && (
        <EditDialog
          game={jogoEditado}
          onFechar={() => setEditando(null)}
          onRemovido={() => {
            setEditando(null);
            setAviso({ texto: `${jogoEditado.name} saiu da biblioteca (os arquivos do jogo continuam no PC).` });
          }}
        />
      )}
      {escaneando && (
        <ScanDialog
          onFechar={() => setEscaneando(false)}
          onAdicionados={(n) => {
            setEscaneando(false);
            setAviso({ texto: n === 1 ? "1 jogo adicionado." : `${n} jogos adicionados.` });
          }}
        />
      )}
      {aviso && (
        <div className={aviso.erro ? "aviso erro" : "aviso"} role="status">
          {aviso.texto}
        </div>
      )}
    </div>
  );
}
