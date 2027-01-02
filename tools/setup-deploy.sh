#!/usr/bin/env bash
# Run once, from any folder, on a computer that can already `ssh tobin@coziahr.com` and has `gh` signed in (Git Bash on Windows is fine):
#
#   bash tools/setup-deploy.sh
#
# It makes the web folder, makes a key that can do nothing but write to that one folder, gives the private half to GitHub, and starts
# the first deploy. Same arrangement as tiki-torch and interval-timer. Safe to run again: it replaces the key.
set -euo pipefail
HOST=tobin@coziahr.com REPO=tobin00/roll-estate NAME=roll-estate-deploy
command -v gh >/dev/null || { echo 'The gh command is missing. Install it from https://cli.github.com and run: gh auth login'; exit 1; }
gh auth status >/dev/null 2>&1 || { echo 'Sign in first: gh auth login'; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

echo '1/4  Making a key'
ssh-keygen -q -t ed25519 -N '' -C "$NAME" -f "$TMP/key"

echo '2/4  Web folder and key on DreamHost'
ssh "$HOST" 'set -e
  mkdir -p ~/coziahr.com/projects/rollestate ~/.ssh; touch ~/.ssh/authorized_keys; cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.before-roll-estate
  test -x /usr/bin/rrsync || { echo "rrsync is missing on the server"; exit 1; }
  read -r PUB
  { grep -v " '"$NAME"'$" ~/.ssh/authorized_keys.before-roll-estate || true; echo "command=\"/usr/bin/rrsync ~/coziahr.com/projects/rollestate\",restrict $PUB"; } > ~/.ssh/authorized_keys.new
  chmod 600 ~/.ssh/authorized_keys.new; mv ~/.ssh/authorized_keys.new ~/.ssh/authorized_keys' < "$TMP/key.pub"

echo '3/4  Secrets on GitHub'
# The server identity this computer already trusts, so nobody can stand in for it
ssh-keygen -F coziahr.com | grep -v '^#' > "$TMP/hosts"; test -s "$TMP/hosts"
gh secret set DEPLOY_SSH_KEY -R "$REPO" < "$TMP/key"
gh secret set DEPLOY_KNOWN_HOSTS -R "$REPO" < "$TMP/hosts"

echo '4/4  First deploy'
gh workflow run deploy.yml -R "$REPO" --ref main
echo 'Done. In about two minutes: https://coziahr.com/projects/rollestate/'
