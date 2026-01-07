const express = require('express');
const { Pool } = require('pg');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const multer = require('multer');
const cors = require('cors');
require('dotenv').config();

const app = express();

// --- MIDDLEWARES ---
app.use(cors()); 
app.use(express.json()); 

// --- CONEXIÓN A POSTGRESQL (RENDER) ---
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

pool.connect((err) => {
    if (err) console.error('❌ Error de conexión a la DB:', err.stack);
    else console.log('✅ Conectado a PostgreSQL en la nube');
});

// --- CONFIGURACIÓN DE CLOUDINARY ---
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const storage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'control_vehicular',
        allowed_formats: ['jpg', 'png', 'jpeg', 'webp']
    }
});
const upload = multer({ storage: storage });

// --- RUTA 1: LOGIN (TEXTO PLANO - SIN CIFRADO) ---
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    
    // Limpieza de espacios y posibles comillas accidentales
    const userClean = username ? username.toString().replace(/"/g, '').trim() : "";
    const passClean = password ? password.toString().replace(/"/g, '').trim() : "";

    console.log(`🔑 Intento de login: [${userClean}]`);

    try {
        // Buscamos al usuario limpiando también la DB por si acaso
        const query = `SELECT * FROM usuarios WHERE REPLACE(username, '"', '') = $1`;
        const result = await pool.query(query, [userClean]);
        
        if (result.rows.length === 0) {
            console.log("❌ Usuario no existe en la base de datos");
            return res.status(401).json({ error: "Usuario no encontrado" });
        }

        const usuario = result.rows[0];
        const dbPassword = usuario.password.toString().replace(/"/g, '').trim();

        // Comparación directa de texto
        if (passClean === dbPassword) {
            console.log("✅ Acceso concedido");
            const rolClean = usuario.rol.toString().replace(/"/g, '').trim();
            res.json({ mensaje: "Bienvenido", rol: rolClean });
        } else {
            console.log(`❌ Password incorrecto. Recibido: [${passClean}], DB tiene: [${dbPassword}]`);
            res.status(401).json({ error: "Contraseña incorrecta" });
        }
    } catch (err) {
        console.error("🔥 Error en Login:", err.message);
        res.status(500).json({ error: "Error en el servidor" });
    }
});

// --- RUTA 2: GUARDAR REPORTE (TÉCNICO) ---
app.post('/api/reporte', upload.array('fotos', 2), async (req, res) => {
    try {
        const { placa } = req.body;
        console.log("📥 Recibiendo reporte para placa:", placa);

        if (!req.files || req.files.length < 2) {
            console.log("❌ Error: Faltan archivos (se recibieron " + (req.files ? req.files.length : 0) + ")");
            return res.status(400).json({ error: "Debes subir ambas fotos obligatoriamente" });
        }

        const urlVehiculo = req.files[0].path;
        const urlTablero = req.files[1].path;
        const placaLimpia = placa.toString().replace(/"/g, '').trim().toUpperCase();

        const query = 'INSERT INTO reportes (placa, foto_vehiculo, foto_tablero) VALUES ($1, $2, $3)';
        await pool.query(query, [placaLimpia, urlVehiculo, urlTablero]);

        console.log("✅ Reporte guardado con éxito para:", placaLimpia);
        res.json({ mensaje: "Reporte guardado con éxito" });

    } catch (err) {
        console.error("🔥 ERROR AL GUARDAR REPORTE:", err.message);
        res.status(500).json({ error: "Error al guardar en base de datos: " + err.message });
    }
});

// --- RUTA 3: OBTENER REPORTES (JEFE) ---
app.get('/api/reportes', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM reportes ORDER BY fecha DESC');
        res.json(result.rows);
    } catch (err) {
        console.error("🔥 Error al obtener reportes:", err.message);
        res.status(500).json({ error: "Error al obtener datos" });
    }
});

// --- INICIAR SERVIDOR ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Servidor operativo en puerto ${PORT}`);
    console.log(`📡 Esperando peticiones...`);
});