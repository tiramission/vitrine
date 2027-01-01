# 安装 Vitrine MSIX 自签名证书到本机「受信任人」证书存储。
# 需要以管理员身份运行 PowerShell；证书只包含公钥，不包含私钥。
param(
    [string]$CertificatePath = (Join-Path $PSScriptRoot '..\keys\vitrine-msix-sign.cer')
)

$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]$identity
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw '请以管理员身份打开 PowerShell 后再运行本脚本。'
}

$resolved = (Resolve-Path -LiteralPath $CertificatePath).Path
$cert = Import-Certificate -FilePath $resolved -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople'
Write-Host "已信任 Vitrine MSIX 自签名证书：$($cert.Subject)（指纹 $($cert.Thumbprint)）"
Write-Host '现在可以双击下载的 Vitrine-<版本>-windows-x86_64.msix 安装，或运行：Add-AppxPackage .\Vitrine-<版本>-windows-x86_64.msix'
