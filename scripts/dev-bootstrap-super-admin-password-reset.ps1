$ErrorActionPreference = 'Stop'
$TargetName = 'mkai2techacademy/dev/DEV_BOOTSTRAP_AUTH_SECRET'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class WinCredReader {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern void CredFree(IntPtr buffer);
}
"@

$credPtr = [IntPtr]::Zero
$blobBytes = $null
$scriptPath = Join-Path $PSScriptRoot 'dev-recover-super-admin-password.js'

try {
    if (-not [WinCredReader]::CredRead($TargetName, 1, 0, [ref]$credPtr)) {
        Write-Error "Blocked: Windows Generic Credential '$TargetName' not found."
        exit 1
    }

    $cred = [System.Runtime.InteropServices.Marshal]::PtrToStructure($credPtr, [type][WinCredReader+CREDENTIAL])
    if ($cred.CredentialBlobSize -le 0 -or $cred.CredentialBlob -eq [IntPtr]::Zero) {
        Write-Error "Blocked: Windows Generic Credential '$TargetName' is empty."
        exit 1
    }

    $blobBytes = New-Object byte[] $cred.CredentialBlobSize
    [System.Runtime.InteropServices.Marshal]::Copy($cred.CredentialBlob, $blobBytes, 0, $cred.CredentialBlobSize)
    $secret = [System.Text.Encoding]::UTF8.GetString($blobBytes).Trim()

    if ($secret -notmatch '^[0-9a-f]{64}$') {
        Write-Error "Blocked: Windows Generic Credential '$TargetName' is malformed (expected 64 lowercase hex chars)."
        exit 1
    }

    $env:DEV_BOOTSTRAP_AUTH_SECRET = $secret
    & node $scriptPath @args
    exit $LASTEXITCODE
}
finally {
    Remove-Item Env:DEV_BOOTSTRAP_AUTH_SECRET -ErrorAction SilentlyContinue
    if ($credPtr -ne [IntPtr]::Zero) {
        [WinCredReader]::CredFree($credPtr)
    }
    if ($null -ne $blobBytes) {
        [Array]::Clear($blobBytes, 0, $blobBytes.Length)
    }
}
