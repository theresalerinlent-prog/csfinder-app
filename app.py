# The front door. Locally, `flask run` finds the `app` below. On Render, gunicorn runs `app:app`.
from dotenv import load_dotenv

load_dotenv()  # Reads my .env file so secrets never have to live in the code.

from csfinder import create_app  # noqa: E402  (has to come after load_dotenv)

app = create_app()
