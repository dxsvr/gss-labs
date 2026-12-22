#!/bin/sh
# Stops and removes the GSSCart container, network and image.
# Certificates in ./letsencrypt and ./certs are kept so a reinstall does not hit
# LetsEncrypt rate limits, and so are the credentials in gsscart.env.
# Delete everything with:  sudo rm -rf letsencrypt certs gsscart.env lab-credentials.txt
docker stop gsscart
docker rm gsscart
docker network rm gsscart
docker image rm gsscart
