# One-time setup of automatic deployment. Run it yourself: it creates an access key for GitHub Actions.
# The key can only start ~/bin/aitu-deploy on the server. It is never written to this computer.
param(
    [Parameter(Mandatory)] [string] $Server,
    [Parameter(Mandatory)] [string] $KeyFile,
    [string] $User = 'ubuntu'
)
$ErrorActionPreference = 'Stop'
$ssh = "$env:SystemRoot\System32\OpenSSH\ssh.exe"
$keygen = "$env:SystemRoot\System32\OpenSSH\ssh-keygen.exe"
function Assert-Success($step) { if ($LASTEXITCODE -ne 0) { throw "Failed: $step" } }

Push-Location (Split-Path $PSScriptRoot)
try {
    $repo = gh repo view --json nameWithOwner --jq .nameWithOwner
    Assert-Success 'gh repo view (run gh auth login first)'
    $knownHosts = (& $keygen -F $Server | Where-Object { $_ -notmatch '^#' }) -join "`n"
    if (-not $knownHosts) { throw "$Server is not in known_hosts. Connect to it once with ssh and check its fingerprint." }

    $script = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(((Get-Content -Raw "$PSScriptRoot/autodeploy.sh") -replace "`r", '')))
    $remote = @'
set -euo pipefail
umask 077
mkdir -p ~/bin
echo '__SCRIPT__' | base64 -d > ~/bin/aitu-deploy
chmod 700 ~/bin/aitu-deploy
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
ssh-keygen -q -t ed25519 -N '' -C github-actions-aitu -f "$tmp/key"
cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.before-autodeploy
{ grep -v ' github-actions-aitu$' ~/.ssh/authorized_keys.before-autodeploy || true; echo "restrict,command=\"$HOME/bin/aitu-deploy\" $(cat "$tmp/key.pub")"; } > "$tmp/authorized_keys"
cat "$tmp/authorized_keys" > ~/.ssh/authorized_keys
cat "$tmp/key"
'@
    $remote = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((($remote -replace "`r", '') -replace '__SCRIPT__', $script)))
    $private = (& $ssh -o StrictHostKeyChecking=yes -i $KeyFile "$User@$Server" "echo $remote | base64 -d | bash") -join "`n"
    Assert-Success 'server setup'
    if ($private -notmatch 'BEGIN OPENSSH PRIVATE KEY') { throw 'The server did not return a key.' }

    # Only workflows running on main can read the secrets of this environment.
    '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' | gh api -X PUT "repos/$repo/environments/production" --input - --silent
    Assert-Success 'environment'
    $branches = gh api "repos/$repo/environments/production/deployment-branch-policies" --jq '.branch_policies[].name'
    if ($branches -notcontains 'main') {
        gh api -X POST "repos/$repo/environments/production/deployment-branch-policies" -f name=main --silent
        Assert-Success 'branch policy'
    }
    "$private`n" | gh secret set DEPLOY_SSH_KEY --env production --repo $repo; Assert-Success 'DEPLOY_SSH_KEY'
    $knownHosts | gh secret set DEPLOY_KNOWN_HOSTS --env production --repo $repo; Assert-Success 'DEPLOY_KNOWN_HOSTS'
    "$User@$Server" | gh secret set DEPLOY_TARGET --env production --repo $repo; Assert-Success 'DEPLOY_TARGET'
    gh variable set AUTO_DEPLOY --body true --repo $repo; Assert-Success 'AUTO_DEPLOY'
    Write-Host 'Done. The next push to main is deployed after the checks pass.'
}
finally { Pop-Location }
