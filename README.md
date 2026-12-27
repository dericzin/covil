# Covil

<img src="build/logo.svg" width="72" alt="Logo do Covil: arco de caverna com um play na entrada">

![Covil](docs/captura-biblioteca.png)

O Covil é o esconderijo dos seus jogos: um app desktop para Windows que organiza e abre os jogos já instalados no PC, no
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
  `Program Files\Common Files`, drivers e pastas de programas conhecidos; não
  entra em links/junctions e segue sem as pastas sem permissão. Cada pasta de
  jogo ganha uma nota de 0 a 100 (Unity, Unreal, `.pak`, `steam_api`, DLLs de
  DirectX, estar em `Jogos`/`Games`/`Repacks`/`steamapps`, tamanho, exe com o
  nome da pasta). Na revisão: nome editável, troca de executável, ícone e nota;
  os prováveis (60+) já vêm marcados. "×" ou "não sugerir de novo os
  desmarcados" guarda a pasta em `recusados.json`; jogos já na biblioteca não
  aparecem.

  ![Escanear o PC](docs/captura-varredura.png)

- **Jogos novos entram sozinhos** (Configurações → Jogos novos, ligado por
  padrão): o Covil fica de olho nas suas pastas de jogos e nas lojas e põe na
  biblioteca o que acabou de ser instalado, com a capa automática. Avisa
  "Chegou jogo novo: Celeste" com **Desfazer** (e pelo Windows, se o Covil
  estiver minimizado). Funciona com o Covil aberto, inclusive minimizado ao
  abrir com o Windows; ao abrir, pega o que foi instalado com ele fechado.
  - **De onde:** as pastas de jogos que você escolher (na primeira vez, as
    pastas onde a biblioteca já tem jogos, como `D:\Jogos`; outras aparecem
    como sugestão), as bibliotecas da Steam (`appmanifest_*.acf`, todas as do
    `libraryfolders.vdf`), os manifestos da Epic
    (`C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests`) e a metadata da
    Riot (`C:\ProgramData\Riot Games\Metadata`).
  - **Como percebe:** `fs.watch` raso (só o primeiro nível de cada pasta, a
    `steamapps` de cada biblioteca e as pastas das lojas), esperando a rajada
    de avisos passar, mais uma conferida ao abrir e a cada 3 minutos.
  - **Só entra pronto:** na Steam, quando o `StateFlags` do appmanifest diz
    instalado; na Epic, sem `bIsIncompleteInstall`; numa pasta (e na Riot),
    quando ela fica 90 segundos sem mudar (arquivos, bytes e datas) e tem `.exe`
    de jogo. Repack sendo extraído e download com `.part`/`.crdownload`/`.!qb`
    esperam; pasta de instalador (`setup.exe` + `fg-01.bin`, `.rar`, `.iso`)
    nunca entra; redistribuíveis e Proton da Steam e a Unreal Engine da Epic
    também não.
  - **Entra sozinho ou pergunta:** loja reconhecida (Steam, Epic, Riot) ou nota
    60+ (a mesma do "Escanear o PC") entra sozinho. O resto com `.exe` vai para
    **Achados novos** (aparece na barra lateral com o número), onde você confere
    nome e executável e escolhe **Pôr no Covil** ou **Não é jogo** (vai para
    `recusados.json`, como na varredura).
  - O que já estava nas pastas quando a vigia começou a olhar (ou quando você
    adiciona uma pasta, ou religa a opção) não conta como novo: para isso
    existe o "Escanear o PC". Jogo desfeito ou recusado não volta.

  Regras em `src/shared/vigia-rules.ts` e vigia em `src/main/vigia.ts`, testadas.

- **Jogar** (botão ou duplo clique na capa): abre com a pasta de trabalho
  certa, argumentos opcionais e, se marcado, como administrador (pede o UAC).
- **Tempo de jogo:** conta enquanto o jogo roda, inclusive quando o `.exe`
  é só um launcher que abre outro e fecha (vale qualquer processo da pasta do
  jogo). Mostra "Rodando" no card.
- **Jogos de loja que só abrem pelo launcher:** o League of Legends não abre
  pelo `LeagueClient.exe` nem pelo `Game\League of Legends.exe`; quem abre é o
  Riot Client (`RiotClientServices.exe --launch-product=league_of_legends
  --launch-patchline=live`, igual ao atalho do menu Iniciar). Ao adicionar
  (à mão, escaneando pasta ou "Escanear o PC") o Covil reconhece o jogo e
  guarda o jeito certo de abrir:
  - **Riot** (LoL, VALORANT, TFT, PBE): pela metadata em
    `C:\ProgramData\Riot Games` (pasta de cada jogo e onde está o Riot Client).
  - **Epic Games:** pelos manifestos em
    `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests`, abre com
    `com.epicgames.launcher://apps/...?action=launch`.
  - **Steam:** jogo dentro de `steamapps\common` com `appmanifest`, abre com
    `steam://rungameid/<appid>`.

  Em Editar aparece "Abrir pelo Riot Client" (ou Epic/Steam) com o comando;
  desmarcando, abre o `.exe` direto. Jogos com argumentos próprios na Steam ou
  na Epic abrem pelo `.exe` (a loja não passaria os argumentos). Jogos já
  cadastrados são conferidos uma vez ao abrir o Covil. O tempo conta só
  enquanto houver processo da pasta do jogo aberto (LoL: `LeagueClient.exe`,
  `League of Legends.exe`), nunca o launcher, que fica aberto sempre; começa
  quando o jogo aparece, não no clique (login e atualização não contam).
- **Capas em retrato** (600x900, como na Steam, no Heroic e no Playnite). Em
  Editar, **Buscar capa** procura pelo nome e mostra uma grade de opções; a
  escolhida é baixada para `covers\` e o Covil funciona offline depois disso.
  **Buscar capas para todos** (ícone de imagem no topo, ou Configurações) pega
  sozinho a melhor capa de cada jogo sem capa, com progresso e Cancelar; só usa
  resultado cujo nome bate de verdade, e os que ficaram sem aparecem no aviso.
  **Ao adicionar** um jogo (à mão, "Escanear pasta" ou "Escanear o PC"), o
  Covil já busca a capa sozinho, em segundo plano e dois por vez, sem atrasar
  a importação; achou, avisa "Achamos a capa de 3 jogos". Aqui só vale o que é
  certo (`resultadoCerto`): o appid da Steam do próprio jogo, ou um único
  resultado com o nome igual depois de limpar (dois iguais, como "DOOM" de 1993
  e de 2016, é dúvida). Nome genérico ("Game", "Launcher") nem é buscado e
  imagem solta na pasta não entra. Na dúvida, sem internet ou sem resultado, o
  jogo fica como está, em silêncio. Dá para desligar em Configurações ("Buscar
  capa sozinho ao adicionar", ligada por padrão).
  Capa que você já escolheu nunca é trocada; o ícone do `.exe` só aparece sem
  capa. De onde vêm, nesta ordem:
  1. **Do PC, sem internet:** a arte que a Steam já baixou
     (`Steam\appcache\librarycache\<appid>\…\library_600x900.jpg`, layout novo e
     antigo) para jogos da Steam, e imagens em retrato que vieram na pasta do
     jogo (`cover.jpg`, `poster.png`, `boxart.jpg`, `folder.jpg`…).
  2. **SteamGridDB** (opcional): capas de quase tudo, inclusive repacks e jogos
     fora da Steam (LoL, VALORANT). Precisa de uma chave grátis, gerada em
     [steamgriddb.com/profile/preferences/api](https://www.steamgriddb.com/profile/preferences/api)
     e colada em **Configurações**. Ela fica só no seu PC (`config.json`,
     cifrada pelo Windows), nunca no repositório.
  3. **Loja da Steam**, sem chave: a busca pública da loja acha o appid e a capa
     vem da CDN (`library_capsule` do `IStoreBrowseService`, que traz o caminho
     novo com hash). Trilhas sonoras e DLCs ficam de fora.

  Antes de buscar, o nome é limpo: sai versão (`v1.2.3`, `Build 123`), grupo de
  repack/cena (`[FitGirl Repack]`, `-CODEX`, `ElAmigos`), edição
  (`Deluxe Edition`, `GOTY`), `x64`, `+ 3 DLCs` e pontos de nome de pasta
  (`Hollow.Knight.v1.5-FitGirl` → `Hollow Knight`). Regras em
  `src/shared/cover-rules.ts`, testadas.

  > Por que essas fontes: o Hydra usa a CDN da Steam; o Heroic usa a arte das
  > lojas e a SteamGridDB para o resto; o Playnite usa plugins (IGDB,
  > SteamGridDB). A recomendada é a SteamGridDB, porque cobre repacks e jogos
  > fora da Steam com uma chave grátis e sem aprovação; a IGDB exige conta de
  > desenvolvedor na Twitch, por isso ficou de fora.
- **Editar:** nome, capa (buscar, imagem local ou voltar ao ícone do `.exe`),
  executável, pasta de trabalho, argumentos, administrador, launcher e desinstalador.
- **Desinstalar** (menu do jogo, botão direito, ou Editar): roda o desinstalador
  que veio com o jogo. O Covil acha sozinho `unins000.exe` (Inno; o de número
  mais alto ganha), `uninst.exe`/`Uninstall*.exe` (NSIS e outros) na pasta do
  jogo, nas pastas genéricas acima do `.exe` (`Binaries\Win64`), na de mesmo
  nome acima (`Stray\Stray`) e nas subpastas; nunca na raiz do disco nem em
  pastas vizinhas. Dá para trocar em Editar. Pede confirmação com a pasta,
  recusa com o jogo aberto, abre pelo Windows (o UAC aparece se o desinstalador
  pedir) e tem modo silencioso opcional (`/VERYSILENT` no Inno, `/S` no NSIS).
  Como o Inno se copia para `%TEMP%\_iu*.tmp` e o `.exe` sai na hora, o Covil
  segue a cópia e confere se o `.exe` do jogo sumiu; sumiu, pergunta se tira
  da biblioteca (marcado). Se o jogo ficou, avisa e não mexe em nada.
- **Jogos de loja** (Steam, Riot, Epic) não trazem desinstalador: quem desinstala
  é a loja. Na Steam, o Covil acha o appid pelo `appmanifest_<appid>.acf` cujo
  `installdir` é a pasta em `steamappscommon` (bibliotecas de outros discos vêm
  do `libraryfolders.vdf`), abre `steam://uninstall/<appid>` e espera o
  appmanifest ou o `.exe` sumir; "Cancelei na Steam" encerra a espera. No Riot,
  chama `RiotClientServices.exe --uninstall-product=X --uninstall-patchline=Y`
  (o mesmo de "Programas instalados"). Na Epic não há endereço confiável: o Covil
  abre o launcher e explica o caminho. Sem a loja instalada, vale o desinstalador
  da pasta.
- **Sem desinstalador** (e fora das lojas): Desinstalar manda a pasta do jogo
  para a **Lixeira**. A confirmação mostra o caminho e o tamanho e pede para
  marcar "Entendo que a pasta vai para a Lixeira". Se a Lixeira recusar (pasta
  grande demais, disco sem Lixeira, arquivo em uso), dá para apagar de vez, só
  depois de digitar o nome do jogo. O Covil não apaga disco, pastas do Windows
  e de programas, AppData (menos subpastas de `%TEMP%`), a pasta do usuário,
  Desktop, Documentos, Downloads e OneDrive em si, o próprio Covil e os dados
  dele, pastas de jogos vigiadas ou com nome de coleção (`D:Jogos`), junções,
  rede, nem pasta com outro jogo da biblioteca. Regras em
  `src/shared/delete-folder-rules.ts`, testadas.
- **Remover da biblioteca:** só tira da lista; os arquivos ficam no PC.
- **Abrir com o Windows** (Configurações → Inicialização): "Abrir o Covil
  quando o Windows iniciar" (desligado por padrão) e "Começar minimizado"
  (ligado quando o primeiro liga). Grava o valor `Covil` em
  `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` apontando para o
  `Covil.exe` instalado, com `--escondido` no modo minimizado: a janela vai
  direto para a barra de tarefas, sem roubar o foco. Os interruptores leem o
  registro na hora, então desativar pelo Gerenciador de Tarefas aparece como
  desligado (com aviso). A atualização reinstala na mesma pasta e a entrada
  continua valendo; o desinstalador apaga a entrada (`build/installer.nsh`).
  No `npm run dev` os interruptores ficam travados, para não registrar o
  `electron.exe` de desenvolvimento.

- **Minimizar para a setinha** (Configurações → Janela, desligado por padrão):
  minimizar tira o Covil da barra de tarefas e deixa só o ícone na bandeja do
  Windows, ao lado do relógio. Clique no ícone abre de novo; o botão direito tem
  "Abrir o Covil" e "Sair". O X continua fechando. Vale também para o "Começar
  minimizado". Código em `src/main/bandeja.ts`.

Os dados ficam em `%APPDATA%\Covil\`: `library.json` com a biblioteca, `recusados.json` com as pastas
escondidas na varredura, `config.json` com as configurações (chave da SteamGridDB, capa ao adicionar, jogos novos, pastas
vigiadas e minimizar para a setinha), `vigia.json` com o que a vigia de jogos novos já viu e os achados novos, e `covers\` com as capas e os ícones.

> O app se chamava **Biblioteca** e guardava tudo em `%APPDATA%\Biblioteca\`. Na primeira abertura como Covil,
> a biblioteca, as pastas escondidas e as capas são copiadas para `%APPDATA%\Covil\` (só se a pasta nova ainda
> não tiver biblioteca). A pasta antiga fica intacta como backup, com um `LEIA-ME - mudou para Covil.txt`.

## Identidade visual

- **Logo:** arco de caverna ciano com um "play" na entrada, num quadrado escuro de cantos arredondados
  (`build/logo.svg`). Até 24 px usa `build/logo-pequeno.svg`, simplificado para ficar legível em 16 px.
  `npm run icones` gera `build/icon.ico` (16 a 256 px, janela, atalho e instalador), `build/icon.png` e
  `build/icons/*.png`.
- **Cores** (variáveis em `src/renderer/src/styles.css`): fundo `#12161c`, painéis `#1b2027`, ciano `#2fd2e6`
  para marca e destaques, verde `#20c070` só no botão Jogar, âmbar `#f5b041` para favoritos e jogos novos.
- **Fontes:** Sora nos títulos e no logotipo, Inter na interface. Vêm de `@fontsource-variable` e entram no
  build, sem CDN.
- **Arco:** o selo das capas ("Novo", favorito, rodando), a tela de carregamento e os estados vazios repetem a
  forma do arco.
- **Tom:** informal e curto ("Achamos 12 jogos no disco D:", "Bora jogar!").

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

Gera `release\Covil-Setup-<versão>.exe` (instalador NSIS, permite escolher
a pasta). O app não é assinado, então o SmartScreen avisa na primeira
execução: "Mais informações" → "Executar assim mesmo".

## Lançar uma atualização

O Covil instalado confere o [GitHub Releases](https://github.com/dericzin/covil/releases)
ao abrir e a cada 4 horas. Achou versão nova, mostra "Versão X chegou!" com
**Baixar** no pé da barra lateral; baixada, **Reiniciar e atualizar** fecha,
instala sem perguntas e abre de novo. A biblioteca (`%APPDATA%\Covil`) não é
tocada. Nada baixa sem clique. Atualização não passa pelo aviso do SmartScreen.

Para lançar (com tudo commitado e o `gh` logado):

```powershell
npm run lancar                                # correção: 0.2.0 -> 0.2.1
npm run lancar -- minor "O que mudou, curto"  # novidade: 0.2.0 -> 0.3.0
```

O script (`scripts/lancar.mjs`) roda os testes e o typecheck, sobe a versão
(commit `Versão X` e tag `vX`), gera o instalador em `release\X`, faz `git push` e publica
`Covil-Setup-X.exe`, o `.blockmap` e o `latest.yml` com `gh release create`.
Sem notas, o GitHub monta a lista a partir dos commits.

Não mude o `appId` nem o `publish` do `package.json`: quem já tem o Covil
instalado deixa de achar as atualizações.

**Testar sem publicar:** gere duas versões com `appId`/`productName` de teste
(`--config.appId=... --config.productName=CovilTeste`, para não substituir o
Covil instalado), sirva a pasta da mais nova por HTTP e abra a mais velha com
`$env:COVIL_ATUALIZACAO_URL = "http://127.0.0.1:8765/"`. Com o Covil de verdade
aberto, a cópia de teste atualiza mas não reabre (ela entrega a vez para a
janela que já está aberta).

> O instalador guarda uma cópia de si em `%LOCALAPPDATA%\covil-updater\installer.exe`
> (pelo `name` do `package.json`, não pelo `appId`): instalar uma cópia de teste
> sobrescreve a do Covil de verdade. Não quebra nada (a atualização diferencial
> só baixa mais), mas dá para devolver copiando o `Covil-Setup-X.exe` da versão
> instalada para lá.

**Testar "Abrir com o Windows":** com o instalador de teste acima, abra a cópia
com `$env:COVIL_DADOS` apontando para uma pasta de teste (senão ela usa a
biblioteca e a trava de instância única do Covil de verdade). Confira o valor
com `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v Covil`;
`CovilTeste.exe --escondido` simula a abertura pelo Windows. A cópia de teste
grava com o mesmo nome (`Covil`), então desligue o interruptor ou desinstale
a cópia antes de terminar.

## Outros comandos

```powershell
npm test           # testes do escaneamento, das capas, dos jogos novos, dos textos e da migração de %APPDATA%\Biblioteca
npm run icones     # gera .ico e PNGs a partir de build/logo.svg
npm run typecheck  # TypeScript
npm run build      # só compila (out/)
npm start          # abre a versão compilada
```

## Estrutura

```
src/main/       processo principal: janela, IPC, biblioteca (store.ts),
                escaneamento (scanner.ts), varredura do PC (full-scan*.ts, num
                worker_thread), abrir e acompanhar jogos (launcher.ts), achar
                o launcher da loja (launcher-detect.ts), capas (covers.ts),
                configurações (settings.ts), abrir com o Windows (startup.ts) e
                vigia de jogos novos (vigia.ts, vigia-main.ts)
src/preload/    ponte segura entre a janela e o processo principal
src/renderer/   interface em React (grade, editar, escanear)
src/shared/     tipos e regras puras (scan-rules.ts, full-scan-rules.ts, launcher-rules.ts,
                cover-rules.ts, startup-rules.ts, vigia-rules.ts, format.ts), testadas em tests/
build/installer.nsh  trecho do instalador NSIS: o desinstalador apaga a entrada de inicialização
```

## Limitações conhecidas

- Jogo aberto como administrador: o Windows esconde o caminho do processo
  para apps comuns, então o tempo conta até o processo aberto fechar. Se ele for
  só um launcher, a contagem para quando o launcher fechar.
- Fechar o Covil com um jogo aberto conta o tempo até aquele momento; o
  resto da sessão não entra.
- Jogo aberto pelo launcher (Riot, Epic, Steam): se você não estiver logado,
  o launcher pede o login antes. O Covil espera até 15 minutos o jogo aparecer;
  depois disso desiste e não conta nada. Pelo launcher, "administrador",
  argumentos e pasta de trabalho do Covil não valem (vale o que a loja usa).
- EA app e Ubisoft Connect ainda não são reconhecidos: esses jogos abrem pelo
  `.exe`, como antes.
- O ícone extraído do `.exe` é pequeno (32 px): só aparece enquanto o jogo não
  tem capa. Sem chave da SteamGridDB, jogos fora da Steam (LoL, VALORANT) ficam
  sem capa automática; dá para escolher uma imagem em Editar.

## Testar sem mexer na sua biblioteca

A variável `COVIL_DADOS` troca a pasta de dados (biblioteca e capas) e pula a migração:

```powershell
$env:COVIL_DADOS = "$env:TEMP\covil-teste"; npm run dev
```

Para testar Desinstalar sem apagar jogo de verdade, `scripts/desinstalador-falso.cs`
vira um `unins000.exe` falso (instruções no arquivo) que imita o Inno e apaga a pasta onde está.

E `COVIL_VARRER` troca os discos de "Escanear o PC" por pastas (separadas
por `;`), para testar a varredura sem percorrer os discos de verdade:

```powershell
$env:COVIL_VARRER = "C:\teste\D;C:\teste\E"; npm run dev
```

Para testar os jogos novos sem esperar minutos nem mexer nas lojas de verdade:
`COVIL_VIGIA_RAPIDA=1` (pasta "pronta" depois de 6 s parada, conferida a cada
10 s), `COVIL_STEAM` troca a pasta da Steam e `COVIL_PROGRAMDATA` troca o
`C:\ProgramData` (Epic e Riot). Use pastas de teste fora do `AppData` (as
pastas sugeridas pulam o `AppData`):

```powershell
$env:COVIL_DADOS = "C:\teste\dados"; $env:COVIL_STEAM = "C:\teste\Steam"; $env:COVIL_PROGRAMDATA = "C:\teste\PD"; $env:COVIL_VIGIA_RAPIDA = "1"; npm run dev
```

Os nomes antigos (`BIBLIOTECA_DADOS`, `BIBLIOTECA_VARRER`) continuam valendo.
