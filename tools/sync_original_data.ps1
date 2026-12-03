param(
    [string]$JarPath = (Join-Path $PSScriptRoot '../vqsv-6.jar')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$destination = Join-Path $PSScriptRoot '../web/public/assets/original'
$jar = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $JarPath).Path)
$bundle = [IO.MemoryStream]::new()
try {
    $entries = @($jar.Entries | Where-Object {
        $_.FullName.StartsWith('data/', [StringComparison]::Ordinal) -and !$_.FullName.EndsWith('/')
    } | Sort-Object -Property FullName -CaseSensitive)
    if (!$entries.Count) { throw 'The JAR contains no data/ entries.' }

    $files = foreach ($entry in $entries) {
        $offset = $bundle.Position
        $stream = $entry.Open()
        try { $stream.CopyTo($bundle) } finally { $stream.Dispose() }
        [ordered]@{ path = $entry.FullName; offset = $offset; length = $entry.Length }
    }
    $manifest = [ordered]@{ version = 1; byteLength = $bundle.Length; files = @($files) }
    $null = New-Item -ItemType Directory -Path $destination -Force
    [IO.File]::WriteAllBytes((Join-Path $destination 'data.bin'), $bundle.ToArray())
    [IO.File]::WriteAllText((Join-Path $destination 'index.json'), ($manifest | ConvertTo-Json -Depth 5 -Compress))
    Write-Output "Synced $($entries.Count) source files ($($bundle.Length) bytes)."
} finally {
    $bundle.Dispose()
    $jar.Dispose()
}
