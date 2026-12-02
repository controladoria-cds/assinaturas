<#
Agente de e-mail em PowerShell 5.1 puro (nada a instalar). Mesmo protocolo do enviar_outlook.py.
Roda no PC do usuario, com o Outlook CLASSICO aberto, e envia a fila dele pelo Outlook dele.

  powershell -ExecutionPolicy Bypass -File enviar_outlook.ps1 -Url https://SEU-PROJETO.supabase.co/functions/v1/fila -Chave tt_xxx

  -Intervalo  segundos entre consultas (padrao 5)
  -Rascunho   teste: salva em Rascunhos, nao envia
  -UmaVez     uma consulta e sai (teste/agendador)
  -Simular    teste sem Outlook: so consulta a fila e marca como enviado (NAO envia e-mail)
Arquivo so com ASCII de proposito: o PowerShell 5.1 le UTF-8 sem BOM como ANSI.
#>
param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][string]$Chave,
    [int]$Intervalo = 5,
    [switch]$Rascunho,
    [switch]$UmaVez,
    [switch]$Simular
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# POST JSON na funcao fila. Nunca imprime a chave. 401 vira CHAVE_INVALIDA.
function Invoke-Fila([hashtable]$Corpo) {
    $Corpo['chave'] = $Chave
    $bytes = [Text.Encoding]::UTF8.GetBytes(($Corpo | ConvertTo-Json -Compress))
    try {
        $r = Invoke-WebRequest -Uri $Url -Method Post -Body $bytes -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec 30
    }
    catch {
        $resp = $_.Exception.Response
        if ($resp -and [int]$resp.StatusCode -eq 401) { throw 'CHAVE_INVALIDA' }
        throw
    }
    $txt = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
    if ($txt) { $txt | ConvertFrom-Json }
}

function New-OutlookApp {
    try { New-Object -ComObject Outlook.Application }
    catch {
        throw 'Nao foi possivel abrir o Outlook por COM. Abra o Outlook CLASSICO (desktop) e tente de novo. O "novo Outlook" (aplicativo Outlook do Windows / web) nao suporta COM: use a chave "Novo Outlook" no canto superior direito para voltar ao classico.'
    }
}

# Grava anexo em pasta temporaria, envia e apaga a pasta (mesmo em erro).
function Send-Item($Outlook, $Item) {
    $dir = $null
    try {
        if (-not $Simular) {
            $m = $Outlook.CreateItem(0)
            $m.To = [string]$Item.para
            $m.Subject = [string]$Item.assunto
            $m.Body = [string]$Item.corpo
        }
        if ($Item.anexo) {
            $dir = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString('N'))
            [void](New-Item -ItemType Directory -Path $dir)
            $caminho = Join-Path $dir ([IO.Path]::GetFileName([string]$Item.anexo.nome))
            [IO.File]::WriteAllBytes($caminho, [Convert]::FromBase64String([string]$Item.anexo.b64))
            if (-not $Simular) { [void]$m.Attachments.Add($caminho) }
        }
        if ($Simular) { return }
        if ($Rascunho) { $m.Save() } else { $m.Send() }
    }
    finally {
        if ($dir) { Remove-Item -Recurse -Force -LiteralPath $dir -ErrorAction SilentlyContinue }
    }
}

$outlook = $null
if (-not $Simular) {
    try { $outlook = New-OutlookApp } catch { Write-Host $_.Exception.Message; exit 1 }
}
$enviados = @{}   # ids ja enviados e ainda nao confirmados na fila: nunca reenviar (evita duplicado)

Write-Host 'Agente ativo. Deixe esta janela e o Outlook abertos. Ctrl+C para sair.'
do {
    try {
        $res = Invoke-Fila @{ acao = 'listar' }
        if ($res -and $res.itens -and -not $Simular -and -not $outlook) {
            # Outlook fechado: itens ficam pendentes na fila (nao marca erro) e tenta de novo no proximo ciclo
            try { $outlook = New-OutlookApp } catch { Write-Host $_.Exception.Message; $res = $null }
        }
        if ($res -and $res.itens) {
            foreach ($item in @($res.itens)) {
                $id = [string]$item.id
                try {
                    if (-not $enviados.ContainsKey($id)) {
                        Send-Item $outlook $item
                        $enviados[$id] = $true
                        Write-Host "enviado -> $($item.para)"
                    }
                    [void](Invoke-Fila @{ acao = 'ok'; id = $id })
                    $enviados.Remove($id)
                }
                catch {
                    $msg = $_.Exception.Message
                    if ($msg -eq 'CHAVE_INVALIDA') { throw }
                    if ($enviados.ContainsKey($id)) {
                        Write-Host "enviado, mas nao consegui confirmar na fila (tento de novo): $msg"
                    }
                    else {
                        $outlook = $null   # recria o COM na proxima (Outlook pode ter sido fechado)
                        Write-Host "ERRO -> $($item.para): $msg"
                        try { [void](Invoke-Fila @{ acao = 'erro'; id = $id; erro = $msg.Substring(0, [Math]::Min(250, $msg.Length)) }) }
                        catch { if ($_.Exception.Message -eq 'CHAVE_INVALIDA') { throw } }
                    }
                }
            }
        }
    }
    catch {
        if ($_.Exception.Message -eq 'CHAVE_INVALIDA') {
            Write-Host 'Chave invalida: gere outra no painel (Agente de e-mail).'
            exit 1
        }
        Write-Host "servidor indisponivel: $($_.Exception.Message)"
    }
    if (-not $UmaVez) { Start-Sleep -Seconds $Intervalo }
} while (-not $UmaVez)
