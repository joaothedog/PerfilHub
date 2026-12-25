# PerfilHub

Aplicativo desktop para criar e gerenciar perfis de navegador isolados. Nome provisório: troque em `package.json`, `src/main/main.js`, `src/renderer/index.html` e `src/renderer/app.js`.

## Abrir

```bash
./iniciar.sh
```

Se o Linux bloquear a sandbox do navegador, rode uma única vez `sudo ./scripts/ativar-sandbox.sh`. O script dá dono root e permissão especial (setuid) ao auxiliar de sandbox do Electron e do Chromium. Não desative a sandbox com `--no-sandbox`.

## Como funciona

- `src/main/store.js`: perfis, grupos, proxies, extensões e lixeira, gravados em `dados.json`.
- `src/main/launcher.js`: abre um Chromium por perfil, cada um com sua pasta de dados.
- `src/main/proxy.js`: ponte local que autentica no proxy HTTP, HTTPS ou SOCKS5. Se o proxy cair, a conexão falha em vez de sair pela rede do computador.
- `src/main/main.js` e `preload.js`: janela e lista fechada de operações que a interface pode chamar.
- `src/main/sync.js` e `capture.js`: sincronizador. Só os perfis abertos por ele têm o canal de controle do Chrome, em uma porta local que outros programas do computador também poderiam usar. As janelas são divididas em grade pelos monitores, sem sobreposição: com muitos perfis, cada uma fica menor e a página é reduzida (até 50%). Com dois ou mais monitores, é possível escolher um só, enquanto as janelas couberem bem nele (até 6 em Full HD). O tamanho volta ao normal na próxima abertura comum. O botão Encerrar desliga a sincronização e fecha essas janelas. A moldura do principal é pintada com um tema do Chrome; o tema original fica em `tema-original.json`, na pasta do perfil, e volta na próxima abertura comum.
- `src/renderer/`: interface.

Os dados ficam em `~/.config/PerfilHub`. Senhas de proxy são cifradas com o cofre do sistema. Cookies e histórico ficam na pasta de cada perfil: faça backup dela e não a compartilhe.

Os perfis usam o Google Chrome instalado no sistema, que é atualizado junto com o Ubuntu. O Chrome for Testing de `vendor/` serve para os testes e como reserva: ele não se atualiza. No Google Chrome, instale extensões em cada perfil pela Chrome Web Store.

## Arquivos em vendor/

Não entram no git. `vendor` é um atalho para `~/.local/share/perfilhub/vendor`: o auxiliar de sandbox do Chromium não funciona em caminhos com espaço, como "Área de trabalho". Versões usadas: Electron 45.8.2 (`vendor/electron`) e Chrome for Testing 159.0.8154.112 (`vendor/chrome-linux64`).

## Versão para Windows

Baixe `electron-v45.8.2-win32-x64.zip` da página de versões do Electron no GitHub, confira a soma em `SHASUMS256.txt` e rode:

```bash
node scripts/montar-windows.js electron-v45.8.2-win32-x64.zip dist
```

O resultado é um `.zip` portátil, sem assinatura digital. Falta confirmar em um Windows real: fuso e idioma por perfil, sincronizador e fechamento do Google Chrome.

## Testes

Sincronizador, com navegadores reais:

```bash
ELECTRON_RUN_AS_NODE=1 vendor/electron/electron scripts/teste-sincronizacao.js
```

Núcleo e aplicativo completo:

```bash
npm test
```

```bash
ELECTRON_RUN_AS_NODE=1 vendor/electron/electron scripts/teste-completo.js
```

Acrescente `SETUID=1` no início do segundo comando para testar também o auxiliar de sandbox. Ele usa a interface e navegadores reais, sem janela visível e com dados temporários.
