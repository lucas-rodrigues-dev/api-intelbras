require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path')
const cameraRoutes = require('./Routes/cameraRoutes');

const app = express();

app.use(cors());
app.use(express.json());

// Serve os arquivos da pasta "snapshots" publicamente na rotda '/snapshots'
app.use('/snapshots', express.static(path.join(__dirname, 'snapshots')));

// Direciona o tráfego para a rota correta
app.use('/api/cameras', cameraRoutes);

app.get('/', (req, res) => {
  res.send("API Das Câmeras Está Funcionando Corretamente ✅")
});

const PORT = 5135;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`--- Servidor rodando na porta ${PORT} ---`);
});
