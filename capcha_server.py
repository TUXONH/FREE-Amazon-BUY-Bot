import logging
from urllib.parse import urlparse

from flask import Flask, request
from amazoncaptcha import AmazonCaptcha

'''
------------------------------------------------------------------------
                LOGGING - Initite logging for the Bot
------------------------------------------------------------------------
'''
logging.basicConfig(level=logging.INFO, format='[%(asctime)s] [%(name)s] [%(levelname)s] %(message)s')
logger = logging.getLogger(__name__)

# Only captcha images hosted by Amazon are downloaded
ALLOWED_HOST_SUFFIXES = ('.ssl-images-amazon.com', '.media-amazon.com')


app = Flask(__name__)


def is_allowed_image_url(url):
    parsed = urlparse(url)
    return parsed.scheme == 'https' and (parsed.hostname or '').endswith(ALLOWED_HOST_SUFFIXES)


@app.route("/solve", methods=['POST'])
def solve():
    image_url = (request.get_json(silent=True) or {}).get('url', '')
    logger.info(f"Captcha image: {image_url}")

    if not is_allowed_image_url(image_url):
        logger.warning("Rejected captcha URL (not an Amazon image host)")
        return "Invalid captcha URL", 400

    try:
        solution = AmazonCaptcha.fromlink(image_url).solve()
    except Exception as error:
        logger.error(f"Captcha download/solve failed: {error}")
        return "Captcha solve failed", 502

    logger.info(f"Solution : {solution}")
    if solution == 'Not solved':
        return "Not solved", 422
    return solution


@app.route("/", methods=['GET'])
def ready():
    logger.info("Server is listening ..")
    return "<h2>STATUS: Amazon Captcha Server is running !</h2>\n"
