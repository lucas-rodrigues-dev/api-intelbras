const express = require('express');
const router = express.Router();
const { makeCameraRequest } = require('../services/cameraService');
const fs = require('fs/promises');
const fsp = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { v7: uuidv7 } = require('uuid');
const { exec } = require('child_process');

const SNAPSHOT_DIR = path.join(__dirname, '..', 'snapshots');
const VIDEO_DIR = path.join(__dirname, '..', 'videos');
const FRAME_COUNT = 10;
const INTERVAL_MS = 1000;

const delay = (ms) => new Promise(res => setTimeout(res, ms));

// A única responsabilidade agora é tirar a foto, processar e salvar.
router.get('/snapshot', async (req, res) => {
  try {
    const url = `${process.env.CAMERA_IP}/cgi-bin/snapshot.cgi?channel=1`;

    // Busca e processa a imagem
    const response = await makeCameraRequest('GET', url);
    const originalImageBuffer = await response.buffer();
    const resizedImageBuffer = await sharp(originalImageBuffer)
      .resize({ width: 800 })
      .jpeg({ quality: 80 })
      .toBuffer();
    console.log(`[ROTA /snapshot] Imagem processada. Novo tamanho: ${resizedImageBuffer.length} bytes.`);

    // Salva a imagem com nome único
    const fileName = `${uuidv7()}.jpg`;
    const snapshotsDir = path.join(__dirname, '..', 'snapshots');
    await fs.mkdir(snapshotsDir, { recursive: true });
    const filePath = path.join(snapshotsDir, fileName);
    await fs.writeFile(filePath, resizedImageBuffer);
    console.log(`[ROTA /snapshot] Imagem salva com sucesso em: ${filePath}`);

    // Envia a imagem recém-criada como resposta
    res.setHeader('Content-Type', 'image/jpeg');
    res.send(resizedImageBuffer);

  } catch (error) {
    console.error(`[ROTA /snapshot] Erro:`, error.message);
    res.status(500).json({ message: 'Erro ao obter o snapshot da câmera.' });
  }
});

// Retorna a lista de TODOS os arquivos, ordenados do mais novo para o mais antigo.
router.get('/snapshots', async (req, res) => {
  try {
    const snapshotsDir = path.join(__dirname, '..', 'snapshots');
    await fs.mkdir(snapshotsDir, { recursive: true });

    const files = await fs.readdir(snapshotsDir);

    const fileDetails = await Promise.all(
      files.map(async file => {
        const filePath = path.join(snapshotsDir, file);
        const stats = await fs.stat(filePath);
        return { name: file, createdAt: stats.birthtime };
      })
    );

    // Ordena os arquivos do mais novo para o mais antigo
    fileDetails.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    // Pega os nomes de TODOS os arquivos
    const allFiles = fileDetails.map(file => file.name);

    res.status(200).json(allFiles);

  } catch (error) {
    console.error('[ROTA /snapshots] Erro ao listar snapshots:', error.message);
    res.status(500).json({ message: 'Erro ao listar os snapshots.' });
  }
});

router.post('/generate-video', async (req, res) => {
    try {
      const timestamp = Date.now();
      const sessionDir = path.join(SNAPSHOT_DIR, `session_${timestamp}`);
      await fsp.mkdir(sessionDir, { recursive: true });

      // Captura sequencial
      for (let i = 0; i < FRAME_COUNT; i++) {
        const response = await makeCameraRequest('GET', `${process.env.CAMERA_IP}/cgi-bin/snapshot.cgi?channel=1`);
        const buffer = await response.buffer();
        const fileName = path.join(sessionDir, `img${String(i).padStart(3, '0')}.jpg`);
        await fsp.writeFile(fileName, buffer);
        await delay(INTERVAL_MS);
      }

      // Gera o vídeo
      await fsp.mkdir(VIDEO_DIR, { recursive: true });
      const outputVideoPath = path.join(VIDEO_DIR, `video_${timestamp}.mp4`);
      const ffmpegCmd = `ffmpeg -y -framerate 1 -i ${sessionDir}/img%03d.jpg -c:v libx264 -r 25 -pix_fmt yuv420p ${outputVideoPath}`;

      exec(ffmpegCmd, async (error, stdout, stderr) => {
          if (error) {
            console.error('Erro ao gerar vídeo:', error);
            return res.status(500).json({ message: 'Erro ao gerar o vídeo.' })
          }
        console.log('Video Gerado:', outputVideoPath);
        return res.status(200).json({ fileName: path.basename(outputVideoPath) });
      });
    } catch (err) {
      console.error('Erro na geração de vídeo:', err);
      return res.status(500).json({ message: 'Erro interno ao gerar o vídeo' })
    }
});

router.get('/videos', async(req, res) => {
  try {
    await fsp.mkdir(VIDEO_DIR, { recursive: true });
    const files = await fsp.readdir(VIDEO_DIR);
    const videos = files.filter(f => f.endsWith('.mp4'));
    videos.sort((a, b) => fs.statSync(path.join(VIDEO_DIR, b)).birthtimeMs - fs.statSync(path.join(VIDEO_DIR, a)).birthtimeMs);
    res.status(200).json(videos);
  } catch (err) {
    console.error('Erro ao listar videos:', err);
    res.status(500).json({ message: 'Erro interno ao listar os videos' });
  }
})

router.get('/video-stream', async (req, res) => {
    try {
      const { channel = 1, subtype = 0 } = req.query;
      const url = `${process.env.CAMERA_IP}/cgi-bin/mjpg/video.cgi?channel=${channel}?subtype=${subtype}`
      console.log(`Video Stream - Iniciando proxy para o stream: ${url}`);

      // Chama o serviço, que lida com a autenticação Digest
      const cameraResponse = await makeCameraRequest('GET', url);

      // Pega o cabeçalho 'Content-Type' da resposta da câmera
      // Ele será algo como 'multipart/x-mixed-replace; boundary=--myboundary'
      // É essencial para o navegador entender o stream
      const contentType = cameraResponse.headers.get('content-type');

      // Define os cabeçalhos da nossa resposta para o frontend, repassando o Content-Type
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      cameraResponse.body.pipe(res);
  } catch (error) {
    console.error('Video Stream - Erro ao iniciar o stream:', error.message)
    if (!res.headersSent) {
      res.status(500).json({ message: 'Erro ao iniciar o stream de video' });
    }
  }
});

module.exports = router;
