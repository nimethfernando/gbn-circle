# Create clean source archive for Hostinger Node.js Web Apps (builds fresh on Linux)
$ProgressPreference = 'SilentlyContinue'
$bundleDir = "hostinger-bundle"
if (Test-Path $bundleDir) {
    Remove-Item -Recurse -Force $bundleDir -ErrorAction SilentlyContinue
}
New-Item -ItemType Directory -Path $bundleDir | Out-Null

$items = @(
    'src',
    'public',
    'prisma',
    'package.json',
    'package-lock.json',
    'next.config.mjs',
    'tsconfig.json',
    'postcss.config.mjs',
    'prisma.config.ts',
    'eslint.config.mjs'
)

foreach ($i in $items) {
    if (Test-Path $i) {
        Copy-Item -Path $i -Destination $bundleDir -Recurse -Force
    }
}

$zipName = "hostinger-source.zip"
if (Test-Path $zipName) {
    Remove-Item -Force $zipName -ErrorAction SilentlyContinue
}

Write-Host "Creating $zipName archive..."
Compress-Archive -Path "$bundleDir\*" -DestinationPath $zipName -Force
Remove-Item -Recurse -Force $bundleDir -ErrorAction SilentlyContinue

$info = Get-Item $zipName
Write-Host "SUCCESS: Created $zipName ($([math]::Round($info.Length / 1MB, 2)) MB) at $($info.LastWriteTime)"
