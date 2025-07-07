const express = require('express');
const router = express.Router();
const { makeCameraRequest } = require('../services/cameraService');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { v7: uuidv7 } = require('uuid');
const { exec } = require('child_process');

const SNAPSHOT_DIR = path.join(__dirname, '..', 'snapshots');
const VIDEO_DIR = path.join(__dirname, '..', 'videos');

// Captura 30 frames em 3 segundos (10 frames por segundo)
const FRAME_COUNT = 30;
const INTERVAL_MS = 100;

const delay = (ms) => new Promise(res => setTimeout(res, ms));

router.get('/snapshot', async (req, res) => {
  try {
    const url = `${process.env.CAMERA_IP}/cgi-bin/snap shot.cgi?channel=1`;
    const response = await makeCameraRequest('GET', url);
    const originalImageBuffer = await response.buffer();
    const resizedImageBuffer = await sharp(originalImageBuffer)
      .resize({ width: 800 })
      .jpeg({ quality: 80 })
      .toBuffer();
    console.log(`[ROTA /snapshot] Imagem processada. Novo tamanho: ${resizedImageBuffer.length} bytes.`);
    const fileName = `${uuidv7()}.jpg`;
    const snapshotsDir = path.join(__dirname, '..', 'snapshots');

    await fsp.mkdir(snapshotsDir, { recursive: true });
    const filePath = path.join(snapshotsDir, fileName);

    await fsp.writeFile(filePath, resizedImageBuffer);
    console.log(`[ROTA /snapshot] Imagem salva com sucesso em: ${filePath}`);
    res.setHeader('Content-Type', 'image/jpeg');
    res.send(resizedImageBuffer);
  } catch (error) {
    console.error(`[ROTA /snapshot] Erro:`, error.message);
    res.status(500).json({ message: 'Erro ao obter o snapshot da câmera.' });
  }
});

router.get('/snapshots', async (req, res) => {
  try {
    const snapshotsDir = path.join(__dirname, '..', 'snapshots');
    await fsp.mkdir(snapshotsDir, { recursive: true });
    const files = await fsp.readdir(snapshotsDir);

    const fileDetails = await Promise.all(
      files.map(async file => {
        const filePath = path.join(snapshotsDir, file);
        try {
          const stats = await fsp.stat(filePath);
          // Verifica se o item é um ficheiro e não uma pasta
          if (stats.isFile()) {
            return { name: file, createdAt: stats.birthtime };
          }
          return null;
        } catch (err) {
          console.error(`Não foi possivel ler os detalhes do item: ${file}`, err);
          return null;
        }
      })
    );

    // Filtra os itens que são diretorios (que agora são null)
    const validFiles = fileDetails.filter(file => file !== null);

    // Ordena apenas os ficheiros válidos
    validFiles.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    // Pega os nomes dos ficheiros
    const allFileNames = validFiles.map(file => file.name);
    res.status(200).json(allFileNames);

  } catch (error) {
    console.error('[ROTA /snapshots] Erro ao listar snapshots:', error.message);
    res.status(500).json({ message: 'Erro ao listar os snapshots.' });
  }
});

// Rota de Geração de Vídeo com correções
router.post('/generate-video', async (req, res) => {
    try {
      const timestamp = Date.now();
      const sessionDir = path.join(SNAPSHOT_DIR, `session_${timestamp}`);
      await fsp.mkdir(sessionDir, { recursive: true });
      console.log(`FFMPEG - A capturar ${FRAME_COUNT} frames...`);
      for (let i = 0; i < FRAME_COUNT; i++) {
        const response = await makeCameraRequest('GET', `${process.env.CAMERA_IP}/cgi-bin/snapshot.cgi?channel=1`);
        const buffer = await response.buffer();
        const fileName = path.join(sessionDir, `img${String(i).padStart(3, '0')}.jpg`);
        await fsp.writeFile(fileName, buffer);
        await delay(INTERVAL_MS);
      }
      console.log('FFMPEG - Captura de frames finalizada.');
      await fsp.mkdir(VIDEO_DIR, { recursive: true });
      const outputVideoName = `video_${timestamp}.mp4`;
      const outputVideoPath = path.join(VIDEO_DIR, outputVideoName);
      const ffmpegCmd = `ffmpeg -y -framerate 10 -i ${sessionDir}/img%03d.jpg -c:v libx264 -r 25 -pix_fmt yuv420p ${outputVideoPath}`;
      exec(ffmpegCmd, async (error, stdout, stderr) => {
        await fsp.rm(sessionDir, { recursive: true, force: true });
        console.log('FFMPEG - Pasta de frames temporários removida');
        if (error) {
          console.error('Erro ao gerar vídeo:', error);
          return res.status(500).json({ message: 'Erro ao gerar o vídeo.' });
        }
        console.log('Vídeo Gerado:', outputVideoPath);
        return res.status(201).json({ fileName: outputVideoName });
      });
    } catch (err) {
      console.error('Erro na geração de vídeo:', err);
      return res.status(500).json({ message: 'Erro interno ao gerar o vídeo' });
    }
});

// Rota para Listar Vídeos com correções
router.get('/videos', async(req, res) => {
  try {
    await fsp.mkdir(VIDEO_DIR, { recursive: true });
    const files = await fsp.readdir(VIDEO_DIR);
    const videos = files.filter(f => f.endsWith('.mp4'));
    videos.sort((a, b) => fs.statSync(path.join(VIDEO_DIR, b)).birthtimeMs - fs.statSync(path.join(VIDEO_DIR, a)).birthtimeMs);
    res.status(200).json(videos);
  } catch (err) {
    console.error('Erro ao listar vídeos:', err);
    res.status(500).json({ message: 'Erro interno ao listar os vídeos' });
  }
});

// Rota para Servir Vídeos (sem alterações, pois usa métodos síncronos do 'fs')
router.get('/videos/:fileName', (req, res) => {
  try {
      const { fileName } = req.params;
      const videoPath = path.join(VIDEO_DIR, fileName);
      if (!fs.existsSync(videoPath)) {
        return res.status(404).send('Vídeo não encontrado.');
      }
      const stat = fs.statSync(videoPath);
      const fileSize = stat.size;
      const range = req.headers.range;
      if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(videoPath, { start, end });
        const head = {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': 'video/mp4',
        };
        res.writeHead(206, head);
        file.pipe(res); // Envia o pedaço do vídeo para o navegador
      } else {
        const head = {
          'Content-Length': fileSize,
          'Content-Type': 'video/mp4',
        };
        res.writeHead(200, head);
        fs.createReadStream(videoPath).pipe(res); // Envia o vídeo inteiro
      }
    } catch (error) {
      console.error(`[ROTA /videos/:fileName] Erro ao servir o vídeo:`, error);
      res.status(500).send('Erro ao servir o vídeo.');
    }
  });


// Rota de Exclusão de Snapshots com correções
router.delete('/snapshots/:fileName', async (req, res) => {
    try {
      const { fileName } = req.params;
      const snapshotsDir = path.join(__dirname, '..', 'snapshots');
      const filePath = path.join(snapshotsDir, fileName);
      if (path.dirname(filePath) !== snapshotsDir) {
        return res.status(400).json({ message: 'Caminho de ficheiro inválido' });
      }
      console.log(`Rota Delete - Pedido recebido para deletar: ${fileName}`);
      await fsp.unlink(filePath);
      console.log(`Rota Delete - Ficheiro deletado com sucesso: ${fileName}`);
      res.status(200).json({ message: `Ficheiro ${fileName} deletado com sucesso` });
    } catch (error) {
      if (error.code === 'ENOENT') {
        return res.status(404).json({ message: 'Ficheiro não encontrado' });
      }
      console.error('Rota Delete - Erro ao deletar o snapshot:', error.message);
      res.status(500).json({ message: 'Erro ao deletar o snapshot.' });
    }
});

module.exports = router;
