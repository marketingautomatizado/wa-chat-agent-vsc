#!/usr/bin/env bash
set -e

# Chat Agent Blueprint — interactive customization script.
# Run after cloning a fresh fork. Modifies files in place.

cd "$(dirname "$0")/.."

echo ""
echo "Chat Agent Blueprint — Customization"
echo "===================================="
echo ""
echo "This will rename the company, swap brand colors, and update the CORS"
echo "domain across all template files. Run on a freshly cloned fork."
echo ""

# Prompts
read -p "Client company name (e.g., 'Acme Corp'): " COMPANY
read -p "Client website domain (e.g., 'acme.com', no https://): " DOMAIN
read -p "Brand primary color (hex, e.g., '#FF5733'): " PRIMARY
read -p "Brand secondary color (blank = same as primary): " SECONDARY
SECONDARY=${SECONDARY:-$PRIMARY}

if [ -z "$COMPANY" ] || [ -z "$DOMAIN" ] || [ -z "$PRIMARY" ]; then
  echo ""
  echo "Error: company name, domain, and primary color are all required."
  exit 1
fi

echo ""
echo "Plan:"
echo "  Company name : 'Workflow Automation Canada' -> '$COMPANY'"
echo "  Domain       : 'workflowautomation.ca'      -> '$DOMAIN'"
echo "  Primary color: '#902ef2'                    -> '$PRIMARY'"
echo "  Secondary    : '#c930dd'                    -> '$SECONDARY'"
echo ""
read -p "Proceed? (y/n): " CONFIRM
if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
  echo "Aborted."
  exit 0
fi

# Escape values for perl regex replacement side
escape() { printf '%s' "$1" | perl -pe 's/([\$\@\\\/])/\\$1/g'; }

CO=$(escape "$COMPANY")
DO=$(escape "$DOMAIN")
PR=$(escape "$PRIMARY")
SE=$(escape "$SECONDARY")

# 1) Company name — widget header + state-machine greeting
perl -i -pe "s/Workflow Automation Canada/$CO/g" \
  src/widget/index.ts \
  src/lib/state-machine.ts \
  prompts/system-en.md \
  prompts/system-fr.md

# 2) Domain — CORS middleware + system prompts
perl -i -pe "s/workflowautomation\\.ca/$DO/g" \
  src/middleware.ts \
  prompts/system-en.md \
  prompts/system-fr.md

# 3) Brand colors — widget styles
perl -i -pe "s/#902ef2/$PR/gi" src/widget/styles.ts
perl -i -pe "s/#c930dd/$SE/gi" src/widget/styles.ts

# 4) Configure git author identity (Vercel rejects deploys from invalid email authors)
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  GH_USER=$(gh api user --jq '.login' 2>/dev/null || true)
  GH_ID=$(gh api user --jq '.id' 2>/dev/null || true)
  if [ -n "$GH_USER" ] && [ -n "$GH_ID" ]; then
    GH_EMAIL="${GH_ID}+${GH_USER}@users.noreply.github.com"
    echo ""
    read -p "Set local git author to '$GH_USER <$GH_EMAIL>'? (y/n): " SET_GIT
    if [ "$SET_GIT" = "y" ] || [ "$SET_GIT" = "Y" ]; then
      git config user.name "$GH_USER"
      git config user.email "$GH_EMAIL"
      echo "Git author configured."
    fi
  fi
fi

echo ""
echo "Done. Files updated:"
echo "  - src/widget/index.ts"
echo "  - src/widget/styles.ts"
echo "  - src/lib/state-machine.ts"
echo "  - src/middleware.ts"
echo "  - prompts/system-en.md"
echo "  - prompts/system-fr.md"
echo ""
echo "Still to do by hand:"
echo "  1. Rewrite the service catalogue in prompts/system-en.md and prompts/system-fr.md"
echo "     (the bullet list under '## Services')"
echo "  2. Update the greeting's example services in src/lib/state-machine.ts"
echo "     (currently lists 'HubSpot, Zoho CRM, Make.com...')"
echo "  3. Run 'npm install && npm run build:widget' to compile the new widget"
echo "  4. Create accounts: Supabase, Gmail App Password, Google Service Account, Calendly"
echo "  5. Push to a new GitHub repo and connect Vercel — see blueprint/README.md"
echo ""
