# ─────────────────────────────────────────────────────────────────────────────
# Zapatería Don David · Instalación y arranque completo en Windows
# Uso: doble clic en iniciar.bat (o: powershell -ExecutionPolicy Bypass -File iniciar.ps1)
# ─────────────────────────────────────────────────────────────────────────────

$ErrorActionPreference = 'Continue'

$Raiz       = $PSScriptRoot
$Backend    = Join-Path $Raiz 'zapateria-don-david-backend'
$Frontend   = Join-Path $Raiz 'zapateria-don-david-frontend'
$Contenedor = 'pg-zapateria'
$PgUsuario  = 'admin'
$PgClave    = 'Secreta123'
$PgBase     = 'zapateria_don_david'
$PgPuerto   = 5432

function Write-Paso([string]$texto)  { Write-Host ""; Write-Host "==> $texto" -ForegroundColor Cyan }
function Write-Ok([string]$texto)    { Write-Host "    [OK] $texto" -ForegroundColor Green }
function Write-Info([string]$texto)  { Write-Host "    $texto" -ForegroundColor Gray }
function Stop-ConError([string]$texto) {
    Write-Host ""
    Write-Host "    [ERROR] $texto" -ForegroundColor Red
    Write-Host ""
    Read-Host 'Presiona Enter para salir'
    exit 1
}

# Escribe texto en UTF-8 sin BOM (dotenv y Vite no esperan BOM).
function Write-Utf8SinBom([string]$ruta, [string]$contenido) {
    [System.IO.File]::WriteAllText($ruta, $contenido, (New-Object System.Text.UTF8Encoding($false)))
}

function New-SecretoJwt {
    $bytes = New-Object byte[] 48
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    # base64url: 64 caracteres, sin '+', '/' ni '='
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Invoke-Npm([string]$carpeta, [string[]]$argumentos, [string]$descripcion) {
    Push-Location -LiteralPath $carpeta
    try {
        & npm @argumentos
        $codigo = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($codigo -ne 0) { Stop-ConError "Falló '$descripcion' (código $codigo)." }
    Write-Ok $descripcion
}

Write-Host '=============================================' -ForegroundColor Yellow
Write-Host '  Zapatería Don David · Instalación y arranque' -ForegroundColor Yellow
Write-Host '=============================================' -ForegroundColor Yellow

# ── Requisitos ───────────────────────────────────────────────────────────────
Write-Paso 'Verificando requisitos (Node.js, npm, Docker)'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-ConError 'No se encontró Node.js. Instala Node.js 20 o superior.' }
if (-not (Get-Command npm  -ErrorAction SilentlyContinue)) { Stop-ConError 'No se encontró npm.' }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Stop-ConError 'No se encontró Docker. Instala Docker Desktop.' }
Write-Ok "Node.js $(node --version)"

# ── 1. Docker y PostgreSQL ───────────────────────────────────────────────────
Write-Paso 'Comprobando que Docker esté corriendo'
docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-ConError 'Docker no está corriendo. Abre Docker Desktop, espera a que inicie y vuelve a ejecutar este script.' }
Write-Ok 'Docker está corriendo'

Write-Paso "Preparando el contenedor PostgreSQL '$Contenedor'"
$existe = docker ps -a --filter "name=^/$Contenedor$" --format '{{.Names}}'
if (-not $existe) {
    Write-Info 'El contenedor no existe; creándolo con postgres:16...'
    docker run --name $Contenedor -e POSTGRES_USER=$PgUsuario -e POSTGRES_PASSWORD=$PgClave -e POSTGRES_DB=$PgBase -p "${PgPuerto}:5432" -d postgres:16
    if ($LASTEXITCODE -ne 0) { Stop-ConError "No se pudo crear el contenedor '$Contenedor' (¿el puerto $PgPuerto ya está en uso?)." }
    Write-Ok 'Contenedor creado'
} else {
    Write-Info 'El contenedor ya existe; encendiéndolo...'
    docker start $Contenedor | Out-Null
    if ($LASTEXITCODE -ne 0) { Stop-ConError "No se pudo encender el contenedor '$Contenedor'." }
    Write-Ok 'Contenedor encendido'
}

Write-Info 'Esperando 4 segundos a que PostgreSQL acepte conexiones...'
Start-Sleep -Seconds 4

# Confirmación adicional: en la primera creación PostgreSQL puede tardar algo más.
$listo = $false
for ($i = 1; $i -le 20; $i++) {
    docker exec $Contenedor pg_isready -U $PgUsuario -d $PgBase *> $null
    if ($LASTEXITCODE -eq 0) { $listo = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $listo) { Stop-ConError 'PostgreSQL no respondió a tiempo. Revisa: docker logs pg-zapateria' }
Write-Ok 'PostgreSQL acepta conexiones'

# ── 2. .env del backend ──────────────────────────────────────────────────────
Write-Paso 'Configurando zapateria-don-david-backend/.env'
$envBackend   = Join-Path $Backend '.env'
$envBackendEj = Join-Path $Backend '.env.example'
if (Test-Path -LiteralPath $envBackend) {
    Write-Ok 'Ya existe; se conserva sin cambios'
} else {
    if (-not (Test-Path -LiteralPath $envBackendEj)) { Stop-ConError "No se encontró $envBackendEj" }
    $valores = [ordered]@{
        'NODE_ENV'                  = 'development'   # en production `npm run seed` se niega a cargar usuarios de prueba
        'PORT'                      = '3000'
        'DATABASE_URL'              = "postgres://${PgUsuario}:${PgClave}@localhost:${PgPuerto}/${PgBase}"
        'JWT_SECRETO'               = (New-SecretoJwt)
        'JWT_DURACION_MAXIMA_HORAS' = '12'
        'CORS_ORIGIN'               = 'http://localhost:5173'
    }
    $lineas = [System.IO.File]::ReadAllLines($envBackendEj, [System.Text.Encoding]::UTF8)
    $pendientes = New-Object System.Collections.Generic.List[string]
    foreach ($k in $valores.Keys) { $pendientes.Add($k) }
    $salida = foreach ($linea in $lineas) {
        if ($linea -match '^\s*([A-Z0-9_]+)\s*=' -and $valores.Contains($Matches[1])) {
            $clave = $Matches[1]
            [void]$pendientes.Remove($clave)
            "$clave=$($valores[$clave])"
        } else {
            $linea
        }
    }
    # Por si alguna variable no aparece en .env.example
    foreach ($clave in $pendientes) { $salida += "$clave=$($valores[$clave])" }
    Write-Utf8SinBom $envBackend (($salida -join "`r`n") + "`r`n")
    Write-Ok 'Creado a partir de .env.example (JWT_SECRETO aleatorio de 64 caracteres)'
}

# ── 3. .env del frontend ─────────────────────────────────────────────────────
Write-Paso 'Configurando zapateria-don-david-frontend/.env'
$envFrontend = Join-Path $Frontend '.env'
if (Test-Path -LiteralPath $envFrontend) {
    Write-Ok 'Ya existe; se conserva sin cambios'
} else {
    $contenido = @(
        '# Generado por iniciar.ps1 (ver .env.example para el resto de opciones)'
        'VITE_USE_MOCKS=false'
        'VITE_API_BASE_URL=http://localhost:3000/api'
    ) -join "`r`n"
    Write-Utf8SinBom $envFrontend ($contenido + "`r`n")
    Write-Ok 'Creado (API real en http://localhost:3000/api)'
}

# ── 4. Dependencias del backend ──────────────────────────────────────────────
Write-Paso 'Dependencias del backend'
if (Test-Path -LiteralPath (Join-Path $Backend 'node_modules')) {
    Write-Ok 'node_modules ya existe; se omite npm install'
} else {
    Invoke-Npm $Backend @('install') 'npm install (backend)'
}

# ── 5. Migraciones y semillas (idempotentes) ─────────────────────────────────
Write-Paso 'Aplicando migraciones (npm run migrate)'
Invoke-Npm $Backend @('run', 'migrate') 'Migraciones aplicadas'

Write-Paso 'Cargando semillas (npm run seed)'
Invoke-Npm $Backend @('run', 'seed') 'Semillas cargadas'

# ── 6. Dependencias del frontend ─────────────────────────────────────────────
Write-Paso 'Dependencias del frontend'
if (Test-Path -LiteralPath (Join-Path $Frontend 'node_modules')) {
    Write-Ok 'node_modules ya existe; se omite npm install'
} else {
    Invoke-Npm $Frontend @('install') 'npm install (frontend)'
}

# ── 7. Arranque en ventanas separadas ────────────────────────────────────────
Write-Paso 'Abriendo el backend y el frontend en ventanas nuevas'
function Start-VentanaDev([string]$carpeta, [string]$titulo) {
    $rutaEscapada = $carpeta.Replace("'", "''")
    $comando = "`$Host.UI.RawUI.WindowTitle = '$titulo'; Set-Location -LiteralPath '$rutaEscapada'; npm run dev"
    Start-Process powershell -ArgumentList @('-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $comando)
}
Start-VentanaDev $Backend  'Zapateria - Backend (API :3000)'
Write-Ok 'Backend:  http://localhost:3000/api'
Start-VentanaDev $Frontend 'Zapateria - Frontend (Vite :5173)'
Write-Ok 'Frontend: http://localhost:5173'

Write-Host ''
Write-Host 'Listo. Cierra las ventanas del backend y del frontend para detener los servidores.' -ForegroundColor Yellow
Write-Host "Para detener PostgreSQL: docker stop $Contenedor" -ForegroundColor Yellow
Write-Host ''
