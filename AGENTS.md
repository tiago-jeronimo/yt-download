# Music Downloader — Contexto para IA

## Stack

- **Servidor**: Node.js + Express — `music-downloader-web/server.js`
- **Frontend**: HTML/CSS/JS puro — `music-downloader-web/public/index.html`
- **Container**: Docker — `music-downloader-web/Dockerfile` (node:20-slim)
- **Download**: `yt-dlp` (Python) + `ffmpeg`
- **Porta**: 3000
- **Tema**: CSS custom properties (`:root` dark / `[data-theme="light"]`) com toggle e localStorage

## Arquivos principais

| Arquivo | Função |
|---|---|
| `music-downloader-web/server.js` | Servidor Express, rotas /download, /download-list, /api/browse, /api/quick-paths |
| `music-downloader-web/public/index.html` | Interface web |
| `music-downloader-web/Dockerfile` | Imagem: node:20-slim + ffmpeg + python3 + yt-dlp |
| `music-downloader-web/package.json` | Dependência: express |
| `music-downloader-web/.dockerignore` | Ignora node_modules, downloads, .git |

## Sistema de Temas (CSS Variables)

O `index.html` possui dois blocos de variáveis CSS:

- **`:root`** — tema escuro (default):
  ```css
  --bg: #0a0a0a;
  --accent: #FF0000;
  --text-primary: rgba(255,255,255,0.9);
  --glass-bg: rgba(255,255,255,0.03);
  --input-bg: rgba(255,255,255,0.04);
  --glow-1: rgba(255,0,0,0.06);
  ```
- **`[data-theme="light"]`** — tema claro, ativado via atributo no `<html>`:
  ```css
  --bg: #f0ece4;
  --accent: #cc0000;
  --text-primary: rgba(30,25,20,0.9);
  --glass-bg: rgba(255,255,255,0.55);
  --input-bg: rgba(255,255,255,0.5);
  --glow-1: rgba(200,80,0,0.05);
  ```

**Toggle**: botão 🌙/☀️ no `.container`. JS altera `data-theme="light"` no `<html>` e persiste a escolha em `localStorage('theme')`.

**Transições**: os elementos principais (`body`, `.container`, `.modal`, `input`, `button`, `.status`, `.extract-result`) têm `transition: background 0.3s, border-color 0.3s, color 0.3s, box-shadow 0.3s`.

**Nenhum valor de cor é hardcoded** nos seletores CSS — todos usam `var(--...)`, garantindo que o tema alterna por completo.

## Endpoints da API

### POST /download
Baixa uma música individual.

Body: `url=<youtube-link>&dir=<caminho-opcional>`
- Com `dir`: salva na pasta, retorna JSON `{ success, file, path }`
- Sem `dir`: baixa em `/app/downloads`, envia MP3 como download, depois deleta

### POST /download-list
Baixa várias músicas (uma por linha).

Body: `urls=<links-separados-por-linha>&dir=<caminho-obrigatorio>`
Retorna: `{ successCount, errorCount, results: { success: [{url, file, path}], errors: [{url, error}] } }`

### GET /api/browse?path=<caminho>
Lista subdiretórios para o folder browser.

Retorna: `{ currentPath, parentPath, directories: [{ name, path }] }`
Default sem path: `/mnt` se existir, senão `/`

### GET /api/quick-paths
Atalhos para pastas do Windows (WSL).

Detecta `/mnt/c/Users/<user>` e retorna Downloads, Música, Desktop, Documentos + drives.

## Docker

```bash
# Construir
docker build -t music-downloader-web ./music-downloader-web

# Executar com acesso às pastas Windows (WSL)
docker run -d -p 3000:3000 -v /mnt:/mnt --name music-downloader music-downloader-web

# Logs
docker logs music-downloader

# Parar/Iniciar
docker stop music-downloader
docker start music-downloader

# Remover
docker rm music-downloader
```

## yt-dlp flags usadas

```javascript
// downloadUrl() — baixar áudio
yt-dlp -f bestaudio/best \
  --js-runtimes node:/usr/local/bin/node \
  --remote-components ejs:github \
  --extract-audio \
  --audio-format mp3 \
  --audio-quality 192K \
  -o '<dir>/%(title)s.%(ext)s' \
  --no-playlist \
  --print after_move:filepath \
  <url>
```

## Fluxo de download com pasta de destino

1. Usuário digita URL + pasta (ou clica 📂 > navega > seleciona)
2. POST /download com `url` e `dir`
3. `mkdirSync(dir, { recursive: true })` cria a pasta se não existir
4. `downloadUrl()` spawna yt-dlp, salva o arquivo em `dir`
5. Retorna JSON com o caminho do arquivo salvo

## Fluxo de download sem pasta (navegador)

1. Usuário digita URL, deixa pasta vazia
2. POST /download só com `url`
3. `downloadUrl()` salva em `/app/downloads/`
4. Renomeia com `crypto.randomBytes(8).hex + '.mp3'`
5. `res.download()` envia arquivo, depois `fs.unlink()` remove

## Acesso a pastas Windows (WSL)

O container precisa da flag `-v /mnt:/mnt` para enxergar drives do Windows em `/mnt/c`, `/mnt/d`, etc.
O `detectWindowsUsers()` lê `/mnt/c/Users/` para criar atalhos no folder browser.

## Variáveis de ambiente

- `PORT` — porta do servidor (default 3000)
