import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import apiRouter from './api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, '..', 'client', 'dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.use('/api', apiRouter);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distDir, 'index.html'));
    }
    next();
  });
} else {
  app.get('/', (req, res) => {
    res
      .status(200)
      .type('text/plain')
      .send('Nova API is running, but the client is not built yet.\n\nRun "npm run dev" for development, or "npm run build" then "npm start".\n');
  });
}

app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error.' });
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`Nova server → http://localhost:${port}`);
});
