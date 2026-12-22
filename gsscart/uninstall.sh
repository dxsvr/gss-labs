#!/bin/sh
# Stops and removes the GSSCart container, network and image.
# Certificates in ./letsencrypt and ./certs are kept so a reinstall does not hit
# LetsEncrypt rate limits. Delete them with:  sudo rm -rf letsencrypt certs lab-credentials.txt
docker stop gsscart
docker rm gsscart
docker network rm gsscart
docker image rm gsscart
