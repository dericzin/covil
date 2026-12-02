# Biblioteca: launcher de jogos

![Biblioteca](docs/captura-biblioteca.png)

App desktop para Windows que organiza e abre os jogos já instalados no PC, no
estilo da biblioteca da Steam, do Hydra e do Playnite. Não baixa jogos e não se
liga a nenhum site: só aponta para executáveis que já estão no disco.

**Stack:** Electron + React + TypeScript (electron-vite, electron-builder).
O Hydra usa a mesma base. Não precisa de Rust/MSVC, como o Tauri exigiria.
O Electron já traz o que o app precisa: abrir processos, extrair ícones de
`.exe` e mostrar diálogos de arquivo.

## O que faz

- Biblioteca em grade com capa, nome, "jogado há…" e tempo de jogo.
- Busca por nome; abas Todos / Favoritos / Recentes; ordenar por nome, último
  jogado ou tempo de jogo.
- **Adicionar jogo:** escolha o `.exe`; o nome vem da pasta do jogo e você
  ajusta em seguida.
- **Escanear pasta:** cada subpasta da pasta escolhida vira um jogo. Ignora
  instaladores, `unins*.exe`, redistribuíveis (`vcredist`, `dxsetup`, pastas
  `_CommonRedist`), `UnityCrashHandler`, anti-cheat etc. Você confere nome e
  executável de cada um antes de adicionar. Jogos já na biblioteca não
  aparecem.
- **Escanear o PC:** procura jogos em todos os discos fixos (você escolhe
  quais; todos vêm marcados). Roda em segundo plano, com a pasta atual, o total
  de pastas vistas e os jogos aparecendo enquanto procura; dá para cancelar.
  Pula Windows, ProgramData, Temp, lixeira, `node_modules`, `.git`,
  `Program FilesCommon Files`, drivers e pastas de programas conhecidos; não
  entra em links/junctions e segue sem as pastas sem permissão. Cada pasta de
  jogo ganha uma nota de 0 a 100 (Unity, Unreal, `.pak`, `steam_api`, DLLs de
  DirectX, estar em `Jogos`/`Games`/`Repacks`/`steamapps`, tamanho, exe com o
  nome da pasta). Na revisão: nome editável, troca de executável, ícone e nota;
  os prováveis (60+) já vêm marcados. "×" ou "não sugerir de novo os
  desmarcados" guarda a pasta em `recusados.json`; jogos já na biblioteca não
  aparecem.

  ![Escanear o PC](docs/captura-varredura.png)

- **Jogar** (botão ou duplo clique na capa): abre com a pasta de trabalho
  certa, argumentos opcionais e, se marcado, como administrador (pede o UAC).
- **Tempo de jogo:** conta enquanto o jogo roda, inclusive quando o `.exe`
  é só um launcher que abre outro e fecha (vale qualquer processo da pasta do
  jogo). Mostra "Rodando" no card.
- **Editar:** nome, capa (imagem local; sem capa, usa o ícone do `.exe`),
  executável, pasta de trabalho, argumentos, administrador, remover (só da
  biblioteca, os arquivos do jogo ficam).

Os dados ficam em `%APPDATA%\Biblioteca\`: `library.json` com a biblioteca, `recusados.json` com as pastas recusadas na
varredura e
`covers\` com as capas e os ícones.

## Rodar em desenvolvimento

Precisa do Node 20+ (testado no 24).

```powershell
npm install
npm run dev
```

> Se `npm run dev` disser que o Electron não foi instalado ("Electron failed to
> install correctly"), o npm pulou o download do binário. Rode uma vez:
>
> ```powershell
> node node_modules/electron/install.js
> ```

## Gerar o instalador

```powershell
npm run dist
```

Gera `release\Biblioteca Setup <versão>.exe` (instalador NSIS, permite escolher
a pasta). O app não é assinado, então o SmartScreen avisa na primeira
execução: "Mais informações" → "Executar assim mesmo".

## Outros comandos

```powershell
npm test           # testes do escaneamento (regras, nota, varredura em pastas falsas) e dos textos
npm run typecheck  # TypeScript
npm run build      # só compila (out/)
npm start          # abre a versão compilada
```

## Estrutura

```
src/main/       processo principal: janela, IPC, biblioteca (store.ts),
                escaneamento (scanner.ts), varredura do PC (full-scan*.ts, num
                worker_thread), abrir e acompanhar jogos (launcher.ts)
src/preload/    ponte segura entre a janela e o processo principal
src/renderer/   interface em React (grade, editar, escanear)
src/shared/     tipos e regras puras (scan-rules.ts, full-scan-rules.ts, format.ts), testadas em tests/
```

## Limitações conhecidas

- Jogo aberto como administrador: o Windows esconde o caminho do processo
  para apps comuns, então o tempo conta até o processo aberto fechar. Se ele for
  só um launcher, a contagem para quando o launcher fechar.
- Fechar o Biblioteca com um jogo aberto conta o tempo até aquele momento; o
  resto da sessão não entra.
- O ícone extraído do `.exe` é pequeno (32 px). Para uma capa bonita, escolha
  uma imagem em Editar.

## Testar sem mexer na sua biblioteca

A variável `BIBLIOTECA_DADOS` troca a pasta de dados (biblioteca e capas):

```powershell
$env:BIBLIOTECA_DADOS = "$env:TEMP\biblioteca-teste"; npm run dev
```

E `BIBLIOTECA_VARRER` troca os discos de "Escanear o PC" por pastas (separadas
por `;`), para testar a varredura sem percorrer os discos de verdade:

```powershell
$env:BIBLIOTECA_VARRER = "C:\teste\D;C:\teste\E"; npm run dev
```
