const express = require('express');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DOWNLOADS_DIR = path.join(__dirname, 'downloads');

if (!fs.existsSync(DOWNLOADS_DIR)) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

function detectWindowsUsers() {
  try {
    const usersDir = '/mnt/c/Users';
    if (fs.existsSync(usersDir)) {
      return fs.readdirSync(usersDir)
        .filter(u => u !== 'Public' && u !== 'Default' && u !== 'Default User' && u !== 'All Users')
        .filter(u => {
          const stat = fs.statSync(path.join(usersDir, u));
          return stat.isDirectory();
        });
    }
  } catch {}
  return [];
}

function getQuickPaths() {
  const users = detectWindowsUsers();
  const paths = [];

  if (fs.existsSync('/mnt')) {
    const drives = fs.readdirSync('/mnt').filter(d => d.length === 1);
    paths.push({ label: 'Drives', paths: drives.map(d => ({ label: d.toUpperCase() + ':\\', path: '/mnt/' + d })) });
  }

  if (users.length > 0) {
    const user = users[0];
    const common = [
      { label: 'Downloads', path: '/mnt/c/Users/' + user + '/Downloads' },
      { label: 'Música', path: '/mnt/c/Users/' + user + '/Music' },
      { label: 'Desktop', path: '/mnt/c/Users/' + user + '/Desktop' },
      { label: 'Documentos', path: '/mnt/c/Users/' + user + '/Documents' },
    ].filter(p => fs.existsSync(p.path));
    paths.push({ label: users.length === 1 ? user : 'Usuários', paths: common });
  }

  return paths;
}

app.get('/api/quick-paths', (req, res) => {
  res.json(getQuickPaths());
});

app.get('/api/browse', (req, res) => {
  const requestedPath = req.query.path || (fs.existsSync('/mnt') ? '/mnt' : '/');
  const resolved = path.resolve(requestedPath);

  if (!resolved.startsWith('/')) {
    return res.status(400).json({ error: 'Caminho inválido' });
  }

  try {
    const entries = fs.readdirSync(resolved, { withFileTypes: true });
    const directories = entries
      .filter(e => e.isDirectory())
      .map(e => ({
        name: e.name,
        path: path.join(resolved, e.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const parentPath = resolved === '/' ? null : path.dirname(resolved);

    res.json({ currentPath: resolved, parentPath, directories });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao ler diretório: ' + err.message });
  }
});

function downloadUrl(videoUrl, outputDir) {
  return new Promise((resolve, reject) => {
    const outputTemplate = path.join(outputDir, '%(title)s.%(ext)s');

    const yt = spawn('yt-dlp', [
      '-f', 'bestaudio/best',
      '--js-runtimes', 'node:/usr/local/bin/node',
      '--remote-components', 'ejs:github',
      '--extract-audio',
      '--audio-format', 'mp3',
      '--audio-quality', '192K',
      '-o', outputTemplate,
      '--no-playlist',
      '--print', 'after_move:filepath',
      videoUrl,
    ]);

    let outputFile = '';
    let stderr = '';

    yt.stdout.on('data', (data) => {
      outputFile += data.toString();
    });

    yt.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    yt.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(stderr || 'Erro ao baixar'));
      }
      const filePath = outputFile.trim();
      if (!filePath || !fs.existsSync(filePath)) {
        return reject(new Error('Arquivo não encontrado após download'));
      }
      resolve(filePath);
    });

    yt.on('error', reject);
  });
}

app.post('/download', async (req, res) => {
  const videoUrl = req.body.url?.trim();
  const dir = req.body.dir?.trim();

  if (!videoUrl) {
    return res.status(400).send('URL do YouTube é obrigatória.');
  }

  if (dir) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const filePath = await downloadUrl(videoUrl, dir);
      res.json({ success: true, file: path.basename(filePath), path: filePath });
    } catch (err) {
      console.error('Download error:', err.message);
      res.status(500).json({ success: false, error: err.message });
    }
  } else {
    try {
      const filePath = await downloadUrl(videoUrl, DOWNLOADS_DIR);
      const safeName = crypto.randomBytes(8).toString('hex') + '.mp3';
      const safePath = path.join(DOWNLOADS_DIR, safeName);
      fs.renameSync(filePath, safePath);
      res.download(safePath, (err) => {
        fs.unlink(safePath, () => {});
        if (err) console.error('Erro ao enviar arquivo:', err);
      });
    } catch (err) {
      console.error('Download error:', err.message);
      res.status(500).send('Erro ao baixar o áudio. Verifique o link e tente novamente.');
    }
  }
});

app.post('/download-list', async (req, res) => {
  const urlsText = req.body.urls?.trim();
  const dir = req.body.dir?.trim();

  if (!urlsText) {
    return res.status(400).json({ success: false, error: 'Lista de URLs é obrigatória.' });
  }

  if (!dir) {
    return res.status(400).json({ success: false, error: 'Pasta de destino é obrigatória para download em lote.' });
  }

  const urls = urlsText.split('\n').map(u => u.trim()).filter(u => u.length > 0);

  if (urls.length === 0) {
    return res.status(400).json({ success: false, error: 'Nenhuma URL válida encontrada.' });
  }

  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Não foi possível criar a pasta: ' + dir });
  }

  const results = { success: [], errors: [] };

  for (const url of urls) {
    try {
      const filePath = await downloadUrl(url, dir);
      results.success.push({ url, file: path.basename(filePath), path: filePath });
    } catch (err) {
      results.errors.push({ url, error: err.message });
    }
  }

  res.json({ successCount: results.success.length, errorCount: results.errors.length, results });
});

app.post('/api/extract-playlist', async (req, res) => {
  const url = req.body.url?.trim();

  if (!url) {
    return res.status(400).json({ error: 'URL da playlist é obrigatória.' });
  }

  const listMatch = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (!listMatch) {
    return res.status(400).json({ error: 'URL de playlist inválida — parâmetro list= não encontrado.' });
  }

  const listId = listMatch[1];

  try {
    const response = await fetch(`https://www.youtube.com/playlist?list=${listId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!response.ok) {
      return res.status(502).json({ error: 'Erro ao acessar YouTube: ' + response.status });
    }

    const html = await response.text();

    if (html.length > 10 * 1024 * 1024) {
      return res.status(502).json({ error: 'Resposta muito grande do YouTube' });
    }

    const videoRegex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
    const ids = new Set();
    const order = [];
    let match;

    while ((match = videoRegex.exec(html)) !== null) {
      if (!ids.has(match[1])) {
        ids.add(match[1]);
        order.push(match[1]);
      }
    }

    if (order.length === 0) {
      return res.status(404).json({ error: 'Nenhum vídeo encontrado na playlist.' });
    }

    const titleMatch = html.match(/<title>([^<]*)<\/title>/);
    const title = titleMatch
      ? titleMatch[1].replace(/ - YouTube$/, '').trim()
      : 'Playlist';

    const videos = order.map(id => ({
      id,
      url: `https://www.youtube.com/watch?v=${id}&list=${listId}`,
    }));

    res.json({ title, listId, videos });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao processar playlist: ' + err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Music Downloader rodando em http://localhost:${PORT}`);
});
