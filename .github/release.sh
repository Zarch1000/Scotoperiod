#!/bin/sh
# Publishes the installers in the folder "new" as a release, once for each version in package.json.
# Run by .github/workflows/installers.yml.
set -eu
version=$(node -p 'require("./package.json").version')
tag="v$version"
for kind in exe dmg sh; do
  [ -s "new/ScotoperiodSetup.$kind" ] || { echo "ScotoperiodSetup.$kind is missing."; exit 1; }
done

case "$(gh release list --limit 1000 --json tagName,isDraft --jq ".[] | select(.tagName == \"$tag\") | .isDraft")" in
  false)
    echo "$tag is already out. Raise the version in package.json to publish a new one."
    exit ;;
  true)     # a run that was stopped halfway left it behind
    gh release delete "$tag" --yes ;;
esac

# The release only becomes visible once all three files are in it.
gh release create "$tag" new/ScotoperiodSetup.exe new/ScotoperiodSetup.dmg new/ScotoperiodSetup.sh \
  --target "$GITHUB_SHA" --title "Scotoperiod $version" --generate-notes --latest \
  --notes "Download **ScotoperiodSetup.exe** for Windows, **.dmg** for Mac, or **.sh** for Linux. The [README](https://github.com/$GITHUB_REPOSITORY#setup) says how to install each one."
