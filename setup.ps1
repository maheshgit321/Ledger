$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
npm.cmd ci
if ($LASTEXITCODE) { throw "Dependency installation failed" }
npm.cmd run build
if ($LASTEXITCODE) { throw "Build failed" }
npm.cmd run preview -- --host localhost --port 4173 --strictPort
