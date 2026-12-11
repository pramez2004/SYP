FROM docker.io/library/python@sha256:209c477b2d5268b578d813ae5a4668682b55252a5b32ad1148dd49e937119101

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements-ci.lock ./
RUN python -m pip --isolated --disable-pip-version-check install --no-cache-dir \
    --index-url https://pypi.org/simple/ --require-hashes --only-binary=:all: -r requirements-ci.lock \
    && python -m pip check

COPY apps/ apps/
COPY config/ config/
COPY container/ container/
COPY manage.py ./
RUN chmod -R a+rX /app && install -d -o 10001 -g 10001 /app/media

USER 10001:10001
