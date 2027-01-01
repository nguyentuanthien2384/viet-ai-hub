param(
    [Parameter(Mandatory)][ValidateSet('setup','dev','live','check','start','preflight','verify')][string]$Action,
    [Parameter(Mandatory)][ValidateSet('anthropic','gwai')][string]$Provider,
    [string]$KeyDocument
)
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'VietAIHub'
$file = Join-Path $folder "$Provider.dpapi"
$keyName = if ($Provider -eq 'gwai') { 'GWAI_API_KEY' } else { 'ANTHROPIC_API_KEY' }
$setup = if ($Provider -eq 'gwai') { 'setup:gwai' } else { 'setup:claude' }
$secret = $null
function Read-GatewayKeyDocument([string]$Path) {
    # Treat Word as data only. Do not load macros, hyperlinks or external resources.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $item = Get-Item -LiteralPath $Path -ErrorAction Stop
    if ($item.Extension -ne '.docx' -or $item.Length -gt 2MB) { throw 'Invalid key document.' }
    $archive = [IO.Compression.ZipFile]::OpenRead($item.FullName)
    try {
        $part = $archive.GetEntry('word/document.xml')
        if (!$part -or $part.Length -gt 1MB) { throw 'Invalid key document.' }
        $settings = [Xml.XmlReaderSettings]::new()
        $settings.DtdProcessing = [Xml.DtdProcessing]::Prohibit
        $settings.XmlResolver = $null
        $settings.MaxCharactersInDocument = 1MB
        $reader = [Xml.XmlReader]::Create($part.Open(), $settings)
        try {
            $xml = [Xml.XmlDocument]::new()
            $xml.XmlResolver = $null
            $xml.Load($reader)
        } finally { $reader.Dispose() }
        $paragraphs = @($xml.SelectNodes("//*[local-name()='body']//*[local-name()='p']") | ForEach-Object {
            ($_.SelectNodes(".//*[local-name()='t']") | ForEach-Object InnerText) -join ''
        })
        $value = ($paragraphs -join "`n").Trim()
        if ($value -cnotmatch '\Ask-ant-[A-Za-z0-9_-]{40,256}\z') {
            throw 'Expected a single API key.'
        }
        return ConvertTo-SecureString -String $value -AsPlainText -Force
    } finally { $archive.Dispose() }
}
try {
    Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1')
    if ($KeyDocument) {
        if ($Action -ne 'setup' -or $Provider -ne 'gwai') { throw 'Invalid setup target.' }
        $secret = Read-GatewayKeyDocument -Path $KeyDocument
    } elseif ($Action -eq 'setup') {
        $secret = Read-Host "Paste only the $keyName value from your vault (hidden)" -AsSecureString
    } else {
        $secret = ConvertTo-SecureString -String ([IO.File]::ReadAllText($file))
    }
    if ($null -eq $secret -or $secret.Length -lt 16) { throw 'No valid credential supplied.' }
    [Environment]::SetEnvironmentVariable($keyName, [System.Net.NetworkCredential]::new('', $secret).Password.Trim(), 'Process')
    if ([Environment]::GetEnvironmentVariable($keyName, 'Process').Length -lt 16) { throw 'No valid credential supplied.' }
    if ($Action -eq 'check') {
        & node scripts/check-claude.mjs $Provider
        exit $LASTEXITCODE
    }
    if ($Action -eq 'setup') {
        & node scripts/check-claude.mjs $Provider
        if ($LASTEXITCODE -ne 0) { exit 1 }
        [void][IO.Directory]::CreateDirectory($folder)
        [IO.File]::WriteAllText($file, (ConvertFrom-SecureString -SecureString $secret))
        Write-Output 'Saved the validated credential for the current Windows user (DPAPI).'
    } else {
        & node scripts/launch.mjs $Action
        exit $LASTEXITCODE
    }
} catch {
    Write-Error "Unable to use the protected key. Run npm run $setup in your Windows session."
    exit 1
} finally {
    [Environment]::SetEnvironmentVariable($keyName, $null, 'Process')
    if ($null -ne $secret) { $secret.Dispose() }
}
