$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'dev.mjs') client
exit $LASTEXITCODE
