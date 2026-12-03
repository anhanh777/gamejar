param(
    [string]$JarPath = (Join-Path $PSScriptRoot '../vqsv-6.jar'),
    [string]$RuntimeCheckout
)

$ErrorActionPreference = 'Stop'
$revision = 'c19416e75cbc15f9a27f7e967ee81cb108761e30'
$sourceUrl = 'https://github.com/zb3/freej2me-web'
$jar = (Resolve-Path -LiteralPath $JarPath).Path
if (!$RuntimeCheckout) {
    $RuntimeCheckout = Join-Path ([IO.Path]::GetTempPath()) "gamejar-freej2me-runtime-$($revision.Substring(0,7))"
    if (!(Test-Path -LiteralPath $RuntimeCheckout)) {
        & git clone --no-checkout $sourceUrl $RuntimeCheckout
        if ($LASTEXITCODE) { throw 'Could not download FreeJ2ME Web.' }
        & git -C $RuntimeCheckout checkout --detach $revision
        if ($LASTEXITCODE) { throw 'Could not select the supported FreeJ2ME Web revision.' }
    }
}

$checkout = (Resolve-Path -LiteralPath $RuntimeCheckout).Path
$actualRevision = & git -c "safe.directory=$($checkout.Replace('\','/'))" -C $checkout rev-parse HEAD
if ($LASTEXITCODE -or $actualRevision -ne $revision) { throw "Expected FreeJ2ME Web revision $revision." }

$destination = Join-Path $PSScriptRoot '../web/public/j2me-runtime'
$jarDestination = Join-Path $destination 'jar'
$null = New-Item -ItemType Directory -Path $jarDestination -Force
foreach ($name in @('libjs', 'libmedia', 'libmidi', 'src', 'freej2me-web.jar', 'run.html')) {
    Copy-Item -LiteralPath (Join-Path $checkout "web/$name") -Destination $destination -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $checkout 'LICENSE') -Destination $destination -Force
Copy-Item -LiteralPath $jar -Destination (Join-Path $jarDestination 'game.jar') -Force

$info = [ordered]@{ runtime = 'freej2me-web'; revision = $revision; jar = (Split-Path $jar -Leaf) }
[IO.File]::WriteAllText((Join-Path $destination 'ready.json'), ($info | ConvertTo-Json -Compress))
Write-Output "Prepared browser runtime for $($info.jar)."
