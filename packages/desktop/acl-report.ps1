# Temporary: what reopen.mjs's folder check sees on this computer.
$local = [Environment]::GetFolderPath('LocalApplicationData')
"self $([Security.Principal.WindowsIdentity]::GetCurrent().User.Value) sameLocal $($local -ceq $env:LOCALAPPDATA) sameProfile $($local -ceq [IO.Path]::Combine([Environment]::GetFolderPath('UserProfile'), 'AppData', 'Local')) drive $([IO.DriveInfo]::new([IO.Path]::GetPathRoot($local)).DriveType)"
"local $local env $env:LOCALAPPDATA PSModulePath $env:PSModulePath"
$paths = @(for ($p = $local; $p; $p = [IO.Path]::GetDirectoryName($p)) { $p })
$paths += (Join-Path $local 'IvaldiCAD-Desktop')
foreach ($p in $paths) {
  if (-not (Test-Path -LiteralPath $p)) { "$p missing"; continue }
  $acl = Get-Acl -LiteralPath $p
  $raw = [Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(), 0)
  "$p owner $($raw.Owner.Value) attributes $((Get-Item -Force -LiteralPath $p).Attributes)"
  foreach ($a in $raw.DiscretionaryAcl) { "   $($a.AceType) $($a.SecurityIdentifier.Value) 0x$('{0:x8}' -f $a.AccessMask) flags $($a.AceFlags)" }
}
