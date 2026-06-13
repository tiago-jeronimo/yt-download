# Extrator de Playlist do YouTube — Especificação Técnica

Este documento descreve em detalhes a funcionalidade de extração de URLs de vídeos a partir de uma playlist pública do YouTube, servindo como referência técnica para reimplementação em outros projetos ou stacks.

---

## 1. Visão Geral da Funcionalidade

O sistema permite que o usuário cole o link de uma **playlist pública do YouTube** e obtenha uma lista completa com:

- **Título da playlist**
- **ID da playlist**
- **Lista ordenada de todos os vídeos**, cada um contendo:
  - `id`: o videoId do YouTube (11 caracteres)
  - `url`: link direto para o vídeo dentro da playlist (`watch?v=ID&list=PLAYLIST_ID`)

Além disso, a interface oferece:
- **Copiar todas as URLs** para a área de transferência
- **Baixar como arquivo `.txt`** com todas as URLs

---

## 2. Arquitetura

A funcionalidade é dividida em duas camadas:

```
┌─────────────────────────────────────────────────────────────┐
│  FRONTEND (React + TanStack Query)                           │
│  ┌──────────────┐   ┌─────────────────┐   ┌──────────────┐ │
│  │ Input: URL   │──▶│ useMutation     │──▶│ Result List  │ │
│  │ do usuário   │   │ (useServerFn)   │   │ + Copy/DL    │ │
│  └──────────────┘   └─────────────────┘   └──────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼ RPC (POST)
┌─────────────────────────────────────────────────────────────┐
│  BACKEND (createServerFn — Serverless Function)              │
│  ┌────────────────────────────────────────────────────────┐ │
│  │ 1. Extrai playlistId da URL                             │ │
│  │ 2. Faz fetch no YouTube (HTML)                          │ │
│  │ 3. Parseia o HTML com regex para encontrar videoIds     │ │
│  │ 4. Constrói lista ordenada de URLs                     │ │
│  │ 5. Retorna JSON estruturado                             │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

**Por que server-side?** O YouTube pode bloquear requisições CORS do navegador ou exigir cookies/headers específicos. Executar o `fetch` no servidor evita essas restrições.

---

## 3. Fluxo Técnico Detalhado

### 3.1 Extração do Playlist ID

Dado um link do usuário, extrair o parâmetro `list` da query string via regex:

```regex
/[?&]list=([a-zA-Z0-9_-]+)/
```

**Exemplo:**
```
Input:  https://youtube.com/playlist?list=PL_FGmkMKIdtIW-5skRniafx4hedIiC758&si=wWO9Q_3g2vDZ1KNE
Match: PL_FGmkMKIdtIW-5skRniafx4hedIiC758
```

**Nuance:** O parâmetro `list` pode aparecer após `?` ou `&`, por isso a regex usa `[?&]list=`.

### 3.2 Requisição HTTP ao YouTube

```
GET https://www.youtube.com/playlist?list={PLAYLIST_ID}
```

**Headers obrigatórios:**

| Header | Valor | Por quê |
|--------|-------|---------|
| `User-Agent` | `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ... Chrome/120.0 Safari/537.36` | O YouTube serve HTML diferente (ou bloqueia) sem um User-Agent de navegador |
| `Accept-Language` | `en-US,en;q=0.9` | Ajuda a obter o HTML em inglês, que é mais previsível |

**Nuance importante:** O YouTube não oferece uma API pública simples e gratuita para listar vídeos de playlists sem API Key. Por isso usamos **web scraping** do HTML da página.

### 3.3 Parseamento do HTML — A Chave da Funcionalidade

O YouTube embute os dados da playlist no HTML como **JSON dentro de `<script>` tags** ou inline no JavaScript da página. A técnica consiste em escanear o HTML bruto com regex para encontrar todos os `videoId`.

#### Padrão Regex Utilizado

```regex
/"videoId":"([a-zA-Z0-9_-]{11})"/g
```

**Explicação:**
- `"videoId":"` — string literal que precede o ID no JSON embutido
- `([a-zA-Z0-9_-]{11})` — captura exatamente 11 caracteres (padrão de IDs do YouTube)
- `/g` — flag global para encontrar todas as ocorrências no HTML

#### Deduplicação e Ordenação

O mesmo `videoId` pode aparecer **múltiplas vezes** no HTML (por exemplo, em diferentes blocos de dados: `initialData`, `ytInitialData`, estado de renderização, etc.). É essencial:

1. **Usar um `Set`** para deduplicar
2. **Manter um array separado** (`order`) para preservar a ordem da primeira aparição

```typescript
const ids = new Set<string>();
const order: string[] = [];

while ((match = regex.exec(html)) !== null) {
  if (!ids.has(match[1])) {
    ids.add(match[1]);
    order.push(match[1]);
  }
}
```

**Por quê isso funciona?** O HTML do YouTube lista os vídeos na ordem correta da playlist, e a primeira ocorrência de cada `videoId` reflete essa ordem.

### 3.4 Extração do Título da Playlist

```regex
/<title>([^<]*)<\/title>/
```

Depois de capturar, remover o sufixo `" - YouTube"` do título.

### 3.5 Construção das URLs

Para cada `videoId`, construir a URL final:

```
https://www.youtube.com/watch?v={VIDEO_ID}&list={PLAYLIST_ID}
```

O parâmetro `&list=` garante que, ao abrir o link, o usuário continue dentro do contexto da playlist no YouTube (próximo/anterior vídeos disponíveis).

### 3.6 Estrutura de Resposta

```typescript
{
  title: string;           // Título da playlist
  listId: string;          // ID da playlist
  videos: [
    { id: string; url: string; },  // videoId e URL completa
    ...
  ];
}
```

---

## 4. Nuances Críticas e Limitações

| # | Nuance | Impacto | Mitigação |
|---|--------|---------|-----------|
| 1 | **HTML volátil** | O YouTube pode mudar a estrutura do HTML a qualquer momento, quebrando o regex. | Monitorar erros; fallback para outro padrão de busca; considerar API oficial como backup |
| 2 | **Vídeos privados/removidos** | Aparecem no HTML mas podem estar indisponíveis | URLs ainda são válidas, mas o vídeo não reproduz — isso é comportamento esperado |
| 3 | **Playlists muito grandes** | Playlists com 200+ vídeos podem ter paginação lazy-load no YouTube | O HTML inicial pode não conter TODOS os vídeos. O regex pega apenas o que vem no HTML inicial |
| 4 | **Rate limiting / 429** | Requisições repetidas do mesmo IP podem ser bloqueadas | Implementar cache; limitar requisições por IP; usar proxy rotativo (avançado) |
| 5 | **CORS no cliente** | `fetch` direto do navegador para youtube.com falha por CORS | Solução: executar no servidor (server function / proxy) |
| 6 | **Shorts na playlist** | Shorts também têm videoId de 11 caracteres | São tratados igualmente, a URL funciona normalmente |
| 7 | **Vídeos duplicados na playlist** | Um mesmo vídeo pode aparecer mais de uma vez na playlist | O `Set` remove duplicatas; se precisar manter duplicatas, remova a deduplicação |

---

## 5. Implementação em Outros Stacks

### 5.1 Stack: Node.js / Express / Next.js

```typescript
// pages/api/playlist.ts  (Next.js) ou route em Express
export default async function handler(req, res) {
  const { url } = req.body;
  
  // 1. Extrair playlist ID
  const match = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (!match) return res.status(400).json({ error: 'Invalid playlist URL' });
  const listId = match[1];
  
  // 2. Fetch no YouTube
  const response = await fetch(`https://www.youtube.com/playlist?list=${listId}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  
  if (!response.ok) return res.status(502).json({ error: 'Failed to fetch playlist' });
  const html = await response.text();
  
  // 3. Parse videoIds
  const ids = new Set<string>();
  const order: string[] = [];
  const re = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (!ids.has(m[1])) {
      ids.add(m[1]);
      order.push(m[1]);
    }
  }
  
  // 4. Extrair título
  const titleMatch = html.match(/<title>([^<]*)<\/title>/);
  const title = titleMatch ? titleMatch[1].replace(/ - YouTube$/, '').trim() : 'Playlist';
  
  // 5. Responder
  res.json({
    title,
    listId,
    videos: order.map(id => ({
      id,
      url: `https://www.youtube.com/watch?v=${id}&list=${listId}`,
    })),
  });
}
```

### 5.2 Stack: Python / Flask / FastAPI

```python
import re
import requests
from flask import Flask, request, jsonify

app = Flask(__name__)

@app.route('/api/playlist', methods=['POST'])
def extract_playlist():
    url = request.json.get('url')
    
    # 1. Extrair playlist ID
    match = re.search(r'[?&]list=([a-zA-Z0-9_-]+)', url)
    if not match:
        return jsonify({'error': 'Invalid playlist URL'}), 400
    list_id = match.group(1)
    
    # 2. Fetch no YouTube
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
    }
    resp = requests.get(f'https://www.youtube.com/playlist?list={list_id}', headers=headers)
    
    if resp.status_code != 200:
        return jsonify({'error': 'Failed to fetch playlist'}), 502
    
    html = resp.text
    
    # 3. Parse videoIds
    ids = set()
    order = []
    for video_id in re.findall(r'"videoId":"([a-zA-Z0-9_-]{11})"', html):
        if video_id not in ids:
            ids.add(video_id)
            order.append(video_id)
    
    # 4. Extrair título
    title_match = re.search(r'<title>([^<]*)</title>', html)
    title = re.sub(r' - YouTube$', '', title_match.group(1)).strip() if title_match else 'Playlist'
    
    # 5. Responder
    return jsonify({
        'title': title,
        'listId': list_id,
        'videos': [
            {'id': vid, 'url': f'https://www.youtube.com/watch?v={vid}&list={list_id}'}
            for vid in order
        ]
    })
```

### 5.3 Stack: PHP

```php
<?php
$url = $_POST['url'] ?? '';

// 1. Extrair playlist ID
preg_match('/[?&]list=([a-zA-Z0-9_-]+)/', $url, $match);
if (!$match) { http_response_code(400); echo json_encode(['error' => 'Invalid URL']); exit; }
$listId = $match[1];

// 2. Fetch no YouTube
$ch = curl_init("https://www.youtube.com/playlist?list={$listId}");
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept-Language: en-US,en;q=0.9',
    ],
]);
$html = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($status !== 200) { http_response_code(502); echo json_encode(['error' => 'Fetch failed']); exit; }

// 3. Parse videoIds
$ids = [];
$order = [];
preg_match_all('/"videoId":"([a-zA-Z0-9_-]{11})"/', $html, $matches, PREG_SET_ORDER);
foreach ($matches as $m) {
    if (!in_array($m[1], $ids)) {
        $ids[] = $m[1];
        $order[] = $m[1];
    }
}

// 4. Título
preg_match('/<title>([^<]*)<\/title>/', $html, $titleMatch);
$title = $titleMatch ? preg_replace('/ - YouTube$/', '', $titleMatch[1]) : 'Playlist';

// 5. Responder
echo json_encode([
    'title' => $title,
    'listId' => $listId,
    'videos' => array_map(fn($id) => ['id' => $id, 'url' => "https://www.youtube.com/watch?v={$id}&list={$listId}"], $order)
]);
```

---

## 6. Especificações do Frontend (React)

### 6.1 Estado

```typescript
const [url, setUrl] = useState("");           // Input do usuário
const mutation = useMutation({
  mutationFn: (playlistUrl: string) =>
    fetchPlaylist({ data: { url: playlistUrl } }),
});
```

### 6.2 Ações do Usuário

| Ação | Implementação |
|------|---------------|
| **Extrair** | Chama `mutation.mutate(url)` |
| **Copiar tudo** | `navigator.clipboard.writeText(videos.map(v => v.url).join("\n"))` |
| **Baixar .txt** | Cria `Blob` + `URL.createObjectURL` + clique em `<a download>` |

### 6.3 UX Considerações

- Mostrar **spinner de loading** durante `mutation.isPending`
- Exibir **mensagem de erro** em `mutation.isError` (mensagem vem do throw no server)
- Renderizar a **lista numerada** após sucesso (`mutation.data`)
- URLs devem ser **truncadas com ellipsis** na UI, mas copiadas inteiras
- Cada URL deve ser **clicável** (`<a target="_blank">`) para abrir no YouTube

---

## 7. Alternativas à Técnica de Regex

Se o regex `"videoId"` parar de funcionar (YouTube mudou o HTML), alternativas:

| Alternativa | Como | Prós | Contras |
|-------------|------|------|---------|
| **YouTube Data API v3** | `playlistItems.list` com `part=snippet` | Oficial, confiável, estruturado | Requer API Key, quota limitada, custo para grande volume |
| **ytInitialData** | Parsear `var ytInitialData = {...}` no HTML | JSON estruturado com todos os metadados | Mais complexo de extrair, também pode mudar |
| **Innertube API** | Chamar endpoints internos do YouTube | Mais dados, menos limitações | Não documentado, pode quebrar, pode violar ToS |
| **Bibliotecas: youtube-dl / yt-dlp** | Executar via subprocess | Extrai tudo confiavelmente | Não funciona em serverless (binário nativo); restrições de ToS |

---

## 8. Checklist de Implementação

- [ ] Validação da URL (deve conter `list=`)
- [ ] User-Agent de navegador no `fetch`
- [ ] Deduplicação de videoIds preservando ordem
- [ ] Tratamento de erros de rede (timeout, 429, 403)
- [ ] Limite de requisições por IP (rate limiting)
- [ ] Cache de resultados (opcional, para playlists repetidas)
- [ ] CORS configurado se frontend e backend estiverem em domínios diferentes
- [ ] Sanitização do input (evitar SSRF — não redirecionar para URLs arbitrárias)

---

## 9. Segurança

> ⚠️ **Nunca exponha a lógica de scraping diretamente no navegador.** O `fetch` para o YouTube deve sempre ser feito no servidor.

- Valide que a URL realmente aponta para `youtube.com` ou `youtu.be` antes de fazer o fetch
- Não siga redirecionamentos automaticamente (pode ser usado para SSRF)
- Limite o tamanho da resposta HTML (evitar memory exhaustion)
- Considere rate limiting por IP no backend

---

## 10. Resumo dos Regex

| Propósito | Regex |
|-----------|-------|
| Extrair `listId` | `\/[?&]list=([a-zA-Z0-9_-]+)/` |
| Extrair `videoId` | `/"videoId":"([a-zA-Z0-9_-]{11})"/g` |
| Extrair título | `/<title>([^<]*)<\/title>/` |

---

*Documento criado para referência técnica da funcionalidade de extração de playlists do YouTube.*
