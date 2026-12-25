"""Connect the Facebook Page to RMS once FACEBOOK_* is set and the webhook is verified in the Meta app.

    docker compose exec api python -m scripts.facebook_setup
"""
import sys

from app.integrations.facebook import FacebookError, get_page

page = get_page()
if page is None:
    sys.exit("Set FACEBOOK_PAGE_ID, FACEBOOK_PAGE_TOKEN and FACEBOOK_APP_SECRET first.")
try:
    page.setup()
except FacebookError as e:
    sys.exit(str(e))
print("Done: the Page sends its messages to RMS, and the Get Started button is on.")
