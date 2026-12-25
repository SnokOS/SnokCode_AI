$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Log bootstrap failures so START.bat can point users to a useful file.
trap {
    $message = $_.Exception.Message
    try {
        $logDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'data\logs'
        New-Item -ItemType Directory -Force -Path $logDir | Out-Null
        $logFile = Join-Path $logDir 'bootstrap.log'
        $entry = "[{0}] {1}`r`n{2}`r`n" -f (Get-Date).ToString('o'), $message, $_.ScriptStackTrace
        Add-Content -LiteralPath $logFile -Value $entry -Encoding UTF8
    } catch {}
    Write-Host ''
    Write-Host "SnokCode-AI bootstrap error: $message" -ForegroundColor Red
    exit 1
}

# nodejs.org requires TLS 1.2 on older Windows PowerShell / .NET builds.
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Version = '24.21.0'
$Engine = Join-Path $ProjectRoot 'engine'

function Get-PortableArch {
    $candidates = @($env:PROCESSOR_ARCHITEW6432, $env:PROCESSOR_ARCHITECTURE)
    foreach ($candidate in $candidates) {
        if (-not $candidate) { continue }
        $value = $candidate.Trim().ToUpperInvariant()
        if ($value -eq 'ARM64') { return 'arm64' }
        if ($value -eq 'AMD64' -or $value -eq 'X64') { return 'x64' }
    }
    try {
        if ([Environment]::Is64BitOperatingSystem) {
            try {
                $osArch = [System.Runtime.InteropServices.RuntimeInformation,mscorlib]::OSArchitecture.ToString()
                if ($osArch -eq 'Arm64') { return 'arm64' }
            } catch {}
            return 'x64'
        }
    } catch {}
    throw 'Unsupported Windows CPU architecture. SnokCode-AI requires 64-bit Windows (x64 or ARM64).'
}

$Arch = Get-PortableArch
$NodeDir = Join-Path $Engine "node-win32-$Arch"
$NodeExe = Join-Path $NodeDir 'node.exe'

function Get-PortableNodeVersion {
    try {
        if (-not (Test-Path -LiteralPath $NodeExe)) { return $null }
        $output = & $NodeExe --version 2>$null
        if ($LASTEXITCODE -ne 0 -or -not $output) { return $null }
        return (($output | Out-String).Trim())
    } catch {
        return $null
    }
}

function Test-HttpClientAvailable {
    try {
        if ('System.Net.Http.HttpClient' -as [type]) { return $true }
        Add-Type -AssemblyName System.Net.Http -ErrorAction Stop
        return [bool]('System.Net.Http.HttpClient' -as [type])
    } catch {
        return $false
    }
}

$script:HasHttpClient = Test-HttpClientAvailable

function Invoke-WebClientDownload($Url, $Destination) {
    $webClient = New-Object -TypeName System.Net.WebClient
    try {
        $webClient.Headers.Add('User-Agent', 'SnokCode-AI/2.0')
        $webClient.DownloadFile($Url, $Destination)
    } finally {
        $webClient.Dispose()
    }
}

function Invoke-PortableDownload($Url, $Destination, $Label) {
    $attempt = 0
    while ($attempt -lt 3) {
        $attempt++
        $client = $null
        $response = $null
        $stream = $null
        $file = $null
        try {
            if (Test-Path -LiteralPath $Destination) {
                Remove-Item -LiteralPath $Destination -Force -ErrorAction Stop
            }
            if ($script:HasHttpClient) {
                $handler = New-Object -TypeName System.Net.Http.HttpClientHandler
                $handler.AllowAutoRedirect = $true
                try {
                    $client = New-Object -TypeName System.Net.Http.HttpClient -ArgumentList $handler
                } catch {
                    $handler.Dispose()
                    throw
                }
                $client.Timeout = [TimeSpan]::FromMinutes(30)
                $client.DefaultRequestHeaders.UserAgent.ParseAdd('SnokCode-AI/2.0')
                $response = $client.GetAsync($Url, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
                [void]$response.EnsureSuccessStatusCode()
                $total = $response.Content.Headers.ContentLength
                $stream = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
                $file = [System.IO.File]::Open($Destination, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
                $buffer = New-Object byte[] 81920
                $downloaded = [long]0
                $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
                $lastShown = [TimeSpan]::Zero
                while ($true) {
                    $read = $stream.Read($buffer, 0, $buffer.Length)
                    if ($read -le 0) { break }
                    $file.Write($buffer, 0, $read)
                    $downloaded += $read
                    $elapsed = $stopwatch.Elapsed
                    if (($elapsed - $lastShown).TotalMilliseconds -ge 500) {
                        $lastShown = $elapsed
                        $mbDone = [math]::Round($downloaded / 1MB, 1)
                        $speed = if ($elapsed.TotalSeconds -gt 0) { $downloaded / $elapsed.TotalSeconds } else { 0 }
                        $mbps = [math]::Round($speed / 1MB, 2)
                        if ($total -and $total -gt 0) {
                            $mbTotal = [math]::Round($total / 1MB, 1)
                            $pct = [math]::Min(100, [math]::Round($downloaded * 100 / $total))
                            $remaining = $total - $downloaded
                            $eta = if ($speed -gt 0) { [TimeSpan]::FromSeconds($remaining / $speed).ToString('mm\:ss') } else { '--:--' }
                            Write-Host ("`r  {0}: {1}%  ({2} / {3} MB)  {4} MB/s  ETA {5}   " -f $Label, $pct, $mbDone, $mbTotal, $mbps, $eta) -NoNewline
                        } else {
                            Write-Host ("`r  {0}: {1} MB downloaded  {2} MB/s   " -f $Label, $mbDone, $mbps) -NoNewline
                        }
                    }
                }
                $file.Close()
                $file = $null
                $stream.Close()
                $stream = $null
                Write-Host ''
                if ($total -and (Get-Item -LiteralPath $Destination).Length -ne $total) {
                    throw 'Downloaded file size does not match the server (interrupted download)'
                }
            } else {
                Write-Host "  $Label`: downloading..."
                Invoke-WebClientDownload $Url $Destination
                Write-Host "  $Label`: download complete."
            }
            return
        } catch {
            Write-Host ''
            Write-Host ("  Attempt $attempt failed: $($_.Exception.Message)") -ForegroundColor Yellow
            if ($attempt -ge 3) {
                if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination -Force -ErrorAction SilentlyContinue }
                throw "Download failed after 3 attempts: $Url"
            }
            Start-Sleep -Seconds 3
        } finally {
            if ($file) { try { $file.Dispose() } catch {} }
            if ($stream) { try { $stream.Dispose() } catch {} }
            if ($response) { try { $response.Dispose() } catch {} }
            if ($client) { try { $client.Dispose() } catch {} }
        }
    }
}

function Get-PortableText($Url) {
    $attempt = 0
    while ($attempt -lt 3) {
        $attempt++
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -ErrorAction Stop
            if ($response.Content -is [byte[]]) {
                return [System.Text.Encoding]::UTF8.GetString($response.Content)
            }
            return [string]$response.Content
        } catch {
            if ($attempt -ge 3) {
                $webClient = New-Object -TypeName System.Net.WebClient
                try {
                    $webClient.Headers.Add('User-Agent', 'SnokCode-AI/2.0')
                    return $webClient.DownloadString($Url)
                } finally {
                    $webClient.Dispose()
                }
            }
            Start-Sleep -Seconds 2
        }
    }
}

function Expand-PortableArchive($Archive, $Destination) {
    try {
        Expand-Archive -LiteralPath $Archive -DestinationPath $Destination -Force -ErrorAction Stop
    } catch {
        Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
        [System.IO.Compression.ZipFile]::ExtractToDirectory($Archive, $Destination)
    }
}

$NeedsNode = ((Get-PortableNodeVersion) -ne "v$Version")
if ($NeedsNode) {
    $ArchiveName = "node-v$Version-win-$Arch.zip"
    $Base = "https://nodejs.org/dist/v$Version"
    New-Item -ItemType Directory -Force -Path $Engine | Out-Null
    try {
        $drive = (Get-Item -LiteralPath $ProjectRoot).PSDrive
        if ($drive -and $drive.Free -ne $null) {
            Write-Host ("  Drive {0}: {1} GB free" -f $drive.Name, [math]::Round($drive.Free / 1GB, 1)) -ForegroundColor DarkGray
        }
    } catch {}
    $Archive = Join-Path $Engine $ArchiveName
    Write-Host "Downloading portable Node.js v$Version (~30MB) from nodejs.org..."
    Invoke-PortableDownload "$Base/$ArchiveName" $Archive 'Node.js'
    Write-Host 'Verifying checksum...'
    $Checksums = Get-PortableText "$Base/SHASUMS256.txt"
    $Expected = $null
    foreach ($line in ($Checksums -split "`r?`n")) {
        $parts = @($line.Trim() -split '\s+')
        if ($parts.Count -ge 2 -and $parts[0] -match '^[a-fA-F0-9]{64}$' -and $parts[1].TrimStart('*') -eq $ArchiveName) {
            $Expected = $parts[0].ToLowerInvariant()
            break
        }
    }
    if (-not $Expected -or (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Expected) {
        Remove-Item -LiteralPath $Archive -Force -ErrorAction SilentlyContinue
        throw 'Node.js checksum verification failed - the download was removed, please run START.bat again'
    }
    Write-Host 'Extracting portable Node.js... (one-time setup)'
    $Extracted = Join-Path $Engine "node-v$Version-win-$Arch"
    if (Test-Path -LiteralPath $Extracted) { Remove-Item -LiteralPath $Extracted -Recurse -Force }
    try {
        Expand-PortableArchive $Archive $Engine
    } catch {
        if (Test-Path -LiteralPath $Extracted) { Remove-Item -LiteralPath $Extracted -Recurse -Force -ErrorAction SilentlyContinue }
        throw
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Extracted 'node.exe'))) {
        throw "Portable Node.js archive did not contain node.exe (expected $Extracted)"
    }
    $Backup = $null
    if (Test-Path -LiteralPath $NodeDir) {
        $Backup = Join-Path $Engine ("node-win32-$Arch.previous." + [DateTime]::UtcNow.ToString('yyyyMMddHHmmssfff'))
        try {
            Move-Item -LiteralPath $NodeDir -Destination $Backup -Force -ErrorAction Stop
        } catch {
            throw "Could not replace $NodeDir. Close any running SnokCode window and try again. $($_.Exception.Message)"
        }
    }
    try {
        Move-Item -LiteralPath $Extracted -Destination $NodeDir -ErrorAction Stop
    } catch {
        if ($Backup -and (Test-Path -LiteralPath $Backup) -and -not (Test-Path -LiteralPath $NodeDir)) {
            try { Move-Item -LiteralPath $Backup -Destination $NodeDir -ErrorAction SilentlyContinue } catch {}
        }
        throw "Could not install portable Node.js into $NodeDir. $($_.Exception.Message)"
    }
    Remove-Item -LiteralPath $Archive -Force -ErrorAction SilentlyContinue
    $Installed = Get-PortableNodeVersion
    if ($Installed -ne "v$Version") { throw "Portable Node.js verification failed (got '$Installed')" }
    Write-Host "Portable Node.js $Installed ready." -ForegroundColor Green
}

$Launcher = Join-Path $ProjectRoot 'tools\launcher.mjs'
if (-not (Test-Path -LiteralPath $NodeExe)) { throw "Portable Node.js was not found at $NodeExe" }
if (-not (Test-Path -LiteralPath $Launcher)) { throw "Launcher was not found at $Launcher" }
$env:PATH = "$NodeDir;$env:PATH"
if ($args.Count -gt 0) {
    & $NodeExe $Launcher @args
} else {
    & $NodeExe $Launcher
}
$ExitCode = $LASTEXITCODE
if ($null -eq $ExitCode) { $ExitCode = 1 }
exit $ExitCode
