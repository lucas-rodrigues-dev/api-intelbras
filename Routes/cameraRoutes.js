const express = require("express");
const router = express.Router();
const { makeCameraRequest } = require("../services/cameraService");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const sharp = require("sharp");
const ffmpegPath = require("ffmpeg-static");
const ffmpeg = require("fluent-ffmpeg");
const { v7: uuidv7 } = require("uuid");
const { exec } = require("child_process");

// Define o caminho do binário do FFmpeg
ffmpeg.setFfmpegPath(ffmpegPath);

const SNAPSHOT_DIR = path.join(__dirname, "..", "snapshots");
const VIDEO_DIR = path.join(__dirname, "..", "videos");
const HLS_DIR = path.join(__dirname, "..", "hls");

if (!fs.existsSync(SNAPSHOT_DIR))
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
if (!fs.existsSync(VIDEO_DIR)) fs.mkdirSync(VIDEO_DIR, { recursive: true });
if (!fs.existsSync(HLS_DIR)) fs.mkdirSync(HLS_DIR, { recursive: true });

const delay = (ms) => new Promise((res) => setTimeout(res, ms));

router.get("/snapshot", async (req, res) => {
    try {
        const url = `${process.env.CAMERA_IP}/cgi-bin/snapshot.cgi?channel=1`;
        const response = await makeCameraRequest("GET", url);
        const originalImageBuffer = await response.buffer();
        const resizedImageBuffer = await sharp(originalImageBuffer)
            .resize({ width: 800 })
            .jpeg({ quality: 80 })
            .toBuffer();

        const fileName = `${uuidv7()}.jpg`;
        const filePath = path.join(SNAPSHOT_DIR, fileName);
        await fsp.writeFile(filePath, resizedImageBuffer);
        console.log(`[ROTA /snapshot] Imagem salva em: ${filePath}`);

        res.setHeader("Content-Type", "image/jpeg");
        res.send(resizedImageBuffer);
    } catch (error) {
        console.error(`[ROTA /snapshot] Erro:`, error.message);
        res.status(500).json({
            message: "Erro ao obter o snapshot da câmara.",
        });
    }
});

router.get("/snapshots", async (req, res) => {
    try {
        const snapshotsDir = path.join(__dirname, "..", "snapshots");
        await fsp.mkdir(snapshotsDir, { recursive: true });
        const files = await fsp.readdir(snapshotsDir);

        const fileDetails = await Promise.all(
            files.map(async (file) => {
                const filePath = path.join(snapshotsDir, file);
                try {
                    const stats = await fsp.stat(filePath);
                    if (stats.isFile()) {
                        return { name: file, createdAt: stats.birthtime };
                    }
                    return null;
                } catch (err) {
                    console.error(
                        `Não foi possivel ler os detalhes do item: ${file}`,
                        err,
                    );
                    return null;
                }
            }),
        );

        const validFiles = fileDetails.filter((file) => file !== null);

        validFiles.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );

        const allFileNames = validFiles.map((file) => file.name);
        res.status(200).json(allFileNames);
    } catch (error) {
        console.error(
            "[ROTA /snapshots] Erro ao listar snapshots:",
            error.message,
        );
        res.status(500).json({ message: "Erro ao listar os snapshots." });
    }
});

router.post("/generate-video", async (req, res) => {
    const FRAME_COUNT = 200;
    const INTERVAL_MS = 100;
    const timestamp = Date.now();
    const sessionDir = path.join(SNAPSHOT_DIR, `session_${timestamp}`);

    try {
        await fsp.mkdir(sessionDir, { recursive: true });
        console.log(`[FFMPEG] A capturar ${FRAME_COUNT} frames...`);
        for (let i = 0; i < FRAME_COUNT; i++) {
            const response = await makeCameraRequest(
                "GET",
                `${process.env.CAMERA_IP}/cgi-bin/snapshot.cgi?channel=1`,
            );
            const buffer = await response.buffer();
            await fsp.writeFile(
                path.join(sessionDir, `img${String(i).padStart(3, "0")}.jpg`),
                buffer,
            );
            await delay(INTERVAL_MS);
        }
        console.log("[FFMPEG] Captura de frames finalizada.");

        const outputVideoName = `video_${timestamp}.mp4`;
        const outputVideoPath = path.join(VIDEO_DIR, outputVideoName);

        ffmpeg(`${sessionDir}/img%03d.jpg`)
            .inputOptions(["-framerate 10"])
            .outputOptions([
                "-c:v",
                "libx264",
                "-r",
                "30",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
            ])
            .on("end", async () => {
                console.log("Vídeo Gerado:", outputVideoPath);
                await fsp.rm(sessionDir, { recursive: true, force: true });
                console.log("[FFMPEG] Pasta de frames temporários removida");
                res.status(201).json({ fileName: outputVideoName }); // Responda aqui quando o vídeo estiver pronto
            })
            .on("error", async (err) => {
                console.error("Erro ao gerar vídeo:", err);
                await fsp.rm(sessionDir, { recursive: true, force: true });
                console.log(
                    "[FFMPEG] Pasta de frames temporários removida devido a erro",
                );
                if (!res.headersSent) {
                    // Evita erro de "Headers already sent"
                    res.status(500).json({ message: "Erro ao gerar o vídeo." });
                }
            })
            .save(outputVideoPath);
    } catch (err) {
        console.error("Erro na geração de vídeo:", err);
        if (fs.existsSync(sessionDir)) {
            await fsp.rm(sessionDir, { recursive: true, force: true });
        }
        if (!res.headersSent) {
            return res
                .status(500)
                .json({ message: "Erro interno ao gerar o vídeo" });
        }
    }
});

router.get("/videos", async (req, res) => {
    try {
        await fsp.mkdir(VIDEO_DIR, { recursive: true });
        const files = await fsp.readdir(VIDEO_DIR);
        const videos = files.filter((f) => f.endsWith(".mp4"));
        videos.sort(
            (a, b) =>
                fs.statSync(path.join(VIDEO_DIR, b)).birthtimeMs -
                fs.statSync(path.join(VIDEO_DIR, a)).birthtimeMs,
        );
        res.status(200).json(videos);
    } catch (err) {
        console.error("Erro ao listar vídeos:", err);
        res.status(500).json({ message: "Erro interno ao listar os vídeos" });
    }
});

router.get("/videos/:fileName", (req, res) => {
    try {
        const { fileName } = req.params;
        const videoPath = path.join(VIDEO_DIR, fileName);
        if (!fs.existsSync(videoPath)) {
            return res.status(404).send("Vídeo não encontrado.");
        }
        const stat = fs.statSync(videoPath);
        const fileSize = stat.size;
        const range = req.headers.range;
        if (range) {
            const parts = range.replace(/bytes=/, "").split("-");
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunksize = end - start + 1;
            const file = fs.createReadStream(videoPath, { start, end });
            const head = {
                "Content-Range": `bytes ${start}-${end}/${fileSize}`,
                "Accept-Ranges": "bytes",
                "Content-Length": chunksize,
                "Content-Type": "video/mp4",
            };
            res.writeHead(206, head);
            file.pipe(res);
        } else {
            const head = {
                "Content-Length": fileSize,
                "Content-Type": "video/mp4",
            };
            res.writeHead(200, head);
            fs.createReadStream(videoPath).pipe(res);
        }
    } catch (error) {
        console.error(
            `[ROTA /videos/:fileName] Erro ao servir o vídeo:`,
            error,
        );
        res.status(500).send("Erro ao servir o vídeo.");
    }
});

router.delete("/snapshots/:fileName", async (req, res) => {
    try {
        const { fileName } = req.params;
        const snapshotsDir = path.join(__dirname, "..", "snapshots");
        const filePath = path.join(snapshotsDir, fileName);
        if (path.dirname(filePath) !== snapshotsDir) {
            return res
                .status(400)
                .json({ message: "Caminho de ficheiro inválido" });
        }
        console.log(`Rota Delete - Pedido recebido para deletar: ${fileName}`);
        await fsp.unlink(filePath);
        console.log(`Rota Delete - Ficheiro deletado com sucesso: ${fileName}`);
        res.status(200).json({
            message: `Ficheiro ${fileName} deletado com sucesso`,
        });
    } catch (error) {
        if (error.code === "ENOENT") {
            return res.status(404).json({ message: "Ficheiro não encontrado" });
        }
        console.error(
            "Rota Delete - Erro ao deletar o snapshot:",
            error.message,
        );
        res.status(500).json({ message: "Erro ao deletar o snapshot." });
    }
});

if (!fs.existsSync(HLS_DIR)) {
    fs.mkdirSync(HLS_DIR, { recursive: true });
}

let ffmpegProcess = null;

// Rota para iniciar a transmissão ao vivo da câmera
router.get("/start-stream", async (req, res) => {
    if (ffmpegProcess) {
        return res.status(200).json({ message: "Stream já está em execução." });
    }

    const cameraIpOnly = process.env.CAMERA_IP.replace("http://", ""); // Assegure que as credenciais são passadas na URL RTSP se a câmera exigir autenticação
    const rtspUrl = `rtsp://${process.env.CAMERA_USER}:${process.env.CAMERA_PASSWORD}@${cameraIpOnly}/cam/realmonitor?channel=1&subtype=1`;

    console.log(`[FFMPEG] A iniciar a conversão do stream: ${rtspUrl}`);

    try {
        // Limpa diretório HLS antes de iniciar um novo stream
        if (fs.existsSync(HLS_DIR)) {
            await fsp.rm(HLS_DIR, { recursive: true, force: true });
            console.log("[FFMPEG] Diretório HLS limpo.");
        }
        await fsp.mkdir(HLS_DIR, { recursive: true });

        ffmpegProcess = ffmpeg(rtspUrl)
            .addInputOption("-rtsp_transport", "tcp")
            .outputOptions([
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-c:a",
                "aac",
                "-f",
                "hls",
                "-hls_time",
                "2",
                "-hls_list_size",
                "5",
                "-hls_flags",
                "delete_segments",
                "-start_number",
                "1",
                "-hls_playlist_type",
                "event",
                "-hls_base_url",
                `/api/cameras/stream/`, // Adicione esta linha!
            ])
            .on("start", (cmd) => console.log("[FFMPEG] Iniciado:", cmd))
            .on("error", async (err, stdout, stderr) => {
                console.error("[FFMPEG] Erro no stream:", err.message);
                console.error("[FFMPEG] FFmpeg stdout:\n", stdout);
                console.error("[FFMPEG] FFmpeg stderr:\n", stderr);
                ffmpegProcess = null; // Limpa os arquivos HLS em caso de erro
                if (fs.existsSync(HLS_DIR)) {
                    await fsp
                        .rm(HLS_DIR, { recursive: true, force: true })
                        .catch((e) =>
                            console.error("Erro ao limpar HLS_DIR no erro:", e),
                        );
                }
            })
            .on("end", async () => {
                console.log("[FFMPEG] Stream finalizado.");
                ffmpegProcess = null; // Limpa os arquivos HLS quando o stream termina
                if (fs.existsSync(HLS_DIR)) {
                    await fsp
                        .rm(HLS_DIR, { recursive: true, force: true })
                        .catch((e) =>
                            console.error(
                                "Erro ao limpar HLS_DIR no final:",
                                e,
                            ),
                        );
                }
            })
            .output(path.join(HLS_DIR, "index.m3u8"))
            .run();

        res.status(200).json({ message: "Stream Iniciado" });
    } catch (error) {
        console.error(
            "[ROTA /start-stream] Erro ao iniciar o stream:",
            error.message,
        );
        res.status(500).json({ message: "Erro ao iniciar o stream de video." });
    }
});

router.use("/stream", express.static(HLS_DIR));

module.exports = router;
