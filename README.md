# Music Downloader

> Baixe áudio do YouTube em MP3 — via interface web ou linha de comando.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js)
![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python)
![Docker](https://img.shields.io/badge/Docker-✓-2496ED?logo=docker)
![yt-dlp](https://img.shields.io/badge/yt--dlp-✓-FF0000)
![License](https://img.shields.io/badge/License-GPL--2.0-blue)

**Music Downloader** é uma aplicação que converte vídeos do YouTube em arquivos MP3. Possui duas interfaces: uma **web** com design moderno (glassmorphism + tema claro/escuro) e uma **CLI** em Python para uso direto no terminal.

---

## Funcionalidades

| Funcionalidade | Descrição |
|---|---|
| **Download individual** | Cole o link do YouTube, baixe o MP3 |
| **Download em lote** | Vários links de uma vez (um por linha) com pasta de destino |
| **Extração de playlist** | Cole o link da playlist e obtenha todas as URLs dos vídeos |
| **Pasta de destino** | Escolha onde salvar os arquivos no servidor |
| **Folder browser** | Navegue pelas pastas do servidor diretamente na interface |
| **Tema claro/escuro** | Alternância entre dark e light mode com persistência em localStorage |
| **Busca por nome** | CLI: busque música pelo nome ou trecho da letra |
| **Compilação** | Gere um executável standalone com PyInstaller |

## Stack

| Camada | Tecnologia |
|---|---|
| Backend (Web) | Node.js + Express |
| Frontend | HTML / CSS / JS puro (glassmorphism, CSS variables) |
| Download | yt-dlp + ffmpeg |
| Container | Docker (imagem node:20-slim + python3) |
| CLI | Python 3 |

## Web Interface (Docker)

### Pré-requisitos

- Docker instalado
- WSL (se estiver no Windows) — drives montados em `/mnt/c`, `/mnt/d`, etc.

### Build e execução

```bash
# Construir a imagem
docker build -t music-downloader-web ./music-downloader-web

# Executar o container (com acesso às pastas do Windows via WSL)
docker run -d -p 3000:3000 -v /mnt:/mnt --name music-downloader music-downloader-web
```

Acesse: [http://localhost:3000](http://localhost:3000)

### Gerenciamento do container

```bash
docker logs music-downloader     # Ver logs
docker stop music-downloader     # Parar
docker start music-downloader    # Iniciar novamente
docker rm music-downloader       # Remover
```

### Exemplo de uso

1. Abra `http://localhost:3000`
2. Em "Pasta de destino", clique em 📂 e navegue até `C:\Users\SeuNome\Music`
3. Cole o link do YouTube em "Música individual"
4. Clique em **Baixar MP3**

## CLI (Python)

### Pré-requisitos

- Python 3 instalado
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) instalado (`pip3 install yt-dlp`)
- ffmpeg instalado

### Uso

```bash
# Baixar por link
python3 main.py -l https://youtube.com/watch?v=...

# Buscar música pelo nome ou trecho da letra
python3 main.py -m "nome da música"

# Baixar playlist
python3 main.py -p https://youtube.com/playlist?list=...

# Definir pasta de destino
python3 main.py -l LINK -d ~/Music/

# Ajuda
python3 main.py -h
```

### Compilar executável

```bash
pip3 install pyinstaller
pyinstaller -F --clean main.py -n download
```

## API Endpoints

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/download` | Baixa uma música (`url` + `dir` opcional) |
| `POST` | `/download-list` | Baixa várias músicas (`urls` + `dir`) |
| `POST` | `/api/extract-playlist` | Extrai vídeos de uma playlist do YouTube |
| `GET` | `/api/browse?path=` | Lista subdiretórios para o folder browser |
| `GET` | `/api/quick-paths` | Atalhos para pastas do Windows (Downloads, Música, etc.) |

## Tema

O sistema possui dois temas completos controlados por **CSS custom properties**:

- **`:root`** — tema escuro (default), com glow vermelho e fundo escuro
- **`[data-theme="light"]`** — tema claro, tons quentes com fundo cru

A alternância é feita por um botão na interface (🌙/☀️) e a escolha fica salva no `localStorage` do navegador. Nenhuma cor é hardcoded nos seletores — todas usam `var(--...)`, garantindo que o tema alterna por completo com transições suaves.

## Variáveis de ambiente

| Variável | Default | Descrição |
|---|---|---|
| `PORT` | `3000` | Porta do servidor web |

## Estrutura do projeto

```
Music-Downloader/
├── main.py                      # CLI em Python
├── music-downloader-web/        # Interface web
│   ├── server.js                # Servidor Express
│   ├── package.json             # Dependências
│   ├── Dockerfile               # Imagem Docker
│   ├── .dockerignore
│   └── public/
│       └── index.html           # Frontend
├── .env.example                 # Exemplo de variáveis de ambiente
├── .gitignore
├── AGENTS.md
├── LICENSE
└── README.md
```

## Licença

Este projeto é distribuído sob a licença **GNU General Public License v2.0**. Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.
