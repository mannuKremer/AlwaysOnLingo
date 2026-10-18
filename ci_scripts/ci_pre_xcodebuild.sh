#!/bin/sh
# Xcode Cloud runs this before every build.
# It writes the packs service API key into the app's Info.plist from the workflow secret
# PACKS_API_KEY, so the key never lives in the repository. Without the secret nothing changes.
set -e

if [ -n "$PACKS_API_KEY" ]; then
    /usr/libexec/PlistBuddy -c "Set :LingoPacksKey $PACKS_API_KEY" \
        "$CI_PRIMARY_REPOSITORY_PATH/AlwaysOnLingo/Info.plist"
    echo "Packs API key set from the PACKS_API_KEY secret."
else
    echo "PACKS_API_KEY is not set; the app calls the packs service without a key."
fi
