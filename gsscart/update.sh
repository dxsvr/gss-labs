#!/bin/sh
# Pulls the latest code and redeploys GSSCart. No certbot, no new credentials:
# it reuses ./certs and ./gsscart.env from the first install.
#
#   sudo sh ./update.sh
set -eu
cd "$(dirname "$0")"

# Run git as the user who owns the checkout, not root (avoids git's
# "dubious ownership" error and root-owned files in the repo).
git_as_owner() {
  if [ -n "${SUDO_USER:-}" ]; then sudo -u "$SUDO_USER" git "$@"; else git "$@"; fi
}

git_as_owner pull --ff-only
sh ./start.sh
echo "Update complete. Running commit: $(git_as_owner rev-parse --short HEAD)"
