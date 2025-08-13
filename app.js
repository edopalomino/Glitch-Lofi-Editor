// Estado global de la aplicación
const state = {
    originalImage: null,
    canvas: null,
    ctx: null,
    isProcessing: false,
    animationFrame: null
};

// Valores por defecto de los filtros
const defaultFilters = {
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    tint: 0,
    fade: 0,
    grain: 0,
    vignette: 0,
    vignetteSize: 1,
    blur: 0,
    lightLeak: 0,
    lightLeakAngle: 45,
    rgbSplit: 0,
    scanlines: 0,
    sliceShift: 0,
    sliceFreq: 50,
    datablending: 0
};

// Presets predefinidos para acceso rápido (0-4)
const presets = [
    { ...defaultFilters } // 0: Reset
];

// Inicialización cuando el DOM está listo
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
    setupEventListeners();
    setupKeyboardShortcuts();
    setupAccessibility();
});

function initializeApp() {
    // Obtener referencias del canvas
    state.canvas = document.getElementById('mainCanvas');
    state.ctx = state.canvas.getContext('2d');
    
    // Configurar canvas para mejor calidad
    state.ctx.imageSmoothingEnabled = true;
    state.ctx.imageSmoothingQuality = 'high';
}

function setupEventListeners() {
    // Botones principales
    document.getElementById('loadBtn').addEventListener('click', () => {
        document.getElementById('fileInput').click();
    });
    
    document.getElementById('resetBtn').addEventListener('click', resetFilters);
    document.getElementById('randomBtn').addEventListener('click', applyRandomPreset);
    document.getElementById('downloadBtn').addEventListener('click', downloadImage);
    
    // Input de archivo
    document.getElementById('fileInput').addEventListener('change', handleFileSelect);
    
    // Drag & Drop
    const uploadArea = document.getElementById('uploadArea');
    uploadArea.addEventListener('click', () => {
        document.getElementById('fileInput').click();
    });
    
    uploadArea.addEventListener('dragover', handleDragOver);
    uploadArea.addEventListener('dragleave', handleDragLeave);
    uploadArea.addEventListener('drop', handleFileDrop);
    
    // Controles de filtros
    setupFilterControls();
    
    // Selector de formato de exportación
    document.getElementById('exportFormat').addEventListener('change', (e) => {
        const qualityGroup = document.getElementById('qualityGroup');
        qualityGroup.style.display = e.target.value === 'jpeg' ? 'block' : 'none';
    });
    
    // Botones de presets
    document.querySelectorAll('.preset-btn').forEach((btn, index) => {
        btn.addEventListener('click', () => applyPreset(index));
    });
}

function setupFilterControls() {
    // Configurar todos los sliders de filtros
    Object.keys(defaultFilters).forEach(filterName => {
        const slider = document.getElementById(filterName);
        if (slider) {
            // Asegurar que el slider solo maneje valores enteros
            slider.step = '1';

            const valueDisplay = slider.parentElement.querySelector('.control-value');

            // Actualizar display del valor
            slider.addEventListener('input', (e) => {
                const roundedValue = Math.round(e.target.value);
                valueDisplay.textContent = roundedValue;
                slider.value = roundedValue; // Asegurar que el valor del slider sea entero
            });

            // Aplicar filtros en tiempo real (con throttling)
            slider.addEventListener('input', throttle(() => {
                if (state.originalImage) {
                    applyFilters();
                }
            }, 16));
        }
    });

    // Control especial para quality
    const qualitySlider = document.getElementById('quality');
    const qualityDisplay = qualitySlider.parentElement.querySelector('.control-value');
    qualitySlider.step = '1'; // Asegurar que solo maneje valores enteros
    qualitySlider.addEventListener('input', (e) => {
        const roundedValue = Math.round(e.target.value);
        qualityDisplay.textContent = roundedValue;
        qualitySlider.value = roundedValue; // Asegurar que el valor del slider sea entero
    });
}

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Evitar interferir con campos de entrada
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
        
        const key = e.key.toLowerCase();
        
        switch (key) {
            case 'r':
                e.preventDefault();
                resetFilters();
                break;
            case 'd':
                e.preventDefault();
                if (state.originalImage) downloadImage();
                break;
            case '0':
            case '1':
            case '2':
            case '3':
            case '4':
                e.preventDefault();
                applyPreset(parseInt(key));
                break;
        }
    });
}

function setupAccessibility() {
    // Mejorar navegación por teclado
    const sliders = document.querySelectorAll('.slider');
    sliders.forEach(slider => {
        slider.addEventListener('focus', () => {
            slider.parentElement.style.outline = '2px solid var(--accent)';
        });
        
        slider.addEventListener('blur', () => {
            slider.parentElement.style.outline = 'none';
        });
    });
}

// Manejo de archivos
function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) {
        loadImage(file);
    }
}

function handleDragOver(e) {
    e.preventDefault();
    e.currentTarget.classList.add('dragover');
}

function handleDragLeave(e) {
    e.currentTarget.classList.remove('dragover');
}

function handleFileDrop(e) {
    e.preventDefault();
    e.currentTarget.classList.remove('dragover');
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        loadImage(files[0]);
    }
}

async function loadImage(file) {
    // Validar tipo de archivo
    if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
        return;
    }

    // Validar tamaño (10MB máximo)
    if (file.size > 10 * 1024 * 1024) {
        return;
    }

    try {
        // Crear imagen con corrección EXIF
        const img = new Image();
        img.onload = async () => {
            try {
                // Usar createImageBitmap para corrección automática de orientación EXIF
                let bitmap;
                try {
                    bitmap = await createImageBitmap(img, { 
                        imageOrientation: 'from-image' 
                    });
                } catch (e) {
                    // Fallback si no soporta imageOrientation
                    bitmap = await createImageBitmap(img);
                }

                // Escalar la imagen si excede la resolución máxima
                const maxResolution = 1080; // Máximo de 1920px para el lado más largo
                let scaleFactor = 1;

                if (bitmap.width > maxResolution || bitmap.height > maxResolution) {
                    scaleFactor = maxResolution / Math.max(bitmap.width, bitmap.height);
                }

                const scaledWidth = Math.round(bitmap.width * scaleFactor);
                const scaledHeight = Math.round(bitmap.height * scaleFactor);

                // Crear un canvas temporal para escalar la imagen
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = scaledWidth;
                tempCanvas.height = scaledHeight;
                const tempCtx = tempCanvas.getContext('2d');
                tempCtx.drawImage(bitmap, 0, 0, scaledWidth, scaledHeight);

                // Convertir el canvas escalado a un nuevo bitmap
                const scaledBitmap = await createImageBitmap(tempCanvas);

                state.originalImage = scaledBitmap;
                setupCanvas(scaledBitmap.width, scaledBitmap.height);
                applyFilters();
                showImageInterface();

            } catch (error) {
                console.error('Error al procesar imagen:', error);
            }
        };

        img.onerror = () => {
        };

        img.src = URL.createObjectURL(file);

    } catch (error) {
        console.error('Error al cargar archivo:', error);
    }
}

function setupCanvas(width, height) {
    // Limitar la resolución máxima
    const maxResolution = 1080; // Máximo de 1920px para el lado más largo
    let scaleFactor = 1;

    if (width > maxResolution || height > maxResolution) {
        scaleFactor = maxResolution / Math.max(width, height);
        width = Math.round(width * scaleFactor);
        height = Math.round(height * scaleFactor);
    }

    // Configurar tamaño interno del canvas (resolución real)
    state.canvas.width = width;
    state.canvas.height = height;

    // El CSS se encarga del escalado responsivo
    state.canvas.style.maxWidth = '100%';
    state.canvas.style.height = 'auto';

    // Reconfigurar contexto después del cambio de tamaño
    state.ctx.imageSmoothingEnabled = true;
    state.ctx.imageSmoothingQuality = 'high';
}

function showImageInterface() {
    // Ocultar área de carga y mostrar canvas + controles
    document.getElementById('uploadArea').style.display = 'none';
    document.getElementById('canvasContainer').style.display = 'flex';
    document.getElementById('controlsPanel').style.display = 'block';
    
    // Habilitar botones
    document.getElementById('resetBtn').disabled = false;
    document.getElementById('randomBtn').disabled = false;
    document.getElementById('downloadBtn').disabled = false;
}

// Pipeline de filtros
async function applyFilters() {
    if (!state.originalImage || state.isProcessing) return;
    
    state.isProcessing = true;
    
    try {
        // Limpiar frame de animación anterior
        if (state.animationFrame) {
            cancelAnimationFrame(state.animationFrame);
        }
        
        state.animationFrame = requestAnimationFrame(async () => {
            await processFilters();
            state.isProcessing = false;
        });
        
    } catch (error) {
        console.error('Error al aplicar filtros:', error);
        state.isProcessing = false;
    }
}

async function processFilters() {
    const { width, height } = state.originalImage;
    
    // Limpiar canvas
    state.ctx.clearRect(0, 0, width, height);
    
    // 1. Dibujar imagen base
    state.ctx.drawImage(state.originalImage, 0, 0);
    
    // 2. Aplicar filtros CSS básicos (más eficiente para algunos efectos)
    applyCSSFilters();
    
    // 3. Obtener datos de píxeles para filtros complejos
    const imageData = state.ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    
    // 4. Aplicar filtros de píxeles en orden específico
    applyColorAdjustments(data, width, height);
    applyNoiseAndTexture(data, width, height);
    
    // 5. Volver a dibujar la imagen procesada
    state.ctx.putImageData(imageData, 0, 0);
    
    // 6. Aplicar efectos de composición
    await applyCompositeEffects(width, height);
    
    // 7. Aplicar efectos glitch
    applyGlitchEffects(width, height);
}

function applyCSSFilters() {
    const filters = getCurrentFilters();
    
    // Construir string de filtros CSS
    const filterString = [
        `brightness(${filters.brightness}%)`,
        `contrast(${filters.contrast}%)`,
        `saturate(${filters.saturation}%)`,
        filters.blur > 0 ? `blur(${filters.blur}px)` : ''
    ].filter(f => f).join(' ');
    
    state.ctx.filter = filterString;
    
    // Redibujar con filtros CSS
    if (filterString !== 'none') {
        state.ctx.globalCompositeOperation = 'source-over';
        state.ctx.drawImage(state.originalImage, 0, 0);
        state.ctx.filter = 'none';
    }
}

function applyColorAdjustments(data, width, height) {
    const filters = getCurrentFilters();
    
    // Convertir parámetros a rangos útiles
    const tempShift = filters.temperature / 100;
    const tintShift = filters.tint / 100;
    const fadeAmount = filters.fade / 100;
    
    for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];
        
        // Aplicar ajuste de temperatura (warm/cool)
        if (tempShift !== 0) {
            r = Math.min(255, r + (tempShift * 30));
            b = Math.max(0, b - (tempShift * 30));
        }
        
        // Aplicar tinte (green/magenta)
        if (tintShift !== 0) {
            g = Math.min(255, Math.max(0, g + (tintShift * 20)));
            r = Math.min(255, Math.max(0, r - (tintShift * 10)));
            b = Math.min(255, Math.max(0, b - (tintShift * 10)));
        }
        
        // Aplicar fade (reducir contraste hacia el gris medio)
        if (fadeAmount > 0) {
            const gray = (r + g + b) / 3;
            r = r + (gray - r) * fadeAmount * 0.5;
            g = g + (gray - g) * fadeAmount * 0.5;
            b = b + (gray - b) * fadeAmount * 0.5;
        }
        
        data[i] = Math.min(255, Math.max(0, r));
        data[i + 1] = Math.min(255, Math.max(0, g));
        data[i + 2] = Math.min(255, Math.max(0, b));
    }
}

function applyNoiseAndTexture(data, width, height) {
    const filters = getCurrentFilters();
    
    // Aplicar grain/ruido
    if (filters.grain > 0) {
        const grainIntensity = filters.grain / 100 * 25;
        
        for (let i = 0; i < data.length; i += 4) {
            const noise = (Math.random() - 0.5) * grainIntensity;
            
            data[i] = Math.min(255, Math.max(0, data[i] + noise));
            data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + noise));
            data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + noise));
        }
    }
    
    // Aplicar vignette
    if (filters.vignette > 0) {
        const centerX = width / 2;
        const centerY = height / 2;
        const maxDistance = Math.sqrt(centerX * centerX + centerY * centerY) * filters.vignetteSize;
        const vignetteStrength = filters.vignette / 100;
        
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const distance = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2);
                const vignetteFactor = Math.max(0, 1 - (distance / maxDistance) * vignetteStrength);
                
                const index = (y * width + x) * 4;
                data[index] *= vignetteFactor;
                data[index + 1] *= vignetteFactor;
                data[index + 2] *= vignetteFactor;
            }
        }
    }
}

async function applyCompositeEffects(width, height) {
    const filters = getCurrentFilters();
    
    // Light leak effect
    if (filters.lightLeak > 0) {
        const gradient = state.ctx.createRadialGradient(
            width * 0.8, height * 0.2, 0,
            width * 0.8, height * 0.2, Math.max(width, height) * 0.7
        );
        
        const angle = filters.lightLeakAngle * Math.PI / 180;
        const centerX = width / 2 + Math.cos(angle) * width * 0.3;
        const centerY = height / 2 + Math.sin(angle) * height * 0.3;
        
        const lightGradient = state.ctx.createRadialGradient(
            centerX, centerY, 0,
            centerX, centerY, Math.max(width, height) * 0.6
        );
        
        const opacity = filters.lightLeak / 100 * 0.3;
        lightGradient.addColorStop(0, `rgba(255, 200, 150, ${opacity})`);
        lightGradient.addColorStop(0.5, `rgba(255, 150, 100, ${opacity * 0.5})`);
        lightGradient.addColorStop(1, 'rgba(255, 100, 50, 0)');
        
        state.ctx.globalCompositeOperation = 'screen';
        state.ctx.fillStyle = lightGradient;
        state.ctx.fillRect(0, 0, width, height);
        state.ctx.globalCompositeOperation = 'source-over';
    }
}

function applyGlitchEffects(width, height) {
    const filters = getCurrentFilters();

    // RGB Split effect
    if (filters.rgbSplit > 0) {
        applyRGBSplit(width, height, filters.rgbSplit);
    }

    // Slice shift effect
    if (filters.sliceShift > 0) {
        applySliceShift(width, height, filters.sliceShift, filters.sliceFreq);
    }

    // Scanlines effect
    if (filters.scanlines > 0) {
        applyScanlines(width, height, filters.scanlines);
    }

    // Datablending effect
    if (filters.datablending > 0) {
        applyDatablending(width, height, filters.datablending);
    }
}

function applyDatablending(width, height, intensity) {
    const blockSize = Math.max(10, Math.floor(intensity * 0.1)); // Tamaño de los bloques
    const imageData = state.ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    for (let y = 0; y < height; y += blockSize) {
        for (let x = 0; x < width; x += blockSize) {
            const offsetX = Math.floor((Math.random() - 0.5) * blockSize);
            const offsetY = Math.floor((Math.random() - 0.5) * blockSize);

            for (let by = 0; by < blockSize; by++) {
                for (let bx = 0; bx < blockSize; bx++) {
                    const srcX = Math.min(width - 1, Math.max(0, x + bx + offsetX));
                    const srcY = Math.min(height - 1, Math.max(0, y + by + offsetY));
                    const destX = x + bx;
                    const destY = y + by;

                    const srcIndex = (srcY * width + srcX) * 4;
                    const destIndex = (destY * width + destX) * 4;

                    data[destIndex] = data[srcIndex];     // Red
                    data[destIndex + 1] = data[srcIndex + 1]; // Green
                    data[destIndex + 2] = data[srcIndex + 2]; // Blue
                    data[destIndex + 3] = data[srcIndex + 3]; // Alpha
                }
            }
        }
    }

    state.ctx.putImageData(imageData, 0, 0);
}

function applyRGBSplit(width, height, intensity) {
    const imageData = state.ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    const offsets = {
        r: -Math.floor(intensity),
        g: 0,
        b: Math.floor(intensity)
    };

    const tempData = new Uint8ClampedArray(data);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;

            const rIdx = ((y * width + (x + offsets.r + width) % width) * 4);
            const bIdx = ((y * width + (x + offsets.b + width) % width) * 4);

            data[idx] = tempData[rIdx]; // Red channel
            data[idx + 1] = tempData[idx + 1]; // Green channel remains unchanged
            data[idx + 2] = tempData[bIdx + 2]; // Blue channel
        }
    }

    state.ctx.putImageData(imageData, 0, 0);
}

function applySliceShift(width, height, intensity, frequency) {
    const imageData = state.ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const shiftAmount = Math.floor(intensity * 0.5);

    for (let y = 0; y < height; y += Math.max(1, Math.floor(frequency / 10))) {
        if (Math.random() < intensity / 100) {
            const sliceHeight = Math.min(Math.max(1, Math.floor(frequency / 20)), height - y);
            const shift = Math.floor((Math.random() - 0.5) * shiftAmount);

            for (let sy = y; sy < y + sliceHeight && sy < height; sy++) {
                const sourceRow = sy * width * 4;
                const rowCopy = new Uint8ClampedArray(data.slice(sourceRow, sourceRow + width * 4));

                for (let x = 0; x < width; x++) {
                    const targetIdx = sourceRow + x * 4;
                    const sourceIdx = ((x - shift + width) % width) * 4;

                    data[targetIdx] = rowCopy[sourceIdx];
                    data[targetIdx + 1] = rowCopy[sourceIdx + 1];
                    data[targetIdx + 2] = rowCopy[sourceIdx + 2];
                    data[targetIdx + 3] = rowCopy[sourceIdx + 3];
                }
            }
        }
    }

    state.ctx.putImageData(imageData, 0, 0);
}

function applyScanlines(width, height, intensity) {
    state.ctx.globalCompositeOperation = 'multiply';
    state.ctx.fillStyle = `rgba(0, 0, 0, ${intensity / 100 * 0.1})`;
    
    // Dibujar líneas horizontales
    for (let y = 0; y < height; y += 3) {
        state.ctx.fillRect(0, y, width, 1);
    }
    
    state.ctx.globalCompositeOperation = 'source-over';
}

// Utilidades para controles
function getCurrentFilters() {
    const filters = {};
    Object.keys(defaultFilters).forEach(key => {
        const element = document.getElementById(key);
        if (element) {
            filters[key] = parseFloat(element.value);
        } else {
            filters[key] = defaultFilters[key];
        }
    });

    // Asegurarse de incluir el nuevo slider de datablending
    const datablendingElement = document.getElementById('datablending');
    if (datablendingElement) {
        filters.datablending = parseFloat(datablendingElement.value);
    }

    return filters;
}

function setFilters(filters) {
    Object.keys(filters).forEach(key => {
        const element = document.getElementById(key);
        if (element) {
            element.value = filters[key];
            // Actualizar display del valor
            const valueDisplay = element.parentElement.querySelector('.control-value');
            if (valueDisplay) {
                valueDisplay.textContent = filters[key];
            }
        }
    });
}

function resetFilters() {
    setFilters(defaultFilters);
    if (state.originalImage) {
        applyFilters();
    }
}

function applyPreset(index) {
    if (index >= 0 && index < presets.length) {
        setFilters(presets[index]);
        if (state.originalImage) {
            applyFilters();
        }
    }
}

function applyRandomPreset() {
    // Generar preset aleatorio con rango entre el 38% del valor máximo y el valor máximo
    const randomFilters = {
        brightness: Math.floor(0.38 * 200 + Math.random() * (200 - 0.38 * 200)),
        contrast: Math.floor(0.38 * 200 + Math.random() * (200 - 0.38 * 200)),
        saturation: Math.floor(0.38 * 200 + Math.random() * (200 - 0.38 * 200)),
        temperature: Math.floor(0.38 * 200 - 100 + Math.random() * (100 - (0.38 * 200 - 100))),
        tint: Math.floor(0.38 * 200 - 100 + Math.random() * (100 - (0.38 * 200 - 100))),
        fade: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        grain: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        vignette: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        vignetteSize: Math.floor(0.38 * 2 + Math.random() * (2 - 0.38 * 2)),
        blur: Math.floor(0.38 * 10 + Math.random() * (10 - 0.38 * 10)),
        lightLeak: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        lightLeakAngle: Math.floor(0.38 * 360 + Math.random() * (360 - 0.38 * 360)),
        rgbSplit: Math.floor(0.38 * 20 + Math.random() * (20 - 0.38 * 20)),
        scanlines: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        sliceShift: Math.floor(0.38 * 100 + Math.random() * (100 - 0.38 * 100)),
        sliceFreq: Math.floor(0.38 * 200 + Math.random() * (200 - 0.38 * 200)),
        datablending: Math.floor(0.38 * 20 + Math.random() * (20 - 0.38 * 20))
    };

    setFilters(randomFilters);
    if (state.originalImage) {
        applyFilters();
    }
}

// Descarga de imágenes
async function downloadImage() {
    if (!state.originalImage) {
        return;
    }
    
    try {
        const format = document.getElementById('exportFormat').value;
        const quality = parseFloat(document.getElementById('quality').value);
        
        // Usar canvas actual (ya con filtros aplicados)
        state.canvas.toBlob((blob) => {
            if (blob) {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `lofi-edit-${Date.now()}.${format}`;
                
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                
                // Limpiar URL después de un tiempo
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                
            } else {
            }
        }, format === 'jpeg' ? 'image/jpeg' : 'image/png', 
           format === 'jpeg' ? quality : undefined);
        
    } catch (error) {
        console.error('Error al descargar:', error);
    }
}

async function corruptAndDownloadImage() {
    if (!state.originalImage) {
        return;
    }

    try {
        const format = document.getElementById('exportFormat').value;
        const quality = parseFloat(document.getElementById('quality').value);

        // Obtener los datos del canvas
        const imageData = state.ctx.getImageData(0, 0, state.canvas.width, state.canvas.height);
        const data = imageData.data;

        // Introducir corrupción más notoria en los datos de la imagen
        const blockSize = 10; // Tamaño de los bloques de píxeles corruptos
        for (let y = 0; y < state.canvas.height; y += blockSize) {
            for (let x = 0; x < state.canvas.width; x += blockSize) {
                if (Math.random() < 0.3) { // 30% de probabilidad de corrupción por bloque
                    const randomColor = [
                        Math.random() * 255, // Red
                        Math.random() * 255, // Green
                        Math.random() * 255  // Blue
                    ];

                    for (let by = 0; by < blockSize; by++) {
                        for (let bx = 0; bx < blockSize; bx++) {
                            const px = x + bx;
                            const py = y + by;

                            if (px < state.canvas.width && py < state.canvas.height) {
                                const index = (py * state.canvas.width + px) * 4;
                                data[index] = randomColor[0];     // Red
                                data[index + 1] = randomColor[1]; // Green
                                data[index + 2] = randomColor[2]; // Blue
                            }
                        }
                    }
                }
            }
        }

        // Volver a dibujar los datos corruptos en el canvas
        state.ctx.putImageData(imageData, 0, 0);

        // Convertir el canvas a un blob y descargarlo
        state.canvas.toBlob((blob) => {
            if (blob) {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `lofi-corrupt-${Date.now()}.${format}`;

                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);

                // Limpiar URL después de un tiempo
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        }, format === 'jpeg' ? 'image/jpeg' : 'image/png', 
           format === 'jpeg' ? quality : undefined);

    } catch (error) {
        console.error('Error al descargar con corrupción:', error);
    }
}

// Utilidad para throttling
function throttle(func, limit) {
    let inThrottle;
    return function() {
        const args = arguments;
        const context = this;
        if (!inThrottle) {
            func.apply(context, args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    };
}
