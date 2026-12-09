param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$TargetName = 'mkai2techacademy/dev/DEV_BOOTSTRAP_AUTH_SECRET'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class WinCredProvision {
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

    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredWrite(ref CREDENTIAL userCredential, uint flags);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern void CredFree(IntPtr buffer);
}
"@

$existingPtr = [IntPtr]::Zero
if ([WinCredProvision]::CredRead($TargetName, 1, 0, [ref]$existingPtr)) {
    [WinCredProvision]::CredFree($existingPtr)
    if (-not $Force) {
        Write-Error "Blocked: Credential '$TargetName' already exists. Pass -Force to replace it."
        exit 1
    }
}

$randomBytes = New-Object byte[] 32
$rng = $null
$hexBytes = $null
$blobPtr = [IntPtr]::Zero

try {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($randomBytes)
    $hex = ([BitConverter]::ToString($randomBytes)).Replace('-', '').ToLowerInvariant()
    if ($hex -notmatch '^[0-9a-f]{64}$') {
        throw 'Generated secret failed 64-character hex validation.'
    }

    $hexBytes = [System.Text.Encoding]::UTF8.GetBytes($hex)
    $blobPtr = [System.Runtime.InteropServices.Marshal]::AllocHGlobal($hexBytes.Length)
    [System.Runtime.InteropServices.Marshal]::Copy($hexBytes, 0, $blobPtr, $hexBytes.Length)

    $cred = New-Object WinCredProvision+CREDENTIAL
    $cred.Type = 1
    $cred.TargetName = $TargetName
    $cred.CredentialBlobSize = [uint32]$hexBytes.Length
    $cred.CredentialBlob = $blobPtr
    $cred.Persist = 2
    $cred.UserName = $env:USERNAME

    if (-not [WinCredProvision]::CredWrite([ref]$cred, 0)) {
        $err = [System.Runtime.InteropServices.Marshal]::GetLastWin32Error()
        throw "CredWriteW failed with Win32 error $err."
    }

    Write-Output "Provisioned Windows Generic Credential '$TargetName' (64-char hex, secret not displayed)."
}
finally {
    if ($null -ne $rng) {
        $rng.Dispose()
    }
    if ($blobPtr -ne [IntPtr]::Zero) {
        [System.Runtime.InteropServices.Marshal]::FreeHGlobal($blobPtr)
    }
    if ($null -ne $randomBytes) {
        [Array]::Clear($randomBytes, 0, $randomBytes.Length)
    }
    if ($null -ne $hexBytes) {
        [Array]::Clear($hexBytes, 0, $hexBytes.Length)
    }
}
