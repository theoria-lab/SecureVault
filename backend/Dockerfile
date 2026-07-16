# SecureVault API image.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Compiler + C headers for the C crypto tools (§11.6) — compiled fresh for Linux below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libc6-dev \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies first for better layer caching.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# App source.
COPY . .

# Compile the C crypto tools for Linux (drop the .exe extension) — §11.6.
RUN gcc -o tools/encrypt tools/encrypt.c \
    && gcc -o tools/decrypt tools/decrypt.c

EXPOSE 8000

# Run migrations, then serve on $PORT (Render provides it; defaults to 8000 locally).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
