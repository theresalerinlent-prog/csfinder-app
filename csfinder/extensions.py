# The shared tools, made once here and attached to the app later.
# Keeping them in their own file stops the files from importing each other in circles.
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
migrate = Migrate()
